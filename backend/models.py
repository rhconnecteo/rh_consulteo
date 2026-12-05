import uuid

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    false,
    text,
)
from sqlalchemy.dialects.postgresql import INET, JSONB, UUID
from database import Base
from time_utils import local_now


class AppRole(Base):
    __tablename__ = "app_roles"

    role_id = Column(SmallInteger, primary_key=True)
    code = Column(String(30), nullable=False, unique=True)
    label = Column(String(80), nullable=False)
    description = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("CURRENT_TIMESTAMP"))


class AppUser(Base):
    __tablename__ = "app_users"

    user_id = Column(BigInteger, primary_key=True)
    username = Column(String(80), nullable=False, unique=True)
    password_hash = Column(String(255), nullable=False)
    employee_number = Column(String(50), nullable=True, unique=True)
    first_name = Column(String(100), nullable=True)
    last_name = Column(String(100), nullable=True)
    email = Column(String(255), nullable=True)
    role_id = Column(SmallInteger, ForeignKey("app_roles.role_id"), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    failed_login_attempts = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime(timezone=True), nullable=True)
    last_login_at = Column(DateTime(timezone=True), nullable=True)
    password_changed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    updated_at = Column(DateTime(timezone=True), nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    audit_id = Column(BigInteger, primary_key=True)
    occurred_at = Column(DateTime(timezone=True), nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    actor_user_id = Column(BigInteger, ForeignKey("app_users.user_id", ondelete="SET NULL"), nullable=True)
    actor_username = Column(String(80), nullable=True)
    action = Column(String(60), nullable=False)
    module = Column(String(40), nullable=False)
    entity_type = Column(String(80), nullable=True)
    entity_id = Column(String(100), nullable=True)
    summary = Column(String(255), nullable=False)
    before_data = Column(JSONB, nullable=True)
    after_data = Column(JSONB, nullable=True)
    request_id = Column(UUID(as_uuid=True), nullable=True, default=uuid.uuid4)
    source_ip = Column(INET, nullable=True)
    user_agent = Column(String(500), nullable=True)

class RdvOstie(Base):
    __tablename__ = "rdvostie"

    id              = Column(Integer, primary_key=True, index=True)
    matricule       = Column(String(50), nullable=False, index=True)
    rdv_manager     = Column(DateTime, nullable=False)
    lieu_consultation = Column(String(255), nullable=True)
    resultat        = Column(Text, nullable=True)
    nombre_jour_absence = Column(Numeric(asdecimal=False), nullable=True)
    type_consultation = Column(Text, nullable=True)
    planning_jour_j_debut = Column(String(5), nullable=False, default="08:00")
    planning_jour_j_fin = Column(String(5), nullable=False, default="14:00")
    planning_jour_j1_debut = Column(String(5), nullable=False, default="13:00")
    planning_jour_j1_fin = Column(String(5), nullable=False, default="18:00")
    urgent          = Column(Boolean, default=False, nullable=False)
    validation_rh   = Column(Boolean, default=False, nullable=False)
    raison          = Column(Text)
    validation_date = Column(DateTime, nullable=True)
    o_n             = Column(Boolean, default=False, nullable=False)
    aller_ostie     = Column(Boolean, default=False, nullable=False)
    retour          = Column(Boolean, default=False, nullable=False)
    date_retour     = Column(DateTime, nullable=True)
    retour_ostie    = Column(Time, nullable=True)
    created_at      = Column(DateTime, nullable=False, default=local_now)
    updated_at      = Column(DateTime, nullable=True, default=None)


class OstiePresence(Base):
    __tablename__ = "ostie_presence"

    id = Column(Integer, primary_key=True)
    manual_count = Column(Integer, nullable=True)
    manual_comment = Column(Text, nullable=True)


class BlockedSlot(Base):
    __tablename__ = "blocked_slots"
    __table_args__ = (UniqueConstraint("slot_start", name="uq_blocked_slots_slot_start"),)

    id = Column(Integer, primary_key=True)
    slot_start = Column(DateTime, nullable=False, index=True)


class RhInformation(Base):
    __tablename__ = "rh_information"

    id = Column(Integer, primary_key=True)
    text = Column(Text, nullable=True)
    link = Column(Text, nullable=True)
    urgent = Column(Boolean, nullable=False, default=False, server_default=false())