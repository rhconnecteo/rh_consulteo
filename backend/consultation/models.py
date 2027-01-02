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


class RdvOstie(Base):
    __tablename__ = "rdvostie"

    id              = Column(Integer, primary_key=True, index=True)
    matricule       = Column(String(50), nullable=False, index=True)
    nom_prenoms     = Column(Text, nullable=True)
    fonction        = Column(Text, nullable=True)
    statut          = Column(Text, nullable=True)
    rattachement   = Column(Text, nullable=True)
    profil_source   = Column(Text, nullable=True)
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
