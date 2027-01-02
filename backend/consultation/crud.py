from datetime import datetime, time, timedelta
from typing import Optional
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from consultation.models import BlockedSlot, OstiePresence, RdvOstie
from consultation.schemas import (
    RdvCreate,
    RdvOutcomeUpdate,
    RdvReturnUpdate,
    RdvValidateRH,
    RdvON,
    normalize_local_datetime,
    validate_appointment_slot,
)
from consultation.guards import is_simple_consultation
from time_utils import local_now

def create_rdv(db: Session, data: RdvCreate, employee: dict | None = None) -> RdvOstie:
    appointment_date = normalize_local_datetime(data.rdv_manager)
    auto_validated = (
        appointment_date.date() == local_now().date()
        and not is_simple_consultation(data.raison)
    )
    rdv = RdvOstie(
        matricule=employee["matricule"] if employee else data.matricule,
        **({k: employee.get(k) for k in ("nom_prenoms","fonction","statut","rattachement")} if employee else {}),
        profil_source="enregistrement" if employee else None,
        rdv_manager=data.rdv_manager,
        lieu_consultation=data.lieu_consultation,
        raison=(
            f"{data.raison} : Planning J : {data.planning_jour_j_debut} "
            f"à {data.planning_jour_j_fin} et Planning J+1 : "
            f"{data.planning_jour_j1_debut} à {data.planning_jour_j1_fin}"
        ),
        planning_jour_j_debut=data.planning_jour_j_debut,
        planning_jour_j_fin=data.planning_jour_j_fin,
        planning_jour_j1_debut=data.planning_jour_j1_debut,
        planning_jour_j1_fin=data.planning_jour_j1_fin,
        urgent=data.urgent,
        validation_rh=auto_validated,
        validation_date=appointment_date if auto_validated else None,
        o_n=auto_validated,
    )
    db.add(rdv)
    db.commit()
    db.refresh(rdv)
    return rdv

def list_rdv(db: Session):
    return db.query(RdvOstie).order_by(RdvOstie.rdv_manager.desc()).all()

def get_rdv(db: Session, rdv_id: int):
    return db.query(RdvOstie).filter(RdvOstie.id == rdv_id).first()


def current_presence_count(db: Session) -> int:
    now = local_now()
    start_of_day = now.replace(hour=0, minute=0, second=0, microsecond=0)
    effective_date = func.coalesce(RdvOstie.validation_date, RdvOstie.rdv_manager)
    count = (
        db.query(func.count(func.distinct(RdvOstie.matricule)))
        .filter(
            RdvOstie.validation_rh.is_(True),
            RdvOstie.aller_ostie.is_(True),
            RdvOstie.retour.is_(False),
            effective_date >= start_of_day,
            effective_date <= now,
        )
        .scalar()
    )
    return int(count or 0)


def manual_presence_count(db: Session) -> Optional[int]:
    presence = db.query(OstiePresence).filter(OstiePresence.id == 1).first()
    return presence.manual_count if presence else None


def manual_presence_comment(db: Session) -> Optional[str]:
    presence = db.query(OstiePresence).filter(OstiePresence.id == 1).first()
    return presence.manual_comment if presence else None


def set_manual_presence_count(
    db: Session, people_count: Optional[int], comment: Optional[str]
) -> None:
    presence = db.query(OstiePresence).filter(OstiePresence.id == 1).first()
    if presence is None:
        presence = OstiePresence(
            id=1,
            manual_count=people_count,
            manual_comment=comment if people_count is not None else None,
        )
        db.add(presence)
    else:
        presence.manual_count = people_count
        presence.manual_comment = comment if people_count is not None else None
    db.commit()


def list_collaborator_appointments(db: Session) -> list[RdvOstie]:
    effective_date = func.coalesce(RdvOstie.validation_date, RdvOstie.rdv_manager)
    return (
        db.query(RdvOstie)
        .filter(effective_date >= local_now())
        .order_by(effective_date, RdvOstie.id)
        .all()
    )


