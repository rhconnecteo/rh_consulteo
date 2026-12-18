from datetime import date, timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

import cantine.crud as crud
from auth import require_role
from cantine.schemas import (
    CantineAddition,
    CantineAssignment,
    CantineBatchAddition,
    CantineBatchDecision,
    CantineCopyBatch,
    CantineCollaboratorCreate,
    CantineCollaboratorOut,
    CantineDecision,
    CantineMailActionBatch,
    CantineMailActionOut,
    CantineLinkOut,
    CantineLinkUpdate,
    CantineOut,
)
from database import get_db
from models import AppUser

router = APIRouter(prefix="/cantine", tags=["Cantine"])


@router.get("/lien-choix", response_model=CantineLinkOut)
def get_choice_link(db: Session = Depends(get_db)):
    return {"link": crud.get_choice_link(db)}


@router.put("/rh/lien-choix", response_model=CantineLinkOut)
def update_choice_link(
    payload: CantineLinkUpdate,
    _: dict = Depends(require_role("rh", module="cantine")),
    db: Session = Depends(get_db),
):
    link = str(payload.link) if payload.link else None
    return {"link": crud.set_choice_link(db, link)}


@router.get("", response_model=List[CantineOut])
def list_cantine(
    week_start: date = Query(...),
    user: dict = Depends(require_role("production", "rh", "collaborateur", "support", module="cantine")),
    db: Session = Depends(get_db),
):
    monday = week_start - timedelta(days=week_start.weekday())
    entries = crud.list_week(db, monday)
    username = user.get("username")
    is_rh = user.get("role") == "rh"
    is_collaborator = user.get("role") == "collaborateur"
    own_matricule = ""
    if user.get("role") == "collaborateur":
        employee_number = db.query(AppUser.employee_number).filter(
            AppUser.user_id == int(user["user_id"])
        ).scalar()
        own_matricule = str(employee_number or username or "").strip().upper()

    result = []
    for entry in entries:
        is_self = bool(
            own_matricule
            and str(entry.matricule or "").strip().upper() == own_matricule
        )
        is_requester = bool(username and entry.requested_by_username == username)
        result.append({
            "matricule": entry.matricule,
            "nom_prenom": entry.nom_prenom,
            "date": entry.date,
            "planning": entry.planning,
            "choix": entry.choix,
            "attribution": entry.attribution,
            "attribution_source_matricule": entry.attribution_source_matricule,
            "commentaire": entry.commentaire,
            "copied_at": entry.copied_at if is_rh or is_requester else None,
            "is_requester": is_requester,
            "is_self": is_self,
            "rajout": entry.rajout,
            "validation": entry.validation if is_rh or is_requester or is_self or is_collaborator else None,
        })
    return result


@router.get("/disponibles")
def list_available_meals(
    week_start: date = Query(...),
    _: dict = Depends(require_role("production", "rh", "collaborateur", "support", module="cantine")),
    db: Session = Depends(get_db),
):
    monday = week_start - timedelta(days=week_start.weekday())
    return crud.list_meals_available(db, monday)


@router.get("/collaborateurs", response_model=List[CantineCollaboratorOut])
def list_collaborators(
    _: dict = Depends(require_role("production", "rh", "support", module="cantine")),
    db: Session = Depends(get_db),
):
    return [
        {"matricule": matricule, "nom_prenom": nom_prenom}
        for matricule, nom_prenom in crud.list_collaborators(db)
    ]


@router.get("/rh/actions-mail", response_model=List[CantineMailActionOut])
def list_pending_mail_actions(
    week_start: date = Query(...),
    _: dict = Depends(require_role("rh", module="cantine")),
    db: Session = Depends(get_db),
):
    monday = week_start - timedelta(days=week_start.weekday())
    return crud.list_pending_mail_actions(db, monday)


@router.put("/rh/actions-mail/terminer")
def complete_mail_actions(
    payload: CantineMailActionBatch,
    _: dict = Depends(require_role("rh", module="cantine")),
    db: Session = Depends(get_db),
):
    try:
        count = crud.complete_mail_actions(db, payload.action_ids)
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error
    return {"ok": True, "count": count}


@router.put("/rh/actions-mail/copier")
def copy_mail_actions(
    payload: CantineMailActionBatch,
    _: dict = Depends(require_role("rh", module="cantine")),
    db: Session = Depends(get_db),
):
    try:
        count = crud.copy_mail_actions(db, payload.action_ids)
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error
    return {"ok": True, "count": count}


@router.post("/collaborateurs", response_model=List[CantineOut], status_code=201)
def create_collaborator(
    payload: CantineCollaboratorCreate,
    user: dict = Depends(require_role("production", "rh", "support", module="cantine")),
    db: Session = Depends(get_db),
):
    try:
        return crud.create_collaborator(
            db, payload, approved=user["role"] == "rh", requester=user["username"]
        )
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error


