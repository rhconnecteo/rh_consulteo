from datetime import datetime, timezone
import secrets
from ipaddress import ip_address
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.openapi.docs import get_swagger_ui_html
from starlette.concurrency import run_in_threadpool
from system.base_import import MAX_FILE_BYTES, parse_workbook, summarize, apply_replacement
from sqlalchemy import text, func
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from system import schemas
from system.notifications import sidebar_counts
from auth import authenticate, current_user, docs_user, hash_password, verify_password, require_role, require_module
from system.directory import lookup as directory_lookup, role_from_level, team_members, normalize, directory_level_map
from system.module_access import directory_modules
from database import get_db
from system.models import AppRole, AppUser, AuditLog, RhInformation
from system.module_access import (
    MODULE_CATALOG, ROLE_MODULES, assignment_after_update, effective_modules,
    ensure_admin_keeps_access, validate_assignment,
)
from consultation.models import RdvOstie

router = APIRouter(tags=["Système"])


def _client_ip(request: Request):
    if not request.client:
        return None
    try:
        return str(ip_address(request.client.host))
    except ValueError:
        return None


@router.get("/")
def root():
    return {"message": "API RDV Ostie opérationnelle 🚀"}


@router.get("/docs", include_in_schema=False)
def swagger_docs(_: dict = Depends(docs_user)):
    return get_swagger_ui_html(
        openapi_url="/openapi.json",
        title="API RDV Ostie - Swagger UI",
    )


@router.get("/openapi.json", include_in_schema=False)
def openapi_schema(request: Request, _: dict = Depends(docs_user)):
    return request.app.openapi()


@router.post("/auth/login", response_model=schemas.LoginResponse)
def login(payload: schemas.LoginRequest, request: Request, db: Session = Depends(get_db)):
    result = authenticate(db, payload.username, payload.password, payload.fonction)
    source_ip = _client_ip(request)
    user_agent = request.headers.get("user-agent", "")[:500] or None
    if result is None:
        db.add(AuditLog(
            actor_username=payload.username[:80],
            action="login_failed",
            module="auth",
            summary="Échec de connexion",
            source_ip=source_ip,
            user_agent=user_agent,
        ))
        db.commit()
        raise HTTPException(401, "Nom d'utilisateur ou mot de passe incorrect.")
    db.add(AuditLog(
        actor_user_id=int(result["user_id"]),
        actor_username=result["username"],
        action="login",
        module="auth",
        summary="Connexion réussie",
        source_ip=source_ip,
        user_agent=user_agent,
    ))
    db.commit()
    return result


def _user_out(user: AppUser, role: AppRole, directory_levels=None) -> dict:
    managed=bool(getattr(user,"directory_managed",False))
    level=None
    status=None
    code=role.code
    if managed and directory_levels is not None:
        level=directory_levels.get(normalize(user.employee_number))
        try:
            code=role_from_level(level)
            status="synchronized" if code==role.code else "different"
        except HTTPException:
            status="invalid"
    return {
        "user_id": user.user_id,
        "username": user.username,
        "employee_number": user.employee_number,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "role_code": code,
        "directory_level": level,
        "directory_role_status": status,
        "allowed_modules": user.allowed_modules,
        "effective_modules": directory_modules(code,user.allowed_modules) if managed and status!="invalid" else [] if managed else effective_modules(code, user.allowed_modules),
        "is_active": user.is_active,
        "directory_managed": bool(getattr(user,"directory_managed",False)),
        "must_change_password": bool(getattr(user,"must_change_password",False)),
        "deleted_at": getattr(user, "deleted_at", None),
        "last_login_at": user.last_login_at,
        "created_at": user.created_at,
    }


def _user_audit_data(user: AppUser, role_code: str) -> dict:
    return {
        "user_id": user.user_id,
        "username": user.username,
        "employee_number": user.employee_number,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "role_code": role_code,
        "allowed_modules": user.allowed_modules,
        "effective_modules": effective_modules(role_code, user.allowed_modules),
        "is_active": user.is_active,
    }


