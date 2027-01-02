import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Dict, Optional

from dotenv import load_dotenv
from fastapi import Depends, HTTPException, Request
from fastapi.security import (
    HTTPAuthorizationCredentials,
    HTTPBasic,
    HTTPBasicCredentials,
    HTTPBearer,
)
from sqlalchemy.orm import Session

from database import get_db
from models import AppRole, AppUser
from system.module_access import effective_modules, directory_modules
from system.directory import lookup as directory_lookup, role_from_level, normalize

load_dotenv(Path(__file__).with_name(".env"), override=True)


def _required_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(
            f"Configuration d'authentification incomplète : renseignez {name} dans backend/.env."
        )
    return value


_secret = _required_env("AUTH_SECRET")
if _secret.startswith("REMPLACEZ_"):
    raise RuntimeError("Remplacez AUTH_SECRET par une clé secrète privée dans backend/.env.")
_swagger_username = _required_env("SWAGGER_USERNAME")
_swagger_password = _required_env("SWAGGER_PASSWORD")
_SIGNING_KEY = _secret.encode("utf-8")
_bearer = HTTPBearer(auto_error=False)
_basic = HTTPBasic(auto_error=False)
_PASSWORD_ITERATIONS = 600_000
_MAX_LOGIN_ATTEMPTS = 5
_LOGIN_LOCK_MINUTES = 15


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def hash_password(password: str) -> str:
    salt = secrets.token_urlsafe(18)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("ascii"), _PASSWORD_ITERATIONS
    )
    encoded_digest = base64.b64encode(digest).decode("ascii")
    return f"pbkdf2_sha256${_PASSWORD_ITERATIONS}${salt}${encoded_digest}"


def verify_password(password: str, encoded_hash: str) -> bool:
    try:
        algorithm, raw_iterations, salt, raw_digest = encoded_hash.split("$", 3)
        iterations = int(raw_iterations)
        if algorithm != "pbkdf2_sha256" or not 100_000 <= iterations <= 2_000_000:
            return False
        expected = base64.b64decode(raw_digest, validate=True)
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt.encode("ascii"), iterations
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, UnicodeEncodeError):
        return False


def authenticate(db: Session, username: str, password: str, fonction: str | None = None) -> Optional[dict]:
    user = db.query(AppUser).filter(AppUser.username == username).with_for_update().first()
    if user is None and fonction is not None:
        user = db.query(AppUser).filter(AppUser.username == normalize(username)).with_for_update().first()
    if user is None or not user.is_active or getattr(user, "deleted_at", None) is not None:
        return None

    now = datetime.now(timezone.utc)
    if user.locked_until and user.locked_until > now:
        return None

    if user.locked_until and user.locked_until <= now:
        user.failed_login_attempts = 0
        user.locked_until = None

    if not verify_password(password, user.password_hash):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= _MAX_LOGIN_ATTEMPTS:
            user.locked_until = now + timedelta(minutes=_LOGIN_LOCK_MINUTES)
        db.commit()
        return None

    role = db.query(AppRole).filter(AppRole.role_id == user.role_id).first()
    if role is None:
        raise RuntimeError(f"Le rôle de l'utilisateur {user.user_id} est introuvable.")

    managed = bool(getattr(user,"directory_managed",False))
    role_code=role.code
    if managed:
        try:
            identity=directory_lookup(db,user.employee_number)
            if not fonction or normalize(fonction)!=normalize(identity["fonction"]): return None
            role_code=role_from_level(identity["niveau"])
            if role_code != role.code:
                derived_role=db.query(AppRole).filter(AppRole.code == role_code).first()
                if derived_role is None: return None
                user.role_id=derived_role.role_id
        except HTTPException:
            return None
    elif fonction is not None:
        return None
    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now
    db.commit()

    payload = _encode(json.dumps({
        "user_id": user.user_id,
        "username": user.username,
        "role": role_code,
        "expires": int(time.time()) + 8 * 60 * 60,
        "password_version": user.password_changed_at.isoformat() if user.password_changed_at else None,
    }, separators=(",", ":")).encode("utf-8"))
    signature = _encode(hmac.new(_SIGNING_KEY, payload.encode("ascii"), hashlib.sha256).digest())
    return {
        "access_token": f"{payload}.{signature}",
        "token_type": "bearer",
        "role": role_code,
        "username": user.username,
        "user_id": str(user.user_id),
        "modules": [] if getattr(user,"must_change_password",False) else directory_modules(role_code,user.allowed_modules) if managed else effective_modules(role_code,user.allowed_modules),
        "must_change_password": bool(getattr(user,"must_change_password",False)),
    }


