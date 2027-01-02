from conge_maternite.router import router as conge_maternite_router
from arret_maladie.router import router as arret_maladie_router
import asyncio
import logging
import os
from datetime import datetime, timezone
from ipaddress import ip_address

from fastapi import FastAPI, Depends
from fastapi import Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from auth import hash_password, require_module, require_absence_module
from hospitalisation.router import router as hospitalisation_router
from modules.absences.router import router as absences_router
import models
from cantine import models as cantine_models
from cantine.router import router as cantine_router
from consultation.router import router as consultation_router
from consultation.employee_snapshot import ensure_snapshot_columns
from database import SessionLocal, engine
from schema_migration import ensure_consulteo_schema
from models import AppRole, AppUser, AuditLog
from system.router import router as system_router
from services_rh.router import router as services_rh_router, init_services_rh
from transport.router import router as transport_router, init_transport

logger = logging.getLogger(__name__)


def _client_ip(request: Request):
    if not request.client:
        return None
    try:
        return str(ip_address(request.client.host))
    except ValueError:
        return None


def _audit_summary(method: str, path_parts: list[str], actual_path: str) -> str:
    root = path_parts[0] if path_parts else "unknown"
    if root == "rdv":
        appointment_id = path_parts[1] if len(path_parts) > 1 and path_parts[1].isdigit() else None
        operation = path_parts[2] if len(path_parts) > 2 else None
        descriptions = {
            "validation-rh": "Traitement RH de la demande de rendez-vous",
            "o-n": "Réponse du manager sur le rendez-vous",
            "aller-ostie": "Passage du collaborateur au RH confirmé",
            "retour": "Retour du rendez-vous enregistré",
            "resultat": "Résultat du rendez-vous mis à jour",
        }
        if method == "POST":
            detail = "Nouveau rendez-vous créé"
        elif method == "DELETE":
            detail = "Rendez-vous annulé"
        elif operation:
            detail = descriptions.get(operation, "Modification du rendez-vous")
        else:
            detail = "Modification du rendez-vous"
        if appointment_id:
            detail += f" #{appointment_id}"
    elif root == "blocked-slots":
        detail = "Créneau de consultation bloqué" if method == "POST" else "Créneau de consultation réouvert"
        if len(path_parts) > 1 and path_parts[1].isdigit():
            detail += f" #{path_parts[1]}"
    elif root == "presence":
        detail = "Suivi de présence RH mis à jour"
    elif root in {"hospitalisation", "arret-maladie", "conge-maternite"}:
        label = {"hospitalisation": "hospitalisation", "arret-maladie": "arrêt maladie", "conge-maternite": "congé de maternité"}[root]
        operation = {"POST": "Création", "DELETE": "Suppression"}.get(method, "Modification")
        detail = f"{operation} du dossier : {label}"
    elif root == "cantine":
        if path_parts[1:3] == ["rh", "rajouts"] and path_parts[-1:] == ["copier-valider"]:
            detail = "Rajouts Cantine copiés et validés"
            if len(path_parts) > 3:
                detail += f" pour {path_parts[3]}"
        elif path_parts[1:3] == ["rh", "actions-mail"] and path_parts[-1:] == ["copier"]:
            detail = "Messages Cantine copiés pour envoi"
        elif path_parts[1:3] == ["rh", "actions-mail"] and path_parts[-1:] == ["terminer"]:
            detail = "Messages Cantine marqués comme envoyés"
        elif path_parts[1:2] == ["disponibles"] and path_parts[-1:] == ["attribuer"]:
            detail = "Repas Cantine attribué"
        elif path_parts[1:2] == ["collaborateurs"]:
            detail = "Collaborateur ajouté au planning Cantine"
        elif path_parts[1:2] == ["rh"] and path_parts[-1:] == ["lien-choix"]:
            detail = "Lien de choix Cantine mis à jour"
        elif path_parts[-1:] == ["annuler"]:
            detail = "Repas Cantine libéré pour réattribution"
        elif path_parts[1:2] == ["rajouts"] or method == "POST":
            detail = "Demande de rajout Cantine enregistrée"
        else:
            detail = f"Action Cantine : {method.capitalize()} {actual_path}"
    else:
        detail = f"{method.capitalize()} {actual_path}"
    return detail[:255]


