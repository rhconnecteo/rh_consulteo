import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from cantine.models import (
    Cantine,
    CantineAdditionSnapshot,
    CantineMailAction,
    CantineMealPool,
    CantineSettings,
)
from cantine.schemas import (
    CantineAssignment,
    CantineBatchAddition,
    CantineCollaboratorCreate,
)

MADAGASCAR_TIME_ZONE = timezone(timedelta(hours=3))
NON_MEAL_VALUES = {"", "ABSENT", "PAS DE COMMANDE", "AUCUN CHOIX", "AUCUN REPAS"}
TIME_PLANNING_PATTERN = re.compile(r"^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$")


def get_choice_link(db: Session) -> Optional[str]:
    settings = db.query(CantineSettings).filter(CantineSettings.id == 1).first()
    return settings.choice_link if settings else None


def set_choice_link(db: Session, link: Optional[str]) -> Optional[str]:
    settings = db.query(CantineSettings).filter(CantineSettings.id == 1).first()
    if settings is None:
        settings = CantineSettings(id=1, choice_link=link)
        db.add(settings)
    else:
        settings.choice_link = link
    db.commit()
    db.refresh(settings)
    return settings.choice_link


def _today_in_madagascar() -> date:
    return datetime.now(MADAGASCAR_TIME_ZONE).date()


def _has_meal(value: Optional[str]) -> bool:
    normalized = (value or "").strip().upper()
    return bool(normalized) and normalized not in NON_MEAL_VALUES


def _has_time_planning(value: Optional[str]) -> bool:
    return bool(TIME_PLANNING_PATTERN.fullmatch((value or "").strip()))


def _queue_mail_action(
    db: Session,
    action_type: str,
    entry: Cantine,
    repas: Optional[str],
    commentaire: Optional[str] = None,
    source_matricule: Optional[str] = None,
    copied_at: Optional[datetime] = None,
) -> None:
    db.add(CantineMailAction(
        action_type=action_type,
        matricule=entry.matricule,
        nom_prenom=entry.nom_prenom,
        date=entry.date,
        planning=entry.planning,
        repas=repas,
        commentaire=commentaire,
        source_matricule=source_matricule,
        created_at=datetime.now(MADAGASCAR_TIME_ZONE).replace(tzinfo=None),
        copied_at=copied_at,
    ))


def list_pending_mail_actions(db: Session, week_start: date) -> list[CantineMailAction]:
    week_end = date.fromordinal(week_start.toordinal() + 7)
    return (
        db.query(CantineMailAction)
        .filter(
            CantineMailAction.completed_at.is_(None),
            CantineMailAction.date >= week_start,
            CantineMailAction.date < week_end,
        )
        .order_by(CantineMailAction.created_at, CantineMailAction.id)
        .all()
    )


def complete_mail_actions(db: Session, action_ids: list[int]) -> int:
    actions = (
        db.query(CantineMailAction)
        .filter(
            CantineMailAction.id.in_(action_ids),
            CantineMailAction.completed_at.is_(None),
        )
        .with_for_update()
        .all()
    )
    if len(actions) != len(action_ids):
        raise ValueError("Une ou plusieurs actions ont déjà été envoyées ou sont introuvables.")
    if any(action.copied_at is None for action in actions):
        raise ValueError("Copiez les actions avant de les marquer comme envoyées.")
    completed_at = datetime.now(MADAGASCAR_TIME_ZONE).replace(tzinfo=None)
    for action in actions:
        action.completed_at = completed_at
    db.commit()
    return len(actions)


def copy_mail_actions(db: Session, action_ids: list[int]) -> int:
    actions = (
        db.query(CantineMailAction)
        .filter(
            CantineMailAction.id.in_(action_ids),
            CantineMailAction.completed_at.is_(None),
        )
        .with_for_update()
        .all()
    )
    if len(actions) != len(action_ids):
        raise ValueError("Une ou plusieurs actions ont déjà été envoyées ou sont introuvables.")
    copied_at = datetime.now(MADAGASCAR_TIME_ZONE).replace(tzinfo=None)
    for action in actions:
        action.copied_at = action.copied_at or copied_at
        entry = (
            db.query(Cantine)
            .filter(Cantine.matricule == action.matricule, Cantine.date == action.date)
            .with_for_update()
            .first()
        )
        if entry:
            entry.copied_at = action.copied_at
    db.commit()
    return len(actions)


