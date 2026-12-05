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