with engine.begin() as connection:
    ensure_consulteo_schema(connection)
    # All ORM models share the same schema-qualified metadata.
    models.Base.metadata.create_all(bind=connection)
    ensure_snapshot_columns(connection)
    connection.execute(text("ALTER TABLE consulteo.app_users ADD COLUMN IF NOT EXISTS directory_managed BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE"))
    connection.execute(text("ALTER TABLE consulteo.app_users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ"))
    init_transport(connection)
    connection.execute(text("ALTER TABLE consulteo.app_users ADD COLUMN IF NOT EXISTS allowed_modules JSONB"))
    connection.execute(text("ALTER TABLE consulteo.rh_absences ALTER COLUMN date_fin_prevue DROP NOT NULL"))
    connection.execute(text(
        "ALTER TABLE consulteo.rh_information ADD COLUMN IF NOT EXISTS urgent BOOLEAN NOT NULL DEFAULT FALSE"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine ADD COLUMN IF NOT EXISTS attribution_source_matricule VARCHAR(50)"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine ADD COLUMN IF NOT EXISTS commentaire TEXT"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine ADD COLUMN IF NOT EXISTS requested_by_username VARCHAR(80)"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine ADD COLUMN IF NOT EXISTS copied_at TIMESTAMP"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine_addition_snapshots ADD COLUMN IF NOT EXISTS commentaire TEXT"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine_addition_snapshots ADD COLUMN IF NOT EXISTS requested_by_username VARCHAR(80)"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine_addition_snapshots ADD COLUMN IF NOT EXISTS copied_at TIMESTAMP"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine_mail_actions ADD COLUMN IF NOT EXISTS commentaire TEXT"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine_mail_actions ADD COLUMN IF NOT EXISTS copied_at TIMESTAMP"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.cantine_mail_actions ADD COLUMN IF NOT EXISTS source_matricule VARCHAR(50)"
    ))
    connection.execute(text(
        "UPDATE consulteo.cantine_mail_actions AS mail_action "
        "SET source_matricule = cantine.attribution_source_matricule "
        "FROM consulteo.cantine "
        "WHERE mail_action.action_type = 'attribution' "
        "AND mail_action.source_matricule IS NULL "
        "AND cantine.matricule = mail_action.matricule "
        "AND cantine.date = mail_action.date "
        "AND cantine.attribution_source_matricule IS NOT NULL"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.ostie_presence ADD COLUMN IF NOT EXISTS manual_comment TEXT"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS urgent BOOLEAN NOT NULL DEFAULT FALSE"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS retour BOOLEAN NOT NULL DEFAULT FALSE"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS aller_ostie BOOLEAN NOT NULL DEFAULT FALSE"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS date_retour TIMESTAMP"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS retour_ostie TIME"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS lieu_consultation VARCHAR(255)"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS resultat TEXT"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS nombre_jour_absence NUMERIC"
    ))
    connection.execute(text("ALTER TABLE consulteo.rdvostie ALTER COLUMN nombre_jour_absence TYPE NUMERIC USING nombre_jour_absence::numeric"))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS type_consultation TEXT"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS planning_jour_j_debut VARCHAR(5) NOT NULL DEFAULT '08:00'"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS planning_jour_j_fin VARCHAR(5) NOT NULL DEFAULT '14:00'"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS planning_jour_j1_debut VARCHAR(5) NOT NULL DEFAULT '13:00'"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ADD COLUMN IF NOT EXISTS planning_jour_j1_fin VARCHAR(5) NOT NULL DEFAULT '18:00'"
    ))
    connection.execute(text(
        "UPDATE consulteo.rdvostie SET lieu_consultation = 'antenne' WHERE lieu_consultation IS NULL"
    ))
    connection.execute(text(
        "UPDATE consulteo.rdvostie SET retour = (date_retour IS NOT NULL) WHERE retour IS NULL"
    ))
    connection.execute(text(
        "UPDATE consulteo.rdvostie SET aller_ostie = FALSE WHERE aller_ostie IS NULL"
    ))
    connection.execute(text(
        "UPDATE consulteo.rdvostie SET aller_ostie = TRUE WHERE retour = TRUE AND aller_ostie = FALSE"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ALTER COLUMN retour SET DEFAULT FALSE"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ALTER COLUMN retour SET NOT NULL"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ALTER COLUMN aller_ostie SET DEFAULT FALSE"
    ))
    connection.execute(text(
        "ALTER TABLE consulteo.rdvostie ALTER COLUMN aller_ostie SET NOT NULL"
    ))