def list_week(db: Session, week_start: date) -> list[Cantine]:
    week_end = date.fromordinal(week_start.toordinal() + 7)
    return (
        db.query(Cantine)
        .filter(Cantine.date >= week_start, Cantine.date < week_end)
        .order_by(Cantine.date, Cantine.nom_prenom, Cantine.matricule)
        .all()
    )


def get_entry(db: Session, matricule: str, meal_date: date) -> Optional[Cantine]:
    normalized_matricule = matricule.strip().upper()
    return (
        db.query(Cantine)
        .filter(
            func.upper(func.trim(Cantine.matricule)) == normalized_matricule,
            Cantine.date == meal_date,
        )
        .with_for_update()
        .first()
    )


def get_meal_pool_entry(db: Session, pool_id: int) -> Optional[CantineMealPool]:
    return (
        db.query(CantineMealPool)
        .filter(CantineMealPool.id == pool_id)
        .with_for_update()
        .first()
    )


def list_meals_available(db: Session, week_start: date) -> list[CantineMealPool]:
    week_end = date.fromordinal(week_start.toordinal() + 7)
    return (
        db.query(CantineMealPool)
        .filter(
            CantineMealPool.date >= max(week_start, _today_in_madagascar()),
            CantineMealPool.date < week_end,
        )
        .order_by(CantineMealPool.date, CantineMealPool.id)
        .all()
    )


def list_collaborators(db: Session) -> list[tuple[str, Optional[str]]]:
    return (
        db.query(Cantine.matricule, func.max(Cantine.nom_prenom))
        .group_by(Cantine.matricule)
        .order_by(Cantine.matricule)
        .all()
    )


def create_collaborator(
    db: Session,
    data: CantineCollaboratorCreate,
    approved: bool,
    requester: str,
) -> list[Cantine]:
    unique_dates = {day.date for day in data.jours}
    if len(unique_dates) != len(data.jours):
        raise ValueError("Un jour ne peut être sélectionné qu'une seule fois.")
    if any(meal_date < _today_in_madagascar() for meal_date in unique_dates):
        raise ValueError("Un rajout ne peut pas être effectué pour une date passée.")
    if any(get_entry(db, data.matricule, meal_date) for meal_date in unique_dates):
        raise ValueError("Une ligne existe déjà pour ce matricule à l'une des dates choisies.")

    entries = [
        Cantine(
            matricule=data.matricule,
            nom_prenom=data.nom_prenom,
            date=day.date,
            planning=day.planning,
            choix=day.choix,
            commentaire=day.commentaire,
            attribution=day.choix if approved else None,
            requested_by_username=requester,
            rajout=True,
            validation=approved,
        )
        for day in data.jours
    ]
    db.add_all(entries)
    if approved:
        for entry in entries:
            _queue_mail_action(
                db,
                "rajout",
                entry,
                entry.attribution or entry.choix,
                commentaire=entry.commentaire,
            )
    db.commit()
    for entry in entries:
        db.refresh(entry)
    return entries


