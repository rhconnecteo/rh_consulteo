from datetime import date, datetime
from typing import Literal, Optional

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, field_validator

CantineAdditionComment = Literal["N'a pas de choix", "Ne fait pas de choix", "Pas de planning"]


class CantineLinkUpdate(BaseModel):
    link: Optional[AnyHttpUrl] = None


class CantineLinkOut(BaseModel):
    link: Optional[str]


class CantineAddition(BaseModel):
    matricule: str = Field(min_length=1, max_length=50)
    nom_prenom: str = Field(min_length=1, max_length=255)
    date: date
    planning: Optional[str] = Field(default=None, max_length=1000)
    choix: Optional[str] = Field(default=None, max_length=255)
    commentaire: CantineAdditionComment

    @field_validator("matricule", "nom_prenom")
    @classmethod
    def normalize_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Ce champ est obligatoire.")
        return normalized

    @field_validator("planning", "choix")
    @classmethod
    def normalize_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return value.strip() or None


class CantineBatchAddition(BaseModel):
    matricule: str = Field(min_length=1, max_length=50)
    nom_prenom: str = Field(min_length=1, max_length=255)
    dates: list[date] = Field(min_length=1, max_length=7)
    planning: Optional[str] = Field(default=None, max_length=1000)
    choix: Optional[str] = Field(default=None, max_length=255)
    commentaire: CantineAdditionComment

    @field_validator("matricule", "nom_prenom")
    @classmethod
    def normalize_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Ce champ est obligatoire.")
        return normalized

    @field_validator("planning", "choix")
    @classmethod
    def normalize_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return value.strip() or None


class CantineCollaboratorDay(BaseModel):
    date: date
    planning: Optional[str] = Field(default=None, max_length=1000)
    choix: Optional[str] = Field(default=None, max_length=255)
    commentaire: CantineAdditionComment


class CantineCollaboratorCreate(BaseModel):
    matricule: str = Field(min_length=1, max_length=50)
    nom_prenom: str = Field(min_length=1, max_length=255)
    jours: list[CantineCollaboratorDay] = Field(min_length=1, max_length=7)

    @field_validator("matricule", "nom_prenom")
    @classmethod
    def normalize_required_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Ce champ est obligatoire.")
        return normalized


class CantineAssignment(BaseModel):
    commentaire: Optional[str] = Field(default=None, max_length=1000)
    matricule: str = Field(min_length=1, max_length=50)
    nom_prenom: str = Field(min_length=1, max_length=255)

    @field_validator("matricule", "nom_prenom")
    @classmethod
    def normalize_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Ce champ est obligatoire.")
        return normalized


class CantineDecision(BaseModel):
    validation: bool


class CantineBatchDecision(BaseModel):
    dates: list[date] = Field(min_length=1, max_length=7)
    validation: bool


class CantineCopyBatch(BaseModel):
    dates: list[date] = Field(min_length=1, max_length=7)

    @field_validator("dates")
    @classmethod
    def unique_dates(cls, value: list[date]) -> list[date]:
        if len(set(value)) != len(value):
            raise ValueError("Une date ne peut être sélectionnée qu'une seule fois.")
        return value


class CantineCollaboratorOut(BaseModel):
    matricule: str
    nom_prenom: Optional[str]


class CantineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    matricule: str
    nom_prenom: Optional[str]
    date: date
    planning: Optional[str]
    choix: Optional[str]
    attribution: Optional[str]
    attribution_source_matricule: Optional[str]
    commentaire: Optional[str]
    copied_at: Optional[datetime] = None
    is_requester: bool = False
    is_self: bool = False
    rajout: Optional[bool]
    validation: Optional[bool]


class CantineMailActionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    action_type: Literal["rajout", "attribution"]
    matricule: str
    nom_prenom: Optional[str]
    date: date
    planning: Optional[str]
    repas: Optional[str]
    commentaire: Optional[str]
    source_matricule: Optional[str]
    created_at: datetime
    copied_at: Optional[datetime] = None


class CantineMailActionBatch(BaseModel):
    action_ids: list[int] = Field(min_length=1, max_length=500)

    @field_validator("action_ids")
    @classmethod
    def unique_action_ids(cls, value: list[int]) -> list[int]:
        if len(set(value)) != len(value):
            raise ValueError("Une action ne peut être sélectionnée qu'une seule fois.")
        return value
