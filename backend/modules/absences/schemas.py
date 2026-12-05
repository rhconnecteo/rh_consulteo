from datetime import date
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict, model_validator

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

class AbsenceIn(HospitalisationIn):
    sexe: str = Field(default="Non renseigné", min_length=1, max_length=30)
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