def count_slot(db: Session, date: datetime, ignore_id: Optional[int] = None) -> int:
    date = normalize_local_datetime(date)
    minute = date.minute - date.minute % 15
    slot_start = date.replace(minute=minute, second=0, microsecond=0, tzinfo=None)
    effective_date = func.coalesce(RdvOstie.validation_date, RdvOstie.rdv_manager)
    query = db.query(RdvOstie).filter(
        effective_date >= slot_start,
        effective_date < slot_start + timedelta(minutes=15),
        func.lower(RdvOstie.lieu_consultation) == "antenne",
    )
    if ignore_id is not None:
        query = query.filter(RdvOstie.id != ignore_id)
    return query.count()


def available_slots(db: Session, week_start: datetime) -> list[datetime]:
    week_end = week_start + timedelta(days=7)
    blocked_slots = {
        slot_start
        for (slot_start,) in db.query(BlockedSlot.slot_start)
        .filter(BlockedSlot.slot_start >= week_start, BlockedSlot.slot_start < week_end)
        .all()
    }
    effective_date = func.coalesce(RdvOstie.validation_date, RdvOstie.rdv_manager)
    appointments = (
        db.query(effective_date)
        .filter(
            effective_date >= week_start,
            effective_date < week_end,
            func.lower(func.coalesce(RdvOstie.lieu_consultation, "antenne")) == "antenne",
        )
        .all()
    )
    occupancy: dict[datetime, int] = {}
    for (appointment_date,) in appointments:
        minute = appointment_date.minute - appointment_date.minute % 15
        slot = appointment_date.replace(minute=minute, second=0, microsecond=0)
        occupancy[slot] = occupancy.get(slot, 0) + 1

    now = local_now()
    available: list[datetime] = []
    for day_offset in range(7):
        day = week_start + timedelta(days=day_offset)
        for minute_of_day in range(0, 23 * 60 + 1, 15):
            if 11 * 60 + 45 <= minute_of_day < 13 * 60 + 30:
                continue
            slot = day.replace(
                hour=minute_of_day // 60,
                minute=minute_of_day % 60,
                second=0,
                microsecond=0,
            )
            if slot + timedelta(minutes=15) <= now:
                continue
            if slot in blocked_slots:
                continue
            if occupancy.get(slot, 0) < 2:
                available.append(slot)
    return available


def list_blocked_slots(db: Session, week_start: datetime) -> list[BlockedSlot]:
    week_end = week_start + timedelta(days=7)
    return (
        db.query(BlockedSlot)
        .filter(BlockedSlot.slot_start >= week_start, BlockedSlot.slot_start < week_end)
        .order_by(BlockedSlot.slot_start)
        .all()
    )


def is_slot_blocked(db: Session, slot_start: datetime) -> bool:
    slot_start = normalize_local_datetime(slot_start)
    return (
        db.query(BlockedSlot.id)
        .filter(BlockedSlot.slot_start == slot_start)
        .first()
        is not None
    )


def create_blocked_slot(db: Session, slot_start: datetime) -> Optional[BlockedSlot]:
    blocked_slot = BlockedSlot(slot_start=normalize_local_datetime(slot_start))
    db.add(blocked_slot)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return None
    db.refresh(blocked_slot)
    return blocked_slot


def delete_blocked_slot(db: Session, blocked_slot_id: int) -> bool:
    blocked_slot = db.query(BlockedSlot).filter(BlockedSlot.id == blocked_slot_id).first()
    if not blocked_slot:
        return False
    db.delete(blocked_slot)
    db.commit()
    return True


def _effective_datetime(rdv: RdvOstie) -> datetime:
    return normalize_local_datetime(rdv.validation_date or rdv.rdv_manager)


