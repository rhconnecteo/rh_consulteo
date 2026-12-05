"""Compatibility entry point for the absence module."""
from modules.absences.router import router
from modules.absences.models import Hospitalisation, Absence
from modules.absences.schemas import HospitalisationIn, HospitalisationOut, AbsenceIn, AbsenceOut