def create_additions(
    db: Session,
    data: CantineBatchAddition,
    approved: bool,
    requester: str,
) -> list[Cantine]:
    if len(set(data.dates)) != len(data.dates):
        raise ValueError("Une date ne peut être sélectionnée qu'une seule fois.")
    if any(meal_date < _today_in_madagascar() for meal_date in data.dates):
        raise ValueError("Un rajout ne peut pas être effectué pour une date passée.")

    normalized_matricule = data.matricule.strip().upper()
    entries = []
    for meal_date in sorted(data.dates):
        entry = (
            db.query(Cantine)
            .filter(
                func.upper(func.trim(Cantine.matricule)) == normalized_matricule,
                Cantine.date == meal_date,
            )
            .with_for_update()
            .first()
        )
        snapshot = (
            db.query(CantineAdditionSnapshot)
            .filter(
                func.upper(func.trim(CantineAdditionSnapshot.matricule)) == normalized_matricule,
                CantineAdditionSnapshot.date == meal_date,
            )
            .first()
        )
        if snapshot:
            raise ValueError(
                f"Un rajout attend déjà la validation RH le {meal_date:%d/%m/%Y}."
            )
        if entry and entry.rajout:
            if not entry.validation:
                raise ValueError(
                    f"Un rajout attend déjà la validation RH le {meal_date:%d/%m/%Y}."
                )
            raise ValueError(
                f"Un rajout est déjà enregistré pour le {meal_date:%d/%m/%Y}."
            )
        if entry and (_has_meal(entry.attribution) or (_has_time_planning(entry.planning) and _has_meal(entry.choix))):
            raise ValueError(
                f"Ce collaborateur a déjà une commande le {meal_date:%d/%m/%Y} "
                "et ne peut pas être ajouté en rajout."
            )
        if not approved:
            db.add(CantineAdditionSnapshot(
                matricule=entry.matricule if entry else normalized_matricule,
                date=meal_date,
                existed=entry is not None,
                nom_prenom=entry.nom_prenom if entry else None,
                planning=entry.planning if entry else None,
                choix=entry.choix if entry else None,
                attribution=entry.attribution if entry else None,
                rajout=entry.rajout if entry else None,
                validation=entry.validation if entry else None,
                commentaire=entry.commentaire if entry else None,
                requested_by_username=entry.requested_by_username if entry else None,
                copied_at=entry.copied_at if entry else None,
            ))
        if entry:
            entry.nom_prenom = data.nom_prenom
            entry.planning = data.planning or entry.planning
            entry.choix = data.choix or entry.choix
            entry.commentaire = data.commentaire
            entry.requested_by_username = requester
            entry.copied_at = None
            entry.rajout = True
            entry.validation = approved
        else:
            entry = Cantine(
                matricule=normalized_matricule,
                nom_prenom=data.nom_prenom,
                date=meal_date,
                planning=data.planning,
                choix=data.choix,
                attribution=None,
                commentaire=data.commentaire,
                requested_by_username=requester,
                rajout=True,
                validation=approved,
            )
            db.add(entry)
        entries.append(entry)

    if approved:
        for entry in entries:
            entry.attribution = entry.choix
            _queue_mail_action(
                db,
                "rajout",
                entry,
                entry.attribution,
                commentaire=entry.commentaire,
            )

    db.commit()
    for entry in entries:
        db.refresh(entry)
    return entries


def decide_additions(
    db: Session,
    entries: list[Cantine],
    approve: bool,
    copied: bool = False,
) -> None:
    if not entries:
        raise ValueError("Aucun rajout à valider.")
    if any(not entry.rajout or entry.validation for entry in entries):
        raise ValueError("La sélection contient un rajout déjà traité ou invalide.")
    # RH may regularize previously requested meals after the meal date.
    for entry in entries:
        snapshot = (
            db.query(CantineAdditionSnapshot)
            .filter(
                CantineAdditionSnapshot.matricule == entry.matricule,
                CantineAdditionSnapshot.date == entry.date,
            )
            .first()
        )
        if approve:
            entry.rajout = True
            entry.validation = True
            entry.attribution = entry.choix
            entry.copied_at = datetime.now(MADAGASCAR_TIME_ZONE).replace(tzinfo=None) if copied else None
            _queue_mail_action(
                db,
                "rajout",
                entry,
                entry.attribution,
                commentaire=entry.commentaire,
                copied_at=entry.copied_at,
            )
        elif snapshot and not snapshot.existed:
            db.delete(entry)
        elif snapshot:
            entry.nom_prenom = snapshot.nom_prenom
            entry.planning = snapshot.planning
            entry.choix = snapshot.choix
            entry.attribution = snapshot.attribution
            entry.rajout = snapshot.rajout
            entry.validation = snapshot.validation
            entry.commentaire = snapshot.commentaire
            entry.requested_by_username = snapshot.requested_by_username
            entry.copied_at = snapshot.copied_at
        else:
            entry.rajout = False
            entry.validation = False
            entry.requested_by_username = None
            entry.copied_at = None
        if snapshot:
            db.delete(snapshot)
    db.commit()