@router.post("", response_model=CantineOut, status_code=201)
def request_addition(
    payload: CantineAddition,
    user: dict = Depends(require_role("production", "rh", "support", module="cantine")),
    db: Session = Depends(get_db),
):
    try:
        batch = CantineBatchAddition(
            matricule=payload.matricule,
            nom_prenom=payload.nom_prenom,
            dates=[payload.date],
            planning=payload.planning,
            choix=payload.choix,
            commentaire=payload.commentaire,
        )
        return crud.create_additions(
            db, batch, approved=user["role"] == "rh", requester=user["username"]
        )[0]
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error


@router.post("/rajouts", response_model=List[CantineOut], status_code=201)
def request_additions(
    payload: CantineBatchAddition,
    user: dict = Depends(require_role("production", "rh", "support", module="cantine")),
    db: Session = Depends(get_db),
):
    try:
        return crud.create_additions(
            db, payload, approved=user["role"] == "rh", requester=user["username"]
        )
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error


@router.put("/{meal_date}/{matricule}/validation")
def validate_addition(
    meal_date: date,
    matricule: str,
    payload: CantineDecision,
    _: dict = Depends(require_role("rh", module="cantine")),
    db: Session = Depends(get_db),
):
    entry = crud.get_entry(db, matricule, meal_date)
    if not entry:
        raise HTTPException(404, "Rajout introuvable.")
    try:
        crud.decide_additions(db, [entry], payload.validation)
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error
    return {"ok": True, "validation": payload.validation}


@router.put("/{matricule}/validation-multiple")
def validate_additions(
    matricule: str,
    payload: CantineBatchDecision,
    _: dict = Depends(require_role("rh", module="cantine")),
    db: Session = Depends(get_db),
):
    if len(set(payload.dates)) != len(payload.dates):
        raise HTTPException(422, "Une date ne peut être sélectionnée qu'une seule fois.")
    entries = crud.get_pending_additions(db, matricule, payload.dates)
    if len(entries) != len(payload.dates):
        raise HTTPException(409, "Un ou plusieurs rajouts sont introuvables ou déjà traités.")
    try:
        crud.decide_additions(db, entries, payload.validation)
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error
    return {"ok": True, "validation": payload.validation, "count": len(entries)}


@router.put("/rh/rajouts/{matricule}/copier-valider")
def copy_and_validate_additions(
    matricule: str,
    payload: CantineCopyBatch,
    _: dict = Depends(require_role("rh", module="cantine")),
    db: Session = Depends(get_db),
):
    entries = crud.get_pending_additions(db, matricule, payload.dates)
    if len(entries) != len(payload.dates):
        raise HTTPException(409, "Un ou plusieurs rajouts sont introuvables ou déjà traités.")
    try:
        crud.decide_additions(db, entries, approve=True, copied=True)
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error
    return {"ok": True, "validation": True, "copied": True, "count": len(entries)}


@router.post("/{meal_date}/{matricule}/annuler")
def cancel_meal(
    meal_date: date,
    matricule: str,
    _: dict = Depends(require_role("production", "rh", "support", module="cantine")),
    db: Session = Depends(get_db),
):
    entry = crud.get_entry(db, matricule, meal_date)
    if not entry:
        raise HTTPException(404, "Repas introuvable.")
    try:
        meal = crud.release_meal(db, entry)
        return {"ok": True, "id": meal.id, "date": meal.date, "repas": meal.repas}
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@router.post("/disponibles/{pool_id}/attribuer", response_model=CantineOut)
def assign_meal(
    pool_id: int,
    payload: CantineAssignment,
    user: dict = Depends(require_role("production", "rh", "support", module="cantine")),
    db: Session = Depends(get_db),
):
    available_meal = crud.get_meal_pool_entry(db, pool_id)
    if not available_meal:
        raise HTTPException(404, "Repas disponible introuvable.")
    try:
        return crud.assign_meal(db, available_meal, payload, requester=user["username"])
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error


@router.post("/{meal_date}/{matricule}/attribuer", response_model=CantineOut)
def direct_assign_meal(meal_date: date, matricule: str, payload: CantineAssignment, user: dict = Depends(require_role("production", "rh", "support", module="cantine")), db: Session = Depends(get_db)):
    if not payload.commentaire or not payload.commentaire.strip():
        raise HTTPException(422, "Le commentaire est obligatoire.")
    entry = crud.get_entry(db, matricule, meal_date)
    if not entry:
        raise HTTPException(404, "Repas introuvable.")
    try:
        meal = crud.release_meal(db, entry, commit=False)
        return crud.assign_meal(db, meal, payload, requester=user["username"])
    except ValueError as error:
        db.rollback()
        raise HTTPException(409, str(error)) from error
