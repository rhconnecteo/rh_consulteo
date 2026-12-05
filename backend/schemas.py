from datetime import datetime, time
from typing import Literal, Optional
from pydantic import AnyHttpUrl, BaseModel, Field, field_validator, model_validator
from time_utils import LOCAL_TIMEZONE


def normalize_local_datetime(value: datetime) -> datetime:
    return value.astimezone(LOCAL_TIMEZONE).replace(tzinfo=None) if value.tzinfo else value


def validate_appointment_slot(value: datetime) -> datetime:
    local_value = normalize_local_datetime(value)
    minute_of_day = local_value.hour * 60 + local_value.minute
    outside_hours = minute_of_day <= 7 * 60 + 45 or minute_of_day >= 17 * 60
    if local_value.minute % 15 or local_value.second or local_value.microsecond:
        raise ValueError("Les rendez-vous doivent commencer sur un créneau de 15 minutes.")
    if minute_of_day > 23 * 60 or not (
        outside_hours or 8 * 60 <= minute_of_day < 17 * 60
    ):
        raise ValueError("Les rendez-vous doivent être fixés entre 00 h 00 et 23 h 00.")
    if 11 * 60 + 45 <= minute_of_day < 13 * 60 + 30:
        raise ValueError("Aucun rendez-vous n'est autorisé entre 11 h 45 et 13 h 30.")
    return local_value

