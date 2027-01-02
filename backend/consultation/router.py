from datetime import date, datetime, time, timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from consultation import crud, schemas
from consultation.employee_snapshot import lookup_consultation_employee
from system.directory import permitted_matricules, require_team_target
from auth import require_role
from consultation.guards import (
    ensure_simple_consultation_not_early,
    ensure_rdv_manageable,
    ensure_rdv_return_manageable,
)
from database import get_db
from time_utils import local_now

router = APIRouter(tags=["Consultation médicale"])
SLOT_CAPACITY = 2
MAX_URGENT_CAPACITY = 3


@router.get("/rdv", response_model=List[schemas.RdvOut])
def list_rdv(
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    scope=permitted_matricules(db,user)
    rows=crud.list_rdv(db)
    return rows if scope is None else [r for r in rows if str(r.matricule).strip().upper() in scope]


@router.get("/availability")
def list_availability(
    week_start: date = Query(...),
    user: dict = Depends(require_role("collaborateur")),
    db: Session = Depends(get_db),
):
    monday = week_start - timedelta(days=week_start.weekday())
    start_datetime = datetime.combine(monday, time.min)
    calculated_count = crud.current_presence_count(db)
    manual_count = crud.manual_presence_count(db)
    return {
        "week_start": monday.isoformat(),
        "people_at_ostie": manual_count if manual_count is not None else calculated_count,
        "calculated_people_at_ostie": calculated_count,
        "manual_presence": manual_count is not None,
        "manual_presence_comment": crud.manual_presence_comment(db),
        "available_slots": [
            slot.isoformat(timespec="minutes")
            for slot in crud.available_slots(db, start_datetime)
        ],
    }


@router.get("/blocked-slots", response_model=List[schemas.BlockedSlotOut])
def list_blocked_slots(
    week_start: date = Query(...),
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    monday = week_start - timedelta(days=week_start.weekday())
    return crud.list_blocked_slots(db, datetime.combine(monday, time.min))


@router.post("/blocked-slots", response_model=schemas.BlockedSlotOut, status_code=201)
def create_blocked_slot(
    payload: schemas.BlockedSlotCreate,
    user: dict = Depends(require_role("rh")),
    db: Session = Depends(get_db),
):
    slot_start = schemas.normalize_local_datetime(payload.slot_start)
    if slot_start < local_now():
        raise HTTPException(409, "Un créneau passé ne peut pas être bloqué.")
    if crud.is_slot_blocked(db, slot_start):
        raise HTTPException(409, "Ce créneau est déjà bloqué.")
    blocked_slot = crud.create_blocked_slot(db, slot_start)
    if not blocked_slot:
        raise HTTPException(409, "Ce créneau est déjà bloqué.")
    return blocked_slot


@router.delete("/blocked-slots/{blocked_slot_id}")
def delete_blocked_slot(
    blocked_slot_id: int,
    user: dict = Depends(require_role("rh")),
    db: Session = Depends(get_db),
):
    if not crud.delete_blocked_slot(db, blocked_slot_id):
        raise HTTPException(404, "Créneau bloqué introuvable.")
    return {"ok": True}


@router.get("/presence")
def get_presence(
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    calculated_count = crud.current_presence_count(db)
    manual_count = crud.manual_presence_count(db)
    return {
        "people_at_ostie": manual_count if manual_count is not None else calculated_count,
        "calculated_people_at_ostie": calculated_count,
        "manual_presence": manual_count is not None,
        "manual_presence_comment": crud.manual_presence_comment(db),
    }


@router.put("/presence")
def update_presence(
    payload: schemas.PresenceUpdate,
    user: dict = Depends(require_role("rh")),
    db: Session = Depends(get_db),
):
    crud.set_manual_presence_count(db, payload.people_count, payload.comment)
    return get_presence(user, db)


@router.get(
    "/collaborator/appointments",
    response_model=List[schemas.CollaboratorAppointmentOut],
)
def list_collaborator_appointments(
    user: dict = Depends(require_role("collaborateur")),
    db: Session = Depends(get_db),
):
    scope=permitted_matricules(db,user)
    rows=crud.list_collaborator_appointments(db)
    return [] if scope is None else [r for r in rows if str(r.matricule).strip().upper() in scope]


@router.post("/rdv", response_model=schemas.RdvOut, status_code=201)
def create_rdv(
    request: Request,
    payload: schemas.RdvCreate,
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    appointment_date = schemas.normalize_local_datetime(payload.rdv_manager)
    if appointment_date.date() < local_now().date():
        raise HTTPException(409, "Un rendez-vous ne peut pas être créé pour une date passée.")
    # Serialize appointment creation and rescheduling until the transaction commits.
    db.execute(text("LOCK TABLE consulteo.rdvostie IN SHARE ROW EXCLUSIVE MODE"))
    if crud.is_slot_blocked(db, appointment_date):
        raise HTTPException(409, "Ce créneau est bloqué par le RH car l'OSTIE est bondé.")
    if payload.lieu_consultation == "antenne":
        count = crud.count_slot(db, payload.rdv_manager)
        capacity = MAX_URGENT_CAPACITY if payload.urgent else SLOT_CAPACITY
        if count >= capacity:
            message = (
                f"Ce créneau Antenne est complet ({count}/{capacity})."
                if payload.urgent
                else f"Ce créneau Antenne est complet ({SLOT_CAPACITY} personnes). Un cas urgent peut prendre la troisième place."
            )
            raise HTTPException(409, message)
    require_team_target(db,user,payload.matricule,allow_self=True)
    employee = lookup_consultation_employee(db, payload.matricule)
    rdv = crud.create_rdv(db, payload, employee)
    request.state.audit_entity_id = str(rdv.id)
    request.state.audit_summary = (
        f"Nouveau rendez-vous #{rdv.id} créé et automatiquement validé"
        if rdv.validation_rh
        else f"Nouveau rendez-vous #{rdv.id} créé en attente de validation"
    )
    return rdv


@router.get("/rdv/collaborateur/{matricule}", response_model=schemas.EmployeeSnapshotOut)
def consultation_employee(matricule: str, user: dict = Depends(require_role("production","rh","support")),
                          db: Session = Depends(get_db)):
    require_team_target(db,user,matricule,allow_self=True)
    return lookup_consultation_employee(db, matricule)


@router.get("/rdv/{rdv_id}", response_model=schemas.RdvOut)
def get_rdv(
    rdv_id: int,
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    rdv = crud.get_rdv(db, rdv_id)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    require_team_target(db,user,rdv.matricule,allow_self=True)
    return rdv


@router.put("/rdv/{rdv_id}/validation-rh", response_model=schemas.RdvOut)
def validate_rh(
    request: Request,
    rdv_id: int,
    payload: schemas.RdvValidateRH,
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    db.execute(text("LOCK TABLE consulteo.rdvostie IN SHARE ROW EXCLUSIVE MODE"))
    rdv = crud.get_rdv(db, rdv_id)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    require_team_target(db,user,rdv.matricule,allow_self=True)
    ensure_rdv_manageable(rdv, user)
    if rdv.validation_rh:
        raise HTTPException(
            409,
            "Ce rendez-vous est déjà validé. Seul le suivi du retour reste disponible.",
        )
    if payload.validation_rh:
        ensure_simple_consultation_not_early(rdv)

    if not payload.validation_rh:
        original_date = schemas.normalize_local_datetime(rdv.validation_date or rdv.rdv_manager)
        proposed_date = payload.validation_date
        if proposed_date is None:
            raise HTTPException(422, "La nouvelle date est obligatoire")
        proposed_date = schemas.normalize_local_datetime(proposed_date)
        shift_seconds = (proposed_date - original_date).total_seconds()
        if shift_seconds < 900 or shift_seconds > 7200 or shift_seconds % 900:
            raise HTTPException(400, "Le décalage doit être de 15 minutes à 2 heures, par tranche de 15 minutes.")
        try:
            rdv = crud.re_propose_rh(db, rdv_id, payload)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        if not rdv:
            raise HTTPException(404, "RDV introuvable")
        request.state.audit_summary = f"Nouvelle date proposée pour le rendez-vous #{rdv_id}"
        return rdv

    rdv = crud.validate_rh(db, rdv_id, payload)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    request.state.audit_summary = f"Rendez-vous #{rdv_id} validé"
    return rdv


@router.put("/rdv/{rdv_id}/o-n", response_model=schemas.RdvOut)
def set_on(
    request: Request,
    rdv_id: int,
    payload: schemas.RdvON,
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    rdv = crud.get_rdv(db, rdv_id)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    require_team_target(db,user,rdv.matricule,allow_self=True)
    ensure_rdv_manageable(rdv, user)
    if rdv.validation_rh:
        raise HTTPException(
            409,
            "Ce rendez-vous est déjà validé. Seul le suivi du retour reste disponible.",
        )
    rdv = crud.set_on(db, rdv_id, payload)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    answer = "OUI" if payload.o_n else "NON"
    request.state.audit_summary = f"Réponse {answer} enregistrée pour le rendez-vous #{rdv_id}"
    return rdv


@router.put("/rdv/{rdv_id}/aller-ostie", response_model=schemas.RdvOut)
def set_aller_ostie(
    request: Request,
    rdv_id: int,
    payload: schemas.RdvAllerOstie,
    user: dict = Depends(require_role("rh")),
    db: Session = Depends(get_db),
):
    rdv = crud.get_rdv(db, rdv_id)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    require_team_target(db,user,rdv.matricule,allow_self=True)
    if not rdv.validation_rh:
        raise HTTPException(409, "La venue à RH ne peut être confirmée qu'après validation RH.")
    if rdv.aller_ostie and not payload.aller_ostie:
        raise HTTPException(409, "La confirmation de venue à RH est définitive et ne peut pas être annulée.")
    rdv = crud.set_aller_ostie(db, rdv_id, payload.aller_ostie)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    request.state.audit_summary = (
        f"Passage à RH confirmé pour le rendez-vous #{rdv_id}"
        if payload.aller_ostie
        else f"Passage à RH non confirmé pour le rendez-vous #{rdv_id}"
    )
    return rdv


@router.put("/rdv/{rdv_id}/retour", response_model=schemas.RdvOut)
def mark_returned(
    request: Request,
    rdv_id: int,
    payload: schemas.RdvReturnUpdate,
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    rdv = crud.get_rdv(db, rdv_id)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    require_team_target(db,user,rdv.matricule,allow_self=True)
    if rdv.retour:
        raise HTTPException(409, "Le retour et les informations du rendez-vous sont déjà enregistrés.")
    appointment_date = ensure_rdv_return_manageable(rdv)
    if not rdv.validation_rh:
        raise HTTPException(409, "Le retour ne peut être enregistré qu'après validation RH.")
    if not rdv.aller_ostie:
        raise HTTPException(409, "La venue à RH pour récupérer le billet doit d'abord être confirmée.")
    if appointment_date > local_now():
        raise HTTPException(409, "Le retour ne peut être enregistré qu'après l'heure du rendez-vous.")
    rdv = crud.mark_returned(db, rdv_id, payload)
    if rdv:
        request.state.audit_summary = f"Retour enregistré; suivi terminé pour le rendez-vous #{rdv_id}"
    return rdv


@router.put("/rdv/{rdv_id}/resultat", response_model=schemas.RdvOut)
def update_outcome(
    rdv_id: int,
    payload: schemas.RdvOutcomeUpdate,
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    rdv = crud.get_rdv(db, rdv_id)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    require_team_target(db,user,rdv.matricule,allow_self=True)
    raise HTTPException(409, "Les informations doivent être enregistrées lors de la confirmation du retour; elles sont ensuite en lecture seule.")


@router.delete("/rdv/{rdv_id}")
def delete_rdv(
    request: Request,
    rdv_id: int,
    user: dict = Depends(require_role("production", "rh", "support")),
    db: Session = Depends(get_db),
):
    rdv = crud.get_rdv(db, rdv_id)
    if not rdv:
        raise HTTPException(404, "RDV introuvable")
    require_team_target(db,user,rdv.matricule,allow_self=True)
    if rdv.aller_ostie or rdv.retour:
        raise HTTPException(
            409,
            "Ce rendez-vous ne peut plus être annulé : le collaborateur a déjà récupéré son billet ou son retour a été enregistré.",
        )
    if not crud.delete_rdv(db, rdv_id):
        raise HTTPException(404, "RDV introuvable")
    request.state.audit_summary = f"Rendez-vous #{rdv_id} annulé"
    return {"ok": True}