def _next_slot(candidate: datetime) -> datetime:
    candidate = normalize_local_datetime(candidate).replace(second=0, microsecond=0)
    while candidate.time() <= time(23, 0):
        minute_of_day = candidate.hour * 60 + candidate.minute
        if 11 * 60 + 45 <= minute_of_day < 13 * 60 + 30:
            candidate = candidate.replace(hour=13, minute=30)
        elif candidate.minute % 15:
            candidate += timedelta(minutes=15 - candidate.minute % 15)
        else:
            return candidate
    raise ValueError("La cascade dépasse les horaires de rendez-vous de cette journée.")


def _plan_reproposal_cascade(
    rdv: RdvOstie,
    proposed_date: datetime,
    affected: list[RdvOstie],
    blocked_slots: set[datetime],
) -> list[tuple[RdvOstie, datetime]]:
    occupancy: dict[datetime, list[RdvOstie]] = {}
    original_date = _effective_datetime(rdv)
    appointments_to_reschedule = sorted(
        (
            appointment
            for appointment in affected
            if original_date <= _effective_datetime(appointment) <= proposed_date
        ),
        key=lambda item: (_effective_datetime(item), item.id),
    )
    target_capacity = 3 if rdv.urgent else 2
    appointments_kept_at_proposed_time = appointments_to_reschedule[:target_capacity - 1]
    displaced_appointments = appointments_to_reschedule[target_capacity - 1:]
    rescheduled_ids = {appointment.id for appointment in appointments_to_reschedule}

    for appointment in affected:
        if appointment.id in rescheduled_ids:
            continue
        slot = _effective_datetime(appointment)
        occupancy.setdefault(slot, []).append(appointment)
    occupancy.setdefault(proposed_date, []).append(rdv)
    occupancy[proposed_date].extend(appointments_kept_at_proposed_time)

    assignments: list[tuple[RdvOstie, datetime]] = [(rdv, proposed_date)]
    assignments.extend(
        (appointment, proposed_date)
        for appointment in appointments_kept_at_proposed_time
    )
    for displaced in displaced_appointments:
        candidate = _next_slot(proposed_date + timedelta(minutes=15))
        capacity = 3 if displaced.urgent else 2
        while candidate in blocked_slots or len(occupancy.get(candidate, [])) >= capacity:
            candidate = _next_slot(candidate + timedelta(minutes=15))
        occupancy.setdefault(candidate, []).append(displaced)
        assignments.append((displaced, candidate))

    return assignments


def re_propose_rh(db: Session, rdv_id: int, data: RdvValidateRH) -> Optional[RdvOstie]:
    rdv = db.query(RdvOstie).filter(RdvOstie.id == rdv_id).with_for_update().first()
    if not rdv:
        return None
    if data.validation_date is None:
        raise ValueError("La nouvelle heure est obligatoire.")
    proposed_date = validate_appointment_slot(data.validation_date, rdv.lieu_consultation or "antenne", rdv.raison or "")
    shift_seconds = (proposed_date - _effective_datetime(rdv)).total_seconds()
    if shift_seconds < 900 or shift_seconds > 7200 or shift_seconds % 900:
        raise ValueError("Le décalage doit être de 15 minutes à 2 heures, par tranche de 15 minutes.")
    if is_slot_blocked(db, proposed_date):
        raise ValueError("Ce créneau est bloqué par le RH.")
    original_date = _effective_datetime(rdv)
    start_of_day = original_date.replace(hour=0, minute=0, second=0, microsecond=0)
    day_after_proposal = proposed_date.replace(
        hour=0, minute=0, second=0, microsecond=0
    ) + timedelta(days=1)
    effective_date = func.coalesce(RdvOstie.validation_date, RdvOstie.rdv_manager)
    affected = (
        db.query(RdvOstie)
        .filter(
            RdvOstie.id != rdv_id,
            func.lower(RdvOstie.lieu_consultation) == "antenne",
            effective_date >= start_of_day,
            effective_date < day_after_proposal,
        )
        .order_by(effective_date, RdvOstie.id)
        .with_for_update()
        .all()
    )

    end_of_proposal_day = proposed_date.replace(
        hour=0, minute=0, second=0, microsecond=0
    ) + timedelta(days=1)
    blocked_slots = {
        slot_start
        for (slot_start,) in db.query(BlockedSlot.slot_start)
        .filter(
            BlockedSlot.slot_start >= proposed_date,
            BlockedSlot.slot_start < end_of_proposal_day,
        )
        .all()
    }
    assignments = (
        _plan_reproposal_cascade(rdv, proposed_date, affected, blocked_slots)
        if (rdv.lieu_consultation or "").lower() == "antenne"
        else [(rdv, proposed_date)]
    )
    for appointment, new_date in assignments:
        appointment.validation_date = new_date
        appointment.updated_at = local_now()
        if appointment.id == rdv_id:
            appointment.validation_rh = False
            appointment.o_n = False
            appointment.aller_ostie = False
            appointment.retour = False
            appointment.date_retour = None
            appointment.retour_ostie = None
    db.commit()
    db.refresh(rdv)
    return rdv


