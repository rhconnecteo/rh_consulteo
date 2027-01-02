"""Role capabilities and per-account module assignments.

None means the existing role defaults; an explicit empty list means no business
module. A custom assignment can restrict a role, never elevate its permissions.
"""
from typing import Literal

from fastapi import HTTPException

ModuleId = Literal[
    "consultation", "cantine", "hospitalisation", "arret-maladie",
    "conge-maternite", "sanction-rh", "services-rh", "administration", "transport", "mon-espace", "mon-equipe",
]

MODULE_CATALOG = [
    {"id": "consultation", "label": "Consultation"},
    {"id": "cantine", "label": "Cantine"},
    {"id": "transport", "label": "Transport"},
    {"id": "hospitalisation", "label": "Hospitalisation"},
    {"id": "arret-maladie", "label": "Arrêt maladie"},
    {"id": "conge-maternite", "label": "Congé de maternité"},
    {"id": "sanction-rh", "label": "Sanction RH"},
    {"id": "services-rh", "label": "Services RH"},
    {"id": "administration", "label": "Administration"},
]

ROLE_MODULES = {
    "rh": tuple(item["id"] for item in MODULE_CATALOG),
    "production": ("consultation", "cantine", "sanction-rh", "services-rh", "transport"),
    "support": ("consultation", "cantine", "sanction-rh", "services-rh", "transport"),
    "collaborateur": ("consultation", "cantine", "services-rh", "transport"),
    "hro_sanction": ("sanction-rh", "services-rh"),
    "qvct": ("services-rh",),
    "hrbp": ("services-rh",),
}


def effective_modules(role: str, assignment: list[str] | None) -> list[str]:
    allowed = ROLE_MODULES.get(role, ())
    if assignment is None:
        return list(allowed)
    if not isinstance(assignment, list):
        return []
    return [module for module in allowed if module in assignment]


def validate_assignment(role: str, assignment: list[str] | None) -> list[str] | None:
    if assignment is None:
        return None
    allowed = ROLE_MODULES.get(role, ())
    if any(module not in allowed for module in assignment):
        raise HTTPException(422, "Certains modules sélectionnés ne sont pas autorisés pour ce rôle.")
    return effective_modules(role, assignment)


def assignment_after_update(role: str, previous: list[str] | None, updates: dict):
    if "allowed_modules" in updates:
        return validate_assignment(role, updates["allowed_modules"])
    # A role change without a new selection must not grant new modules to a
    # previously customized account. Defaults still follow the role.
    return None if previous is None else effective_modules(role, previous)


def ensure_admin_keeps_access(actor_id: int, target_id: int, role: str, assignment: list[str] | None):
    if actor_id == target_id and "administration" not in effective_modules(role, assignment):
        raise HTTPException(409, "Vous ne pouvez pas retirer votre propre accès à l’Administration.")

# Modules with row-level checks for newly provisioned individual accounts.
def directory_modules(role, assignment):
    safe={"consultation","sanction-rh","services-rh"}
    granted=[m for m in effective_modules(role,assignment) if m in safe]
    return ["mon-espace",*(["mon-equipe"] if role in ("production","support") else []),*granted]
