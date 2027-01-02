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
    role_id = Column(SmallInteger, ForeignKey("consulteo.app_roles.role_id"), nullable=False)
    allowed_modules = Column(JSONB(none_as_null=True), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)
    directory_managed = Column(Boolean, nullable=False, default=False, server_default=false())
    must_change_password = Column(Boolean, nullable=False, default=False, server_default=false())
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
    actor_user_id = Column(BigInteger, ForeignKey("consulteo.app_users.user_id", ondelete="SET NULL"), nullable=True)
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


class RhInformation(Base):
    __tablename__ = "rh_information"

    id = Column(Integer, primary_key=True)
    text = Column(Text, nullable=True)
    link = Column(Text, nullable=True)
    urgent = Column(Boolean, nullable=False, default=False, server_default=false())