app = FastAPI(
    title="API RDV Ostie",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.on_event("startup")
def bootstrap_initial_rh_user():
    with SessionLocal.begin() as db:
        role = (
            db.query(AppRole)
            .filter(AppRole.code == "rh")
            .with_for_update()
            .first()
        )
        if role is None:
            raise RuntimeError(
                "Le rôle 'rh' est absent de app_roles ; impossible de créer le compte RH initial."
            )

        existing_admin = (
            db.query(AppUser)
            .filter(AppUser.role_id == role.role_id)
            .first()
        )
        if existing_admin is not None and existing_admin.password_changed_at is not None:
            return

        username = (os.getenv("RH_USERNAME") or "").strip()
        password = os.getenv("RH_PASSWORD") or ""
        if not username or not password:
            raise RuntimeError(
                "Pour créer le premier compte RH, renseignez RH_USERNAME et RH_PASSWORD dans backend/.env."
            )
        if len(username) > 80 or len(password) > 256:
            raise RuntimeError(
                "RH_USERNAME et RH_PASSWORD dépassent la longueur maximale autorisée."
            )
        if len(password) < 12:
            raise RuntimeError(
                "RH_PASSWORD doit contenir au moins 12 caractères pour créer le compte RH initial."
            )
        if existing_admin is not None and existing_admin.username != username:
            raise RuntimeError(
                "RH_USERNAME ne correspond pas au compte RH initial déjà présent dans app_users."
            )
        if existing_admin is None and db.query(AppUser.user_id).filter(AppUser.username == username).first():
            raise RuntimeError(
                "RH_USERNAME est déjà utilisé par un compte non-RH ; choisissez un nom différent dans backend/.env."
            )

        now = datetime.now(timezone.utc)
        if existing_admin is None:
            db.add(AppUser(
                username=username,
                password_hash=hash_password(password),
                role_id=role.role_id,
                is_active=True,
                failed_login_attempts=0,
                password_changed_at=now,
                updated_at=now,
            ))
        else:
            existing_admin.password_hash = hash_password(password)
            existing_admin.password_changed_at = now
            existing_admin.updated_at = now
            existing_admin.failed_login_attempts = 0
            existing_admin.locked_until = None

    logger.info("Compte RH initial créé ou initialisé dans app_users.")


app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def audit_successful_mutations(request: Request, call_next):
    response = await call_next(request)
    if request.method not in {"POST", "PUT", "PATCH", "DELETE"} or response.status_code >= 400:
        return response
    if request.url.path == "/auth/login" or request.url.path.startswith("/admin/users"):
        return response

    actor = getattr(request.state, "user", None)
    if actor is None:
        return response

    path_parts = [part for part in request.url.path.strip("/").split("/") if part]
    root = path_parts[0] if path_parts else "unknown"
    module = (
        root if root in {"cantine", "transport"}
        else "consultation" if root in {"rdv", "availability", "blocked-slots", "presence"}
        else root if root in {"hospitalisation", "arret-maladie", "conge-maternite", "services-rh"}
        else "system"
    )
    entity_types = {
        "rdv": "appointment",
        "blocked-slots": "blocked_slot",
        "presence": "presence",
        "cantine": "cantine_record",
        "transport": "transport_record",
        "information-rh": "rh_information",
        "rh": "rh_settings",
    }
    entity_id = getattr(request.state, "audit_entity_id", None) or next(
        (part for part in path_parts[1:] if part.isdigit()),
        None,
    )
    action = {
        "POST": "create",
        "PUT": "update",
        "PATCH": "update",
        "DELETE": "delete",
    }[request.method]
    db = SessionLocal()
    try:
        db.add(AuditLog(
            actor_user_id=int(actor["user_id"]),
            actor_username=actor["username"],
            action=action,
            module=module,
            entity_type=entity_types.get(root, root.replace("-", "_")[:80]),
            entity_id=entity_id,
            summary=(
                getattr(request.state, "audit_summary", None)
                or _audit_summary(request.method, path_parts, request.url.path)
            ),
            after_data={"http_status": response.status_code},
            source_ip=_client_ip(request),
            user_agent=request.headers.get("user-agent", "")[:500] or None,
        ))
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.exception("Impossible d'enregistrer l'action %s %s dans audit_logs", request.method, request.url.path)
    finally:
        db.close()
    return response


app.include_router(hospitalisation_router, dependencies=[Depends(require_module("hospitalisation"))])
app.include_router(arret_maladie_router, dependencies=[Depends(require_module("arret-maladie"))])
app.include_router(conge_maternite_router, dependencies=[Depends(require_module("conge-maternite"))])
app.include_router(absences_router, dependencies=[Depends(require_absence_module)])
app.include_router(system_router)
app.include_router(consultation_router, dependencies=[Depends(require_module("consultation"))])
app.include_router(cantine_router)
app.include_router(transport_router)
app.include_router(services_rh_router, dependencies=[Depends(require_module("services-rh"))])


def auto_validate_due_appointments():
    from time_utils import local_now
    from consultation.models import RdvOstie
    from sqlalchemy import func
    with SessionLocal.begin() as db:
        db.execute(text("LOCK TABLE consulteo.rdvostie IN SHARE ROW EXCLUSIVE MODE"))
        now = local_now()
        rows = db.query(RdvOstie).filter(RdvOstie.validation_rh.is_(False), func.coalesce(RdvOstie.validation_date, RdvOstie.rdv_manager) <= now, func.coalesce(RdvOstie.validation_date, RdvOstie.rdv_manager) >= now.replace(hour=0, minute=0, second=0, microsecond=0)).all()
        for rdv in rows:
            rdv.validation_rh = True
            rdv.validation_date = rdv.validation_date or rdv.rdv_manager
            rdv.o_n = True
            rdv.updated_at = now
            db.add(AuditLog(actor_username="SYSTEM", action="auto_validate", module="consultation", entity_type="appointment", entity_id=str(rdv.id), summary="Validation automatique à l’heure du rendez-vous"))

async def appointment_validation_loop():
    while True:
        try:
            await asyncio.to_thread(auto_validate_due_appointments)
        except Exception:
            logger.exception("Échec de validation automatique des rendez-vous")
        await asyncio.sleep(5)

@app.on_event("startup")
async def start_appointment_validation():
    app.state.appointment_validation_task = asyncio.create_task(appointment_validation_loop())

@app.on_event("shutdown")
async def stop_appointment_validation():
    task = app.state.appointment_validation_task
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


from sanction_rh.router import router as sanction_router, init_sanctions
app.include_router(sanction_router, dependencies=[Depends(require_module("sanction-rh"))])
@app.on_event("startup")
def startup_sanctions():
    init_sanctions()


@app.on_event("startup")
def startup_services_rh():
    init_services_rh()
