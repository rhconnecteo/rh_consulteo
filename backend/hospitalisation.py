from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, ConfigDict, model_validator
from sqlalchemy import Column, Integer, String, Date, Text
from sqlalchemy.orm import Session
from database import Base, get_db
from auth import require_role

router = APIRouter(tags=["hospitalisation", "absences"])

class Hospitalisation(Base):
    __tablename__ = "hospitalisations"
    id = Column(Integer, primary_key=True)
    matricule = Column(String(50), nullable=False, index=True)
    nom_prenoms = Column(String(255), nullable=False)
    fonction = Column(String(150), nullable=False)
    sexe = Column(String(30), nullable=False)
    rattachement = Column(String(150), nullable=False)
    date_debut = Column(Date, nullable=False, index=True)
    date_retour = Column(Date, nullable=True)
    motif = Column(Text, nullable=False)

class HospitalisationIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    matricule: str = Field(min_length=1, max_length=50)
    nom_prenoms: str = Field(min_length=1, max_length=255)
    fonction: str = Field(min_length=1, max_length=150)
    sexe: str = Field(min_length=1, max_length=30)
    rattachement: str = Field(min_length=1, max_length=150)
    date_debut: date
    date_retour: Optional[date] = None
    motif: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def validate_dates(self):
        if self.date_retour and self.date_retour < self.date_debut:
            raise ValueError("La date de retour doit être postérieure ou égale à la date de début.")
        return self

class HospitalisationOut(HospitalisationIn):
    model_config = ConfigDict(from_attributes=True)
    id: int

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

class Absence(Base):
    __tablename__ = "rh_absences"
    id = Column(Integer, primary_key=True)
    categorie = Column(String(30), nullable=False, index=True)
    matricule = Column(String(50), nullable=False, index=True)
    nom_prenoms = Column(String(255), nullable=False)
    fonction = Column(String(150), nullable=False)
    sexe = Column(String(30), nullable=False)
    rattachement = Column(String(150), nullable=False)
    date_debut = Column(Date, nullable=False)
    date_fin_prevue = Column(Date, nullable=True)
    date_retour = Column(Date, nullable=True)
    motif = Column(Text, nullable=False)
    justificatif = Column(String(30), nullable=False)
    prolongation = Column(String(10), nullable=False)
    observation = Column(Text, nullable=False)

class AbsenceIn(HospitalisationIn):
    date_fin_prevue: Optional[date] = None
    motif: str = Field(default="", max_length=2000)
    justificatif: str = Field(pattern="^(En attente|Reçu|Non requis)$")
    prolongation: str = Field(pattern="^(Oui|Non)$")
    observation: str = Field(default="", max_length=2000)

    @model_validator(mode="after")
    def validate_end(self):
        if self.date_fin_prevue and self.date_fin_prevue < self.date_debut:
            raise ValueError("Date de fin prévue invalide.")
        return self

class AbsenceOut(AbsenceIn):
    model_config = ConfigDict(from_attributes=True)
    id: int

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
