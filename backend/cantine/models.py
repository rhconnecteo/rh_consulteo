from sqlalchemy import Boolean, Column, Date, DateTime, Integer, String, Text, false

from database import Base


class Cantine(Base):
    __tablename__ = "cantine"

    matricule = Column(String(50), primary_key=True, index=True)
    date = Column(Date, primary_key=True, index=True)
    nom_prenom = Column(Text, nullable=True)
    planning = Column(Text, nullable=True)
    choix = Column(Text, nullable=True)
    attribution = Column(Text, nullable=True)
    attribution_source_matricule = Column(String(50), nullable=True)
    commentaire = Column(Text, nullable=True)
    requested_by_username = Column(String(80), nullable=True)
    copied_at = Column(DateTime, nullable=True)
    rajout = Column(Boolean, default=False, server_default=false())
    validation = Column(Boolean, default=False, server_default=false())


class CantineSettings(Base):
    __tablename__ = "cantine_settings"

    id = Column(Integer, primary_key=True)
    choice_link = Column(Text, nullable=True)


class CantineMealPool(Base):
    __tablename__ = "cantine_meals_available"

    id = Column(Integer, primary_key=True, index=True)
    source_matricule = Column(String(50), nullable=False, index=True)
    date = Column(Date, nullable=False, index=True)
    repas = Column(Text, nullable=False)


class CantineAdditionSnapshot(Base):
    __tablename__ = "cantine_addition_snapshots"

    matricule = Column(String(50), primary_key=True, index=True)
    date = Column(Date, primary_key=True, index=True)
    existed = Column(Boolean, nullable=False)
    nom_prenom = Column(Text, nullable=True)
    planning = Column(Text, nullable=True)
    choix = Column(Text, nullable=True)
    attribution = Column(Text, nullable=True)
    rajout = Column(Boolean, nullable=True)
    validation = Column(Boolean, nullable=True)
    commentaire = Column(Text, nullable=True)
    requested_by_username = Column(String(80), nullable=True)
    copied_at = Column(DateTime, nullable=True)


class CantineMailAction(Base):
    __tablename__ = "cantine_mail_actions"

    id = Column(Integer, primary_key=True, index=True)
    action_type = Column(String(20), nullable=False, index=True)
    matricule = Column(String(50), nullable=False, index=True)
    nom_prenom = Column(Text, nullable=True)
    date = Column(Date, nullable=False, index=True)
    planning = Column(Text, nullable=True)
    repas = Column(Text, nullable=True)
    commentaire = Column(Text, nullable=True)
    source_matricule = Column(String(50), nullable=True)
    created_at = Column(DateTime, nullable=False)
    copied_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True, index=True)
