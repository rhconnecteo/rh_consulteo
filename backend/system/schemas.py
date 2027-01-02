from datetime import datetime, time
from typing import Literal, Optional
from pydantic import AnyHttpUrl, BaseModel, Field, field_validator, model_validator
from time_utils import LOCAL_TIMEZONE
from system.module_access import ModuleId


class LoginRequest(BaseModel):
    username: str
    password: str
    fonction: Optional[str] = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str
    role: str
    username: str
    user_id: str
    modules: list[ModuleId]
    must_change_password: bool = False


class SessionOut(BaseModel):
    user_id: str
    username: str
    role: str
    modules: list[ModuleId]
    must_change_password: bool = False


class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=12, max_length=256)
    employee_number: Optional[str] = Field(default=None, max_length=50)
    first_name: Optional[str] = Field(default=None, max_length=100)
    last_name: Optional[str] = Field(default=None, max_length=100)
    email: Optional[str] = Field(default=None, max_length=255)
    role_code: Literal["rh", "production", "support", "collaborateur", "hro_sanction", "qvct", "hrbp"]
    allowed_modules: Optional[list[ModuleId]] = Field(default=None, max_length=9)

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
    role_code: Optional[Literal["rh", "production", "support", "collaborateur", "hro_sanction", "qvct", "hrbp"]] = None
    is_active: Optional[bool] = None
    allowed_modules: Optional[list[ModuleId]] = Field(default=None, max_length=9)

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
    allowed_modules: Optional[list[ModuleId]]
    effective_modules: list[ModuleId]
    is_active: bool
    deleted_at: Optional[datetime] = None
    last_login_at: Optional[datetime]
    created_at: datetime
    directory_managed: bool = False
    directory_level: Optional[str] = None
    directory_role_status: Optional[str] = None
    must_change_password: bool = False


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



class DirectoryProvision(BaseModel):
    matricule: str = Field(min_length=1,max_length=50)

class DirectoryBulkProvision(BaseModel):
    matricules: list[str] = Field(min_length=1, max_length=20)

    @field_validator("matricules")
    @classmethod
    def validate_matricules(cls, values: list[str]) -> list[str]:
        if any(not value.strip() or len(value)>50 for value in values):
            raise ValueError("Matricules invalides.")
        return values


class ChangePassword(BaseModel):
    password: str = Field(min_length=12,max_length=256)
