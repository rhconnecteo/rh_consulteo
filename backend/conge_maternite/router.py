from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from auth import require_role
from database import get_db
from modules.absences.router import list_absences, create_absence, update_absence
from .schemas import AbsenceIn, AbsenceOut

router = APIRouter(prefix="/absences/conge-maternite", tags=["conge-maternite"])
CATEGORY = "conge-maternite"

@router.get("", response_model=list[AbsenceOut])
def list_records(user: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    return list_absences(CATEGORY, user, db)

@router.post("", response_model=AbsenceOut, status_code=201)
def create_record(payload: AbsenceIn, user: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    return create_absence(CATEGORY, payload, user, db)

@router.put("/{record_id}", response_model=AbsenceOut)
def update_record(record_id: int, payload: AbsenceIn, user: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    return update_absence(CATEGORY, record_id, payload, user, db)