@router.post("/auth/register", status_code=201)
def register(payload: schemas.RegistrationRequest, request: Request, db: Session = Depends(get_db)):
    role = db.query(AppRole).filter(AppRole.code == "collaborateur").first()
    if role is None:
        raise HTTPException(503, "Inscription temporairement indisponible.")
    user = AppUser(username=payload.username, password_hash=hash_password(payload.password),
                   employee_number=payload.employee_number.upper(), first_name=payload.first_name,
                   last_name=payload.last_name, role_id=role.role_id, is_active=False)
    db.add(user)
    try:
        db.flush()
        db.add(AuditLog(actor_user_id=user.user_id, actor_username=user.username,
                        action="create", module="users", entity_type="app_user",
                        entity_id=str(user.user_id), summary="Demande de création de compte à valider par RH",
                        source_ip=_client_ip(request)))
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Impossible de créer ce compte. Contactez le RH.") from error
    return {"message": "Demande enregistrée. Votre compte doit être activé par le RH."}


@router.get("/auth/me", response_model=schemas.SessionOut)
def session_info(response: Response, user: dict = Depends(current_user)):
    response.headers["Cache-Control"] = "no-store"
    return user


@router.get("/auth/notification-counts", response_model=dict[str, int])
def notification_counts(response: Response, user: dict = Depends(current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return sidebar_counts(db, user)


@router.get("/auth/functions")
def directory_functions(response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    try:
        return list(db.execute(text("SELECT DISTINCT btrim(fonction) AS f FROM public.base WHERE nullif(btrim(fonction),'') IS NOT NULL ORDER BY f")).scalars())
    except SQLAlchemyError as error:
        raise HTTPException(503,"Liste des fonctions indisponible.") from error


@router.post("/auth/change-password")
def change_initial_password(payload: schemas.ChangePassword, user: dict = Depends(current_user),db: Session=Depends(get_db)):
    account=db.query(AppUser).filter(AppUser.user_id==int(user["user_id"])).with_for_update().first()
    if not account or not account.must_change_password:
        raise HTTPException(409,"Aucun changement obligatoire en attente.")
    identity=directory_lookup(db,account.employee_number)
    predictable=normalize(identity["matricule"]+"_"+str(identity.get("nom_prenoms") or "").split()[-1]) if str(identity.get("nom_prenoms") or "").split() else normalize(identity["matricule"])
    if normalize(payload.password) in (normalize(identity["matricule"]),predictable) or verify_password(payload.password,account.password_hash):
        raise HTTPException(422,"Choisissez un mot de passe personnel différent du matricule, du nom et du mot de passe provisoire.")
    account.password_hash=hash_password(payload.password)
    account.password_changed_at=datetime.now(timezone.utc)
    account.must_change_password=False
    account.failed_login_attempts=0
    account.locked_until=None
    db.commit()
    return {"ok":True}


@router.post("/admin/directory-accounts",status_code=201)
def provision_directory(payload: schemas.DirectoryProvision,response: Response,request: Request,
                        actor: dict=Depends(require_role("rh",module="administration")),db: Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    identity=directory_lookup(db,payload.matricule)
    m=identity["matricule"]
    if not identity.get("fonction"):raise HTTPException(409,"Fonction non renseignée.")
    code=role_from_level(identity["niveau"])
    role=db.query(AppRole).filter(AppRole.code==code).first()
    if role is None:raise HTTPException(409,"Rôle indisponible.")
    if db.query(AppUser).filter((func.upper(func.trim(AppUser.employee_number))==m)|(func.upper(func.trim(AppUser.username))==m)).first():
        raise HTTPException(409,"Un compte existe déjà pour ce matricule. S’il est supprimé, restaurez-le dans Comptes supprimés.")
    temporary=secrets.token_urlsafe(18)
    account=AppUser(username=m,employee_number=m,first_name=str(identity.get("nom_prenoms") or "")[:100] or None,password_hash=hash_password(temporary),
                    role_id=role.role_id,is_active=True,directory_managed=True,must_change_password=True)
    db.add(account)
    try:
        db.flush()
        db.add(AuditLog(actor_user_id=int(actor["user_id"]),actor_username=actor["username"],action="create",module="users",entity_type="app_user",entity_id=str(account.user_id),summary="Compte individuel créé",source_ip=_client_ip(request)))
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409,"Ce matricule possède déjà un compte.") from error
    return {"matricule":m,"nom_prenoms":identity.get("nom_prenoms"),"fonction":identity.get("fonction"),"niveau":identity.get("niveau"),"role":code,"temporary_password":temporary}


def _directory_bulk_candidates(db):
    """Never replace an existing account, including archived or inactive accounts."""
    rows=db.execute(text("""
        SELECT matricule, nom_prenoms, fonction, niveau FROM public.base
        ORDER BY matricule
    """)).mappings().all()
    by_matricule={}
    invalid_empty=0
    for row in rows:
        matricule=normalize(row["matricule"])
        if not matricule:
            invalid_empty+=1
            continue
        by_matricule.setdefault(matricule,[]).append(row)

    existing={}
    for account in db.query(AppUser.username,AppUser.employee_number,AppUser.deleted_at).all():
        for value in (account.username,account.employee_number):
            if normalize(value):
                key=normalize(value)
                # If two legacy accounts collide, treat the identity as occupied regardless.
                existing[key]=bool(account.deleted_at) and existing.get(key,True)
    roles={r.code:r.role_id for r in db.query(AppRole).all()}
    candidates={}
    invalid=invalid_empty
    occupied=archived=0
    for matricule, matches in by_matricule.items():
        if matricule in existing:
            if existing[matricule]: archived+=1
            else: occupied+=1
            continue
        if (len(matches)!=1 or len(matricule)>50 or
                matricule!=str(matches[0]["matricule"]).strip().upper() or
                not str(matches[0]["fonction"] or "").strip()):
            invalid+=len(matches)
            continue
        identity=dict(matches[0])
        try:
            role=role_from_level(identity["niveau"])
        except HTTPException:
            invalid+=1
            continue
        if role not in roles:
            invalid+=1
            continue
        candidates[matricule]={**identity,"matricule":matricule,"role":role,"role_id":roles[role]}
    return candidates,{"total":len(rows),"existants":occupied,"archives":archived,"invalides":invalid}


@router.get("/admin/directory-accounts/bulk-preview")
def preview_directory_bulk(response: Response,
                           actor: dict=Depends(require_role("rh",module="administration")),
                           db: Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    try:
        candidates,counts=_directory_bulk_candidates(db)
    except SQLAlchemyError as error:
        db.rollback()
        raise HTTPException(503,"Référentiel inaccessible. Vérifiez public.base.") from error
    return {**counts,"matricules":list(candidates),"a_creer":len(candidates)}


@router.post("/admin/directory-accounts/bulk",status_code=201)
def provision_directory_bulk(payload: schemas.DirectoryBulkProvision,response: Response,request: Request,
                             actor: dict=Depends(require_role("rh",module="administration")),
                             db: Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    created=[]
    skipped=[]
    try:
        # Short, bounded transactions prevent timeouts and avoid racing with imports,
        # individual account creation or another administrator's batch.
        db.execute(text("SET LOCAL lock_timeout = '10s'"))
        db.execute(text("LOCK TABLE public.base IN SHARE MODE"))
        db.execute(text("LOCK TABLE consulteo.app_users IN SHARE ROW EXCLUSIVE MODE"))
        candidates,_=_directory_bulk_candidates(db)
        for matricule in dict.fromkeys(normalize(v) for v in payload.matricules):
            identity=candidates.get(matricule)
            if not identity:
                skipped.append(matricule)
                continue
            temporary="C-"+secrets.token_urlsafe(18)
            account=AppUser(username=matricule,employee_number=matricule,
                first_name=str(identity.get("nom_prenoms") or "")[:100] or None,
                password_hash=hash_password(temporary),role_id=identity["role_id"],
                is_active=True,directory_managed=True,must_change_password=True)
            db.add(account)
            db.flush()
            db.add(AuditLog(actor_user_id=int(actor["user_id"]),actor_username=actor["username"],
                action="create",module="users",entity_type="app_user",entity_id=str(account.user_id),
                summary="Compte individuel créé en lot depuis la Base",source_ip=_client_ip(request)))
            created.append({"matricule":matricule,"nom_prenoms":identity["nom_prenoms"],
                "fonction":identity["fonction"],"niveau":identity["niveau"],
                "role":identity["role"],"temporary_password":temporary})
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        raise HTTPException(409,"Création du lot annulée (verrou, contrainte ou référentiel indisponible).") from error
    return {"created":created,"skipped":skipped}


@router.get("/auth/personal-profile")
def personal_profile(response: Response,user: dict=Depends(require_module("mon-espace")),db: Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    if not user.get("directory_managed"):raise HTTPException(403,"Compte individuel requis.")
    return directory_lookup(db,user["matricule"],personal=True)


@router.get("/auth/my-team")
def my_team(response: Response,user: dict=Depends(require_module("mon-equipe")),db: Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    if not user.get("directory_managed"):raise HTTPException(403,"Compte individuel requis.")
    identity=directory_lookup(db,user["matricule"])
    return {"client":identity.get("client"),"collaborateurs":team_members(db,identity)}



async def _read_base_excel(request: Request):
    data=bytearray()
    async for chunk in request.stream():
        if len(data)+len(chunk)>MAX_FILE_BYTES:
            raise HTTPException(413,"Fichier Excel limité à 16 Mo.")
        data.extend(chunk)
    return bytes(data)


def _process_base_excel(db,raw,sheet,header_row,actor,expected=None):
    try:
        records,fields,selected,sheets,warnings=parse_workbook(raw,sheet,header_row)
        if expected is not None:
            db.execute(text("SET LOCAL lock_timeout = '10s'"))
            db.execute(text("LOCK TABLE public.base IN SHARE ROW EXCLUSIVE MODE"))
        summary,columns,ids=summarize(raw,records,fields,selected,header_row,db)
        summary.update({"onglet":selected,"onglets":sheets,"avertissements":warnings})
        if expected is not None:
            if not secrets.compare_digest(expected,summary["fingerprint"]):
                raise HTTPException(409,"Le fichier ou la Base a changé depuis l'aperçu. Analysez à nouveau.")
            apply_replacement(db,records,fields,columns,ids,summary,actor)
            summary["importe"]=True
        return summary
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(409,"Import impossible : contrainte, verrou ou structure PostgreSQL incompatible. Aucun remplacement n'a été conservé.")


@router.post("/admin/base-import/preview")
async def preview_base_import(request: Request,response: Response,sheet: Optional[str]=Query(None,max_length=100),
                              header_row: int=Query(1,ge=1,le=50),
                              actor: dict=Depends(require_role("rh",module="administration")),
                              db: Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    raw=await _read_base_excel(request)
    return await run_in_threadpool(_process_base_excel,db,raw,sheet,header_row,actor)


@router.post("/admin/base-import/apply")
async def replace_base_import(request: Request,response: Response,sheet: str=Query(...,max_length=100),
                              header_row: int=Query(1,ge=1,le=50),
                              expected: str=Query(...,min_length=64,max_length=64),
                              confirmation: str=Query(...,max_length=20),
                              actor: dict=Depends(require_role("rh",module="administration")),
                              db: Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    if confirmation!="REMPLACER":
        raise HTTPException(422,"Saisissez REMPLACER pour confirmer l'opération.")
    raw=await _read_base_excel(request)
    return await run_in_threadpool(_process_base_excel,db,raw,sheet,header_row,actor,expected)


@router.get("/admin/modules")
def module_catalog(_: dict = Depends(require_role("rh", module="administration"))):
    return {"modules": MODULE_CATALOG, "by_role": ROLE_MODULES}


@router.get("/admin/users", response_model=list[schemas.UserOut])
def list_users(
    _: dict = Depends(require_role("rh", module="administration")),
    db: Session = Depends(get_db),
    archived: bool = False,
):
    rows = (
        db.query(AppUser, AppRole)
        .join(AppRole, AppRole.role_id == AppUser.role_id)
        .filter(AppUser.deleted_at.is_not(None) if archived else AppUser.deleted_at.is_(None))
        .order_by(AppUser.created_at.desc(), AppUser.user_id.desc())
        .all()
    )
    matricules={normalize(user.employee_number) for user, role in rows if user.directory_managed}
    try:
        levels=directory_level_map(db,matricules)
    except SQLAlchemyError:
        # Do not return a stale role as if verified. Legacy RH accounts remain visible.
        db.rollback()
        levels={}
    return [_user_out(user, role, levels) for user, role in rows]


@router.post("/admin/users/{user_id}/sync-directory-role", response_model=schemas.UserOut)
def sync_directory_role(user_id: int, request: Request,
                        actor: dict=Depends(require_role("rh",module="administration")),db: Session=Depends(get_db)):
    user=db.query(AppUser).filter(AppUser.user_id==user_id).with_for_update().first()
    if user is None or user.deleted_at is not None or not user.directory_managed:
        raise HTTPException(404,"Compte individuel introuvable.")
    identity=directory_lookup(db,user.employee_number)
    code=role_from_level(identity["niveau"])
    role=db.query(AppRole).filter(AppRole.code==code).first()
    if role is None:
        raise HTTPException(409,"Le rôle calculé est indisponible.")
    old_role=db.query(AppRole).filter(AppRole.role_id==user.role_id).first()
    if user.role_id!=role.role_id:
        user.role_id=role.role_id
        user.allowed_modules=None if user.allowed_modules is None else effective_modules(code,user.allowed_modules)
        user.updated_at=datetime.now(timezone.utc)
        db.add(AuditLog(actor_user_id=int(actor["user_id"]),actor_username=actor["username"],action="update",module="users",entity_type="app_user",entity_id=str(user_id),summary="Synchronisation du rôle depuis la Base",before_data={"role_code":old_role.code if old_role else None},after_data={"role_code":code},source_ip=_client_ip(request)))
        db.commit()
        db.refresh(user)
    return _user_out(user,role,{normalize(user.employee_number):identity["niveau"]})


@router.post("/admin/users", response_model=schemas.UserOut, status_code=201)
def create_user(
    payload: schemas.UserCreate,
    request: Request,
    actor: dict = Depends(require_role("rh", module="administration")),
    db: Session = Depends(get_db),
):
    role = db.query(AppRole).filter(AppRole.code == payload.role_code).first()
    if role is None:
        raise HTTPException(422, "Le rôle demandé n'existe pas dans app_roles.")
    user = AppUser(
        username=payload.username.strip(),
        password_hash=hash_password(payload.password),
        employee_number=payload.employee_number.strip() if payload.employee_number else None,
        first_name=payload.first_name.strip() if payload.first_name else None,
        last_name=payload.last_name.strip() if payload.last_name else None,
        email=payload.email.strip() if payload.email else None,
        role_id=role.role_id,
        allowed_modules=validate_assignment(role.code, payload.allowed_modules),
        is_active=True,
    )
    db.add(user)
    try:
        db.flush()
        db.add(AuditLog(
            actor_user_id=int(actor["user_id"]),
            actor_username=actor["username"],
            action="create",
            module="users",
            entity_type="app_user",
            entity_id=str(user.user_id),
            summary=f"Création du compte {user.username}",
            after_data=_user_audit_data(user, role.code),
            source_ip=_client_ip(request),
            user_agent=request.headers.get("user-agent", "")[:500] or None,
        ))
        db.commit()
        db.refresh(user)
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Ce nom d'utilisateur ou matricule est déjà utilisé.") from error
    return _user_out(user, role)


@router.patch("/admin/users/{user_id}", response_model=schemas.UserOut)
def update_user(
    user_id: int,
    payload: schemas.UserUpdate,
    request: Request,
    actor: dict = Depends(require_role("rh", module="administration")),
    db: Session = Depends(get_db),
):
    user = db.query(AppUser).filter(AppUser.user_id == user_id).with_for_update().first()
    if user is None or getattr(user, "deleted_at", None) is not None:
        raise HTTPException(404, "Utilisateur introuvable.")

    updates = payload.model_dump(exclude_unset=True)
    if getattr(user,"directory_managed",False) and any(k in updates for k in ("username","employee_number","role_code")):
        raise HTTPException(409,"Le matricule et le rôle de ce compte sont déterminés par la base des collaborateurs.")
    role = db.query(AppRole).filter(AppRole.role_id == user.role_id).first()
    if role is None:
        raise HTTPException(409, "Le rôle actuel de cet utilisateur est introuvable.")
    if int(actor["user_id"]) == user_id and (
        updates.get("is_active") is False
        or (updates.get("role_code") is not None and updates["role_code"] != role.code)
    ):
        raise HTTPException(409, "Vous ne pouvez pas désactiver votre compte ni modifier votre propre rôle.")
    if "is_active" in updates and updates["is_active"] is None:
        raise HTTPException(422, "Le statut du compte doit être actif ou inactif.")

    before = _user_audit_data(user, role.code)
    password_changed = bool(updates.pop("new_password", None))
    new_password = payload.new_password if password_changed else None
    role_code = updates.pop("role_code", None)
    if role_code:
        new_role = db.query(AppRole).filter(AppRole.code == role_code).first()
        if new_role is None:
            raise HTTPException(422, "Le rôle demandé n'existe pas dans app_roles.")
        user.role_id = new_role.role_id
        role = new_role
    assignment = assignment_after_update(role.code, user.allowed_modules, updates)
    ensure_admin_keeps_access(int(actor["user_id"]), user_id, role.code, assignment)
    user.allowed_modules = assignment
    for field in ("username", "employee_number", "first_name", "last_name", "email", "is_active"):
        if field in updates:
            value = updates[field]
            if field in {"employee_number", "first_name", "last_name", "email"}:
                value = value.strip() if value else None
            setattr(user, field, value)
    if password_changed:
        user.password_hash = hash_password(new_password)
        user.password_changed_at = datetime.now(timezone.utc)
        if getattr(user,"directory_managed",False): user.must_change_password=True
    user.updated_at = datetime.now(timezone.utc)
    after = _user_audit_data(user, role.code)
    if password_changed:
        after["password_changed"] = True

    db.add(AuditLog(
        actor_user_id=int(actor["user_id"]),
        actor_username=actor["username"],
        action="update",
        module="users",
        entity_type="app_user",
        entity_id=str(user.user_id),
        summary=f"Modification du compte {user.username}",
        before_data=before,
        after_data=after,
        source_ip=_client_ip(request),
        user_agent=request.headers.get("user-agent", "")[:500] or None,
    ))
    try:
        db.commit()
        db.refresh(user)
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(409, "Le nom d'utilisateur ou le matricule est déjà utilisé.") from error
    return _user_out(user, role)


@router.delete("/admin/users/{user_id}")
def delete_user(user_id: int, request: Request,
                actor: dict = Depends(require_role("rh", module="administration")),
                db: Session = Depends(get_db)):
    if int(actor["user_id"]) == user_id:
        raise HTTPException(409, "Vous ne pouvez pas supprimer votre propre compte.")
    user = db.query(AppUser).filter(AppUser.user_id == user_id).with_for_update().first()
    if user is None or user.deleted_at is not None:
        raise HTTPException(404, "Utilisateur introuvable.")
    now = datetime.now(timezone.utc)
    before = {"is_active": user.is_active, "deleted_at": None}
    user.is_active = False
    user.deleted_at = now
    user.updated_at = now
    user.password_changed_at = now
    db.add(AuditLog(actor_user_id=int(actor["user_id"]), actor_username=actor["username"],
        action="delete", module="users", entity_type="app_user", entity_id=str(user_id),
        summary=f"Suppression (archivage) du compte {user.username}", before_data=before,
        after_data={"is_active": False, "deleted_at": now.isoformat()}, source_ip=_client_ip(request)))
    db.commit()
    return {"ok": True}


@router.post("/admin/users/{user_id}/restore")
def restore_user(user_id: int, request: Request,
                 actor: dict = Depends(require_role("rh", module="administration")),
                 db: Session = Depends(get_db)):
    user = db.query(AppUser).filter(AppUser.user_id == user_id).with_for_update().first()
    if user is None or user.deleted_at is None:
        raise HTTPException(404, "Compte supprimé introuvable.")
    before = {"is_active": False, "deleted_at": user.deleted_at.isoformat()}
    now = datetime.now(timezone.utc)
    user.deleted_at = None
    user.is_active = False
    user.updated_at = now
    user.password_changed_at = now
    db.add(AuditLog(actor_user_id=int(actor["user_id"]), actor_username=actor["username"],
        action="update", module="users", entity_type="app_user", entity_id=str(user_id),
        summary=f"Restauration du compte {user.username}", before_data=before,
        after_data={"is_active": False, "deleted_at": None}, source_ip=_client_ip(request)))
    db.commit()
    return {"ok": True}


@router.get("/admin/audit-logs", response_model=list[schemas.AuditLogOut])
def list_audit_logs(
    actor_user_id: Optional[int] = None,
    module: Optional[str] = Query(default=None, max_length=40),
    action: Optional[str] = Query(default=None, max_length=40),
    search: Optional[str] = Query(default=None, max_length=100),
    start: Optional[datetime] = None,
    end: Optional[datetime] = None,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: dict = Depends(require_role("rh", module="administration")),
    db: Session = Depends(get_db),
):
    query = db.query(AuditLog)
    if actor_user_id is not None:
        query = query.filter(AuditLog.actor_user_id == actor_user_id)
    if module:
        query = query.filter(AuditLog.module == module)
    if action:
        query = query.filter(AuditLog.action == action)
    if search:
        query = query.filter(AuditLog.summary.icontains(search, autoescape=True) | AuditLog.actor_username.icontains(search, autoescape=True))
    if start:
        query = query.filter(AuditLog.occurred_at >= start)
    if end:
        query = query.filter(AuditLog.occurred_at <= end)
    rows = query.order_by(AuditLog.occurred_at.desc(), AuditLog.audit_id.desc()).offset(offset).limit(limit).all()
    ids = {int(row.entity_id) for row in rows if row.module == "consultation" and row.entity_type == "rdv" and row.entity_id and row.entity_id.isdigit()}
    appointments = {r.id: r for r in db.query(RdvOstie).filter(RdvOstie.id.in_(ids)).all()} if ids else {}
    return [
        {
            "appointment_matricule": appointments[int(row.entity_id)].matricule if row.module == "consultation" and row.entity_type == "rdv" and row.entity_id and row.entity_id.isdigit() and int(row.entity_id) in appointments else None,
            "appointment_date": appointments[int(row.entity_id)].rdv_manager if row.module == "consultation" and row.entity_type == "rdv" and row.entity_id and row.entity_id.isdigit() and int(row.entity_id) in appointments else None,
            "audit_id": row.audit_id,
            "occurred_at": row.occurred_at,
            "actor_user_id": row.actor_user_id,
            "actor_username": row.actor_username,
            "action": row.action,
            "module": row.module,
            "entity_type": row.entity_type,
            "entity_id": row.entity_id,
            "summary": row.summary,
            "before_data": row.before_data,
            "after_data": row.after_data,
            "source_ip": str(row.source_ip) if row.source_ip else None,
            "user_agent": row.user_agent,
        }
        for row in rows
    ]


@router.get("/information-rh", response_model=schemas.RhInformationOut)
def get_rh_information(db: Session = Depends(get_db)):
    information = db.query(RhInformation).filter(RhInformation.id == 1).first()
    return {
        "text": information.text if information else None,
        "link": information.link if information else None,
        "urgent": information.urgent if information else False,
    }


@router.put("/rh/information", response_model=schemas.RhInformationOut)
def update_rh_information(
    payload: schemas.RhInformationUpdate,
    _: dict = Depends(require_role("rh", module="administration")),
    db: Session = Depends(get_db),
):
    information = db.query(RhInformation).filter(RhInformation.id == 1).first()
    if information is None:
        information = RhInformation(id=1)
        db.add(information)
    information.text = payload.text
    information.link = str(payload.link) if payload.link else None
    information.urgent = payload.urgent
    db.commit()
    db.refresh(information)
    return {
        "text": information.text,
        "link": information.link,
        "urgent": information.urgent,
    }