def current_user(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
    db: Session = Depends(get_db),
) -> dict:
    if credentials is None:
        raise HTTPException(401, "Connexion requise.", headers={"WWW-Authenticate": "Bearer"})

    try:
        payload, signature = credentials.credentials.split(".", 1)
        expected = _encode(hmac.new(_SIGNING_KEY, payload.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            raise ValueError("Signature invalide")
        decoded = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if decoded["expires"] <= int(time.time()):
            raise ValueError("Session expirée")
        user_id = int(decoded["user_id"])
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        raise HTTPException(401, "Session invalide ou expirée.", headers={"WWW-Authenticate": "Bearer"})

    user = db.query(AppUser).filter(AppUser.user_id == user_id).first()
    if user is None or not user.is_active or getattr(user, "deleted_at", None) is not None:
        raise HTTPException(401, "Ce compte est désactivé ou introuvable.", headers={"WWW-Authenticate": "Bearer"})
    password_version = user.password_changed_at.isoformat() if user.password_changed_at else None
    if decoded.get("password_version") != password_version:
        raise HTTPException(401, "Session expirée. Veuillez vous reconnecter.", headers={"WWW-Authenticate": "Bearer"})
    role = db.query(AppRole).filter(AppRole.role_id == user.role_id).first()
    if role is None:
        raise HTTPException(401, "Le rôle de ce compte est introuvable.", headers={"WWW-Authenticate": "Bearer"})

    managed = bool(getattr(user,"directory_managed",False))
    must_change = bool(getattr(user,"must_change_password",False))
    role_code=role.code
    if managed:
        try:
            identity=directory_lookup(db,user.employee_number)
            role_code=role_from_level(identity["niveau"])
        except HTTPException as error:
            if error.status_code==503: raise
            raise HTTPException(401,"Votre compte ne correspond plus à un collaborateur de la base.") from error
    if must_change and request.url.path not in ("/auth/me","/auth/change-password"):
        raise HTTPException(403,"Changez votre mot de passe provisoire avant de continuer.")
    authenticated_user = {
        "user_id": str(user.user_id),
        "username": user.username,
        "role": role_code,
        "modules": [] if must_change else directory_modules(role_code,user.allowed_modules) if managed else effective_modules(role_code, user.allowed_modules),
        "directory_managed": managed,
        "matricule": user.employee_number if managed else None,
        "must_change_password": must_change,
    }
    request.state.user = authenticated_user
    return authenticated_user


def docs_user(
    credentials: Optional[HTTPBasicCredentials] = Depends(_basic),
) -> Dict[str, str]:
    if credentials is None or not (
        hmac.compare_digest(credentials.username, _swagger_username)
        and hmac.compare_digest(credentials.password, _swagger_password)
    ):
        raise HTTPException(
            401,
            "Identifiants Swagger invalides.",
            headers={"WWW-Authenticate": 'Basic realm="Swagger"'},
        )
    return {"username": credentials.username}


def check_module_access(user: dict, module: str) -> dict:
    if module not in user.get("modules", []):
        raise HTTPException(403, "Ce module n’est pas attribué à votre compte.")
    return user


def require_module(module: str) -> Callable:
    def check(user: dict = Depends(current_user)) -> dict:
        return check_module_access(user, module)

    return check


def require_absence_module(categorie: str, user: dict = Depends(current_user)) -> dict:
    if categorie not in ("arret-maladie", "conge-maternite"):
        raise HTTPException(404, "Catégorie inconnue.")
    return check_module_access(user, categorie)


def require_role(*roles: str, module: str | None = None) -> Callable:
    def check_role(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(403, "Vous n'avez pas l'autorisation pour cette action.")
        if module is not None:
            check_module_access(user, module)
        return user

    return check_role
