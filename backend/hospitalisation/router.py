from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from auth import require_role
from .models import Hospitalisation
from .schemas import HospitalisationIn, HospitalisationOut

router = APIRouter(tags=["hospitalisation", "absences"])

@router.get("/hospitalisation", response_model=list[HospitalisationOut])
def list_records(_: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    return db.query(Hospitalisation).order_by(Hospitalisation.date_debut.desc(), Hospitalisation.id.desc()).all()

@router.post("/hospitalisation", response_model=HospitalisationOut, status_code=201)
def create_record(payload: HospitalisationIn, _: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    record = Hospitalisation(**payload.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record

@router.put("/hospitalisation/{record_id}", response_model=HospitalisationOut)
def update_record(record_id: int, payload: HospitalisationIn, _: dict = Depends(require_role("rh")), db: Session = Depends(get_db)):
    record = db.query(Hospitalisation).filter_by(id=record_id).with_for_update().first()
    if record is None:
        raise HTTPException(404, "Hospitalisation introuvable.")
    for key, value in payload.model_dump().items():
        setattr(record, key, value)
    db.commit()
    db.refresh(record)
    return record

