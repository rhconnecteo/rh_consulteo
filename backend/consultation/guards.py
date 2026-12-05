from datetime import datetime
from typing import Optional

from fastapi import HTTPException

import schemas
from time_utils import local_now


def is_simple_consultation(reason: Optional[str]) -> bool:
    appointment_reason = (reason or "").split(" : Planning J :", 1)[0].strip()
    return appointment_reason.casefold() == "consultation simple"


def ensure_simple_consultation_not_early(rdv) -> None:
    appointment_date = schemas.normalize_local_datetime(
        rdv.validation_date or rdv.rdv_manager
    )
    if (
        is_simple_consultation(rdv.raison)
        and appointment_date.date() > local_now().date()
    ):
        raise HTTPException(
            409,
            "Un rendez-vous « Consultation Simple » ne peut être validé qu'à la date du rendez-vous.",
        )


def ensure_rdv_manageable(rdv, user: dict) -> datetime:
    appointment_date = schemas.normalize_local_datetime(
        rdv.validation_date or rdv.rdv_manager
    )
    today = local_now().date()
    if appointment_date.date() < today:
        raise HTTPException(409, "Un rendez-vous d'une date passée ne peut plus être modifié.")
    minute_of_day = appointment_date.hour * 60 + appointment_date.minute
    outside_business_hours = minute_of_day < 8 * 60 or minute_of_day >= 17 * 60
    production_allowed = appointment_date.weekday() >= 5 or outside_business_hours
    if user["role"] in {"production", "support"} and not production_allowed:
        raise HTTPException(
            403,
            "En semaine, Production et Support peuvent gérer les rendez-vous hors horaires (avant 08 h 00 ou à partir de 17 h 00). Entre 08 h 00 et 16 h 45, la gestion est réservée au RH.",
        )
    return appointment_date


def ensure_rdv_return_manageable(rdv) -> datetime:
    appointment_date = schemas.normalize_local_datetime(
        rdv.validation_date or rdv.rdv_manager
    )
    if appointment_date.date() < local_now().date():
        raise HTTPException(409, "Le retour d'un rendez-vous d'une date passée ne peut plus être modifié.")
    return appointment_date