def validate_rh(db: Session, rdv_id: int, data: RdvValidateRH):
    rdv = get_rdv(db, rdv_id)
    if not rdv:
        return None

    rdv.validation_rh = data.validation_rh
    if data.validation_rh:
        if rdv.validation_date is None:
            rdv.validation_date = rdv.rdv_manager
        rdv.o_n = True
        rdv.aller_ostie = False
        rdv.updated_at = local_now()
    else:
        # ❌ RH choisit la datetime, personne ne peut pas y aller
        rdv.validation_date = data.validation_date
        rdv.o_n = False
        rdv.aller_ostie = False
        rdv.retour = False
        rdv.date_retour = None
        rdv.retour_ostie = None

    db.commit()
    db.refresh(rdv)
    return rdv

def set_on(db: Session, rdv_id: int, data: RdvON):
    rdv = get_rdv(db, rdv_id)
    if not rdv:
        return None
    rdv.o_n = data.o_n
    db.commit()
    db.refresh(rdv)
    return rdv

def set_aller_ostie(db: Session, rdv_id: int, aller_ostie: bool):
    rdv = get_rdv(db, rdv_id)
    if not rdv:
        return None
    if rdv.aller_ostie and not aller_ostie:
        raise ValueError("La confirmation de venue à RH ne peut pas être annulée.")
    rdv.aller_ostie = aller_ostie
    rdv.updated_at = local_now()
    db.commit()
    db.refresh(rdv)
    return rdv

def mark_returned(
    db: Session, rdv_id: int, data: RdvReturnUpdate
) -> Optional[RdvOstie]:
    rdv = get_rdv(db, rdv_id)
    if not rdv:
        return None
    if not rdv.validation_rh:
        return None
    if not rdv.aller_ostie:
        return None
    if not rdv.retour:
        rdv.retour = True
        rdv.date_retour = local_now()
    rdv.retour_ostie = data.retour_ostie
    rdv.resultat = data.resultat
    rdv.nombre_jour_absence = data.nombre_jour_absence
    rdv.type_consultation = data.type_consultation
    db.commit()
    db.refresh(rdv)
    return rdv


def update_outcome(
    db: Session, rdv_id: int, data: RdvOutcomeUpdate
) -> Optional[RdvOstie]:
    rdv = get_rdv(db, rdv_id)
    if not rdv or not rdv.retour:
        return None
    rdv.resultat = data.resultat
    rdv.nombre_jour_absence = data.nombre_jour_absence
    rdv.type_consultation = data.type_consultation
    if data.retour_ostie is not None:
        rdv.retour_ostie = data.retour_ostie
    db.commit()
    db.refresh(rdv)
    return rdv


def delete_rdv(db: Session, rdv_id: int):
    rdv = get_rdv(db, rdv_id)
    if not rdv:
        return False
    db.delete(rdv)
    db.commit()
    return True