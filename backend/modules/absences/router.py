from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from auth import require_role
from .models import Absence
from .schemas import AbsenceIn, AbsenceOut

router = APIRouter(tags=["hospitalisation", "absences"])

def check_category(categorie):
    if categorie not in ("arret-maladie", "conge-maternite"):
        raise HTTPException(404, "Catégorie inconnue.")

@router.get("/absences/{categorie}", response_model=list[AbsenceOut])
def list_absences(categorie: str, _: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    check_category(categorie)
    return db.query(Absence).filter_by(categorie=categorie).order_by(Absence.date_debut.desc(), Absence.id.desc()).all()

@router.post("/absences/{categorie}", response_model=AbsenceOut, status_code=201)
def create_absence(categorie: str, payload: AbsenceIn, _: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    check_category(categorie)
    record = Absence(categorie=categorie, **payload.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record

@router.put("/absences/{categorie}/{record_id}", response_model=AbsenceOut)
def update_absence(categorie: str, record_id: int, payload: AbsenceIn, _: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    check_category(categorie)
    record = db.query(Absence).filter_by(categorie=categorie, id=record_id).with_for_update().first()
    if record is None:
        raise HTTPException(404, "Absence introuvable.")
    for key, value in payload.model_dump().items():
        setattr(record, key, value)
    db.commit()
    db.refresh(record)
    return record