def get_pending_additions(
    db: Session,
    matricule: str,
    dates: list[date],
) -> list[Cantine]:
    return (
        db.query(Cantine)
        .filter(
            Cantine.matricule == matricule,
            Cantine.date.in_(dates),
            Cantine.rajout.is_(True),
            Cantine.validation.is_(False),
        )
        .with_for_update()
        .order_by(Cantine.date)
        .all()
    )


def release_meal(db: Session, entry: Cantine, commit: bool = True) -> CantineMealPool:
    if entry.date < _today_in_madagascar():
        raise ValueError("Un repas passé ne peut plus être libéré pour attribution.")
    if not _has_time_planning(entry.planning) or not _has_meal(entry.choix):
        raise ValueError("Seul un repas d'une carte verte peut être annulé.")
    meal = entry.attribution if _has_meal(entry.attribution) else entry.choix
    if not _has_meal(meal):
        raise ValueError("Ce collaborateur n'a pas de repas à annuler.")
    available_meal = CantineMealPool(
        source_matricule=entry.matricule,
        date=entry.date,
        repas=meal,
    )
    db.add(available_meal)
    entry.attribution = None
    entry.attribution_source_matricule = None
    entry.choix = None
    entry.copied_at = None
    if commit:
        db.commit()
        db.refresh(available_meal)
    else:
        db.flush()
    return available_meal


def assign_meal(
    db: Session,
    available_meal: CantineMealPool,
    data: CantineAssignment,
    requester: str,
) -> Cantine:
    if available_meal.date < _today_in_madagascar():
        raise ValueError("Un repas passé ne peut plus être attribué.")
    if data.matricule.strip().upper() == available_meal.source_matricule.strip().upper():
        raise ValueError("Le repas doit être attribué à un autre collaborateur.")
    normalized_matricule = data.matricule.strip().upper()
    known_collaborator = (
        db.query(Cantine.matricule)
        .filter(func.upper(func.trim(Cantine.matricule)) == normalized_matricule)
        .first()
    )
    if not known_collaborator:
        raise ValueError("Le matricule sélectionné n'existe pas dans les collaborateurs Cantine.")
    existing_assignment = (
        db.query(Cantine)
        .filter(
            func.upper(func.trim(Cantine.matricule)) == normalized_matricule,
            Cantine.date == available_meal.date,
            or_(
                and_(
                    Cantine.attribution.isnot(None),
                    func.upper(func.trim(Cantine.attribution)).notin_(NON_MEAL_VALUES),
                ),
                and_(
                    Cantine.choix.isnot(None),
                    func.upper(func.trim(Cantine.choix)).notin_(NON_MEAL_VALUES),
                ),
            ),
        )
        .with_for_update()
        .first()
    )
    if existing_assignment:
        raise ValueError("Ce collaborateur a déjà un choix ou un repas attribué à cette date.")
    recipient = get_entry(db, data.matricule, available_meal.date)
    if recipient and recipient.rajout and not recipient.validation:
        raise ValueError("Un rajout attend déjà la validation RH pour ce collaborateur.")

    if recipient:
        recipient.nom_prenom = data.nom_prenom
        if not _has_meal(recipient.choix):
            recipient.choix = available_meal.repas
        recipient.attribution = available_meal.repas
        recipient.attribution_source_matricule = available_meal.source_matricule
        recipient.requested_by_username = requester
        recipient.copied_at = None
        recipient.validation = True
    else:
        recipient = Cantine(
            matricule=data.matricule,
            nom_prenom=data.nom_prenom,
            date=available_meal.date,
            planning=None,
            choix=available_meal.repas,
            attribution=available_meal.repas,
            attribution_source_matricule=available_meal.source_matricule,
            requested_by_username=requester,
            rajout=False,
            validation=True,
        )
        db.add(recipient)

    if data.commentaire:
        recipient.commentaire = data.commentaire.strip()
    db.delete(available_meal)
    _queue_mail_action(
        db,
        "attribution",
        recipient,
        available_meal.repas,
        source_matricule=available_meal.source_matricule,
    )
    db.commit()
    db.refresh(recipient)
    return recipient
