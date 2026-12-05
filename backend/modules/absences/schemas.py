from datetime import date
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict, model_validator

from hospitalisation.schemas import HospitalisationIn, HospitalisationOut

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
