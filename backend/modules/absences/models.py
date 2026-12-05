from sqlalchemy import Column, Integer, String, Date, Text
from database import Base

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