class RdvBase(BaseModel):
    matricule: str
    rdv_manager: datetime
    raison: Optional[str] = None
    lieu_consultation: Optional[Literal["antenne", "autres"]] = None
    planning_jour_j_debut: str = Field(default="08:00", pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    planning_jour_j_fin: str = Field(default="14:00", pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    planning_jour_j1_debut: str = Field(default="13:00", pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    planning_jour_j1_fin: str = Field(default="18:00", pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    urgent: bool = False

    @field_validator("lieu_consultation", mode="before")
    @classmethod
    def normalize_location(
        cls, value: Optional[Literal["antenne", "autres"]]
    ) -> Optional[Literal["antenne", "autres"]]:
        return value.strip().lower() if isinstance(value, str) else value

class RdvCreate(RdvBase):
    raison: str = Field(min_length=1, max_length=1000)
    lieu_consultation: Literal["antenne", "autres"]

    @field_validator("raison")
    @classmethod
    def check_reason(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Le motif est obligatoire.")
        return value

    @field_validator("rdv_manager")
    @classmethod
    def check_slot(cls, value: datetime) -> datetime:
        return validate_appointment_slot(value)

    @model_validator(mode="after")
    def check_urgent_location(self):
        if self.lieu_consultation == "autres" and self.urgent:
            raise ValueError("Le cas urgent ne s'applique qu'aux rendez-vous Antenne.")
        return self

class RdvValidateRH(BaseModel):
    validation_rh: bool
    validation_date: Optional[datetime] = None   # requis seulement si validation_rh = False

    @field_validator("validation_date")
    @classmethod
    def check_slot(cls, value: Optional[datetime]) -> Optional[datetime]:
        return validate_appointment_slot(value) if value is not None else None

    @model_validator(mode="after")
    def check_date(self):
        if not self.validation_rh and not self.validation_date:
            raise ValueError("validation_date est obligatoire quand validation_rh = false")
        return self

class RdvON(BaseModel):
    o_n: bool

class RdvAllerOstie(BaseModel):
    aller_ostie: bool

class RdvReturnUpdate(BaseModel):
    resultat: Literal["consultation", "RM", "M"]
    type_consultation: str = Field(min_length=1, max_length=1000)
    retour_ostie: time
    nombre_jour_absence: Optional[float] = Field(default=None, ge=0.5, multiple_of=0.5)

    @field_validator("type_consultation")
    @classmethod
    def check_consultation_type(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Le type de consultation est obligatoire.")
        return value

    @model_validator(mode="after")
    def check_absence_days(self):
        if self.resultat in {"RM", "M"} and self.nombre_jour_absence is None:
            raise ValueError("Le nombre de jours d'absence est obligatoire pour un repos médical ou une assistance maternelle/paternelle.")
        if self.resultat == "consultation":
            self.nombre_jour_absence = None
        return self

class RdvOutcomeUpdate(BaseModel):
    resultat: Literal["consultation", "RM", "M"]
    nombre_jour_absence: Optional[float] = Field(default=None, ge=0.5, multiple_of=0.5)
    type_consultation: str = Field(min_length=1, max_length=1000)
    retour_ostie: Optional[time] = None

    @field_validator("type_consultation")
    @classmethod
    def check_consultation_type(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Le type de consultation est obligatoire.")
        return value

    @model_validator(mode="after")
    def check_absence_days(self):
        if self.resultat in {"RM", "M"} and self.nombre_jour_absence is None:
            raise ValueError("Le nombre de jours d'absence est obligatoire pour un repos médical ou une assistance maternelle/paternelle.")
        if self.resultat == "consultation":
            self.nombre_jour_absence = None
        return self


class BlockedSlotCreate(BaseModel):
    slot_start: datetime

    @field_validator("slot_start")
    @classmethod
    def check_slot(cls, value: datetime) -> datetime:
        return validate_appointment_slot(value)


class BlockedSlotOut(BaseModel):
    id: int
    slot_start: datetime

    class Config:
        from_attributes = True


class LoginRequest(BaseModel):
    username: str
    password: str

class LoginResponse(BaseModel):
    access_token: str
    token_type: str
    role: str
    username: str
    user_id: str


class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=12, max_length=256)
    employee_number: Optional[str] = Field(default=None, max_length=50)
    first_name: Optional[str] = Field(default=None, max_length=100)
    last_name: Optional[str] = Field(default=None, max_length=100)
    email: Optional[str] = Field(default=None, max_length=255)
    role_code: Literal["rh", "production", "support", "collaborateur"]

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 2:
            raise ValueError("Le nom d'utilisateur doit contenir au moins deux caractères.")
        return normalized


class RegistrationRequest(BaseModel):
    username: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=12, max_length=256)
    employee_number: str = Field(min_length=1, max_length=50)
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)

    @field_validator("username", "employee_number", "first_name", "last_name")
    @classmethod
    def normalize_fields(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Champ obligatoire.")
        return value


class UserUpdate(BaseModel):
    username: Optional[str] = Field(default=None, min_length=2, max_length=80)
    new_password: Optional[str] = Field(default=None, min_length=12, max_length=256)
    employee_number: Optional[str] = Field(default=None, max_length=50)
    first_name: Optional[str] = Field(default=None, max_length=100)
    last_name: Optional[str] = Field(default=None, max_length=100)
    email: Optional[str] = Field(default=None, max_length=255)
    role_code: Optional[Literal["rh", "production", "support", "collaborateur"]] = None
    is_active: Optional[bool] = None

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        normalized = value.strip()
        if len(normalized) < 2:
            raise ValueError("Le nom d'utilisateur doit contenir au moins deux caractères.")
        return normalized


class UserOut(BaseModel):
    user_id: int
    username: str
    employee_number: Optional[str]
    first_name: Optional[str]
    last_name: Optional[str]
    email: Optional[str]
    role_code: str
    is_active: bool
    last_login_at: Optional[datetime]
    created_at: datetime


class AuditLogOut(BaseModel):
    appointment_matricule: Optional[str] = None
    appointment_date: Optional[datetime] = None
    audit_id: int
    occurred_at: datetime
    actor_user_id: Optional[int]
    actor_username: Optional[str]
    action: str
    module: str
    entity_type: Optional[str]
    entity_id: Optional[str]
    summary: str
    before_data: Optional[dict]
    after_data: Optional[dict]
    source_ip: Optional[str]
    user_agent: Optional[str]

class RdvOut(RdvBase):
    id: int
    resultat: Optional[str]
    nombre_jour_absence: Optional[float]
    type_consultation: Optional[str]
    validation_rh: bool
    validation_date: Optional[datetime]
    o_n: bool
    aller_ostie: bool
    retour: bool
    date_retour: Optional[datetime]
    retour_ostie: Optional[time]
    created_at: datetime
    updated_at: Optional[datetime]

    class Config:
        from_attributes = True


class PresenceUpdate(BaseModel):
    people_count: Optional[int] = Field(default=None, ge=0)
    comment: Optional[str] = Field(default=None, max_length=500)

    @field_validator("comment")
    @classmethod
    def normalize_comment(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None


class RhInformationUpdate(BaseModel):
    text: Optional[str] = Field(default=None, max_length=3000)
    link: Optional[AnyHttpUrl] = None
    urgent: bool = False

    @field_validator("text")
    @classmethod
    def normalize_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return value.strip() or None

    @model_validator(mode="after")
    def check_urgent_requires_text(self):
        if self.urgent and not self.text:
            raise ValueError("Une information doit contenir du texte pour être marquée importante et urgente.")
        return self


class RhInformationOut(BaseModel):
    text: Optional[str]
    link: Optional[str]
    urgent: bool


class CollaboratorAppointmentOut(BaseModel):
    id: int
    matricule: str
    rdv_manager: datetime
    validation_date: Optional[datetime]
    validation_rh: bool

    class Config:
        from_attributes = True