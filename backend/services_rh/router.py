"""Self-service HR requests. Identity and assignment are enforced server-side."""
import base64
import binascii
import json
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from auth import current_user
from database import engine, get_db
from models import AppUser
from sanction_rh.router import lookup as lookup_employee

router = APIRouter(prefix="/services-rh", tags=["Services RH"])
DocumentType = Literal["attestation", "fiche_paie", "mvola"]
ROLE_TYPE = {"hro_sanction": "attestation", "qvct": "fiche_paie", "hrbp": "mvola"}
MAX_PDF_BYTES = 5 * 1024 * 1024
MAX_UPLOAD_BODY = 4 * ((MAX_PDF_BYTES + 2) // 3) + 24 * 1024

# Never select the PDF bytes in a list or return them as JSON.
COLS = """id, demandeur_id, matricule, nom_prenoms, fonction, type_dossier,
    precisions, statut, commentaire, created_at, updated_at, ready_at, collected_at,
    (document_pdf IS NOT NULL) AS document_disponible"""

# One visible comment per request in the lists. Never fall back to the raw
# treatment note, which may be confidential for a manually identified requester.
LATEST_COMMENT = """COALESCE(
    (SELECT c.message FROM consulteo.rh_service_comments c
     WHERE c.request_id=r.id AND (c.visibility='shared' OR :can_read_private)
     ORDER BY c.created_at DESC, c.id DESC LIMIT 1),
    NULLIF(btrim(r.precisions), ''), ''
) AS dernier_commentaire"""


def init_services_rh():
    with engine.begin() as db:
        db.execute(text("""
            INSERT INTO consulteo.app_roles(code,label) VALUES
                ('qvct','QVCT – Fiches de paie'),
                ('hrbp','HRBP – MVola')
            ON CONFLICT (code) DO NOTHING
        """))
        db.execute(text("""
            CREATE TABLE IF NOT EXISTS consulteo.rh_service_requests (
                id BIGSERIAL PRIMARY KEY,
                demandeur_id BIGINT NOT NULL REFERENCES consulteo.app_users(user_id),
                matricule VARCHAR(50) NOT NULL,
                nom_prenoms TEXT NOT NULL,
                fonction TEXT NOT NULL DEFAULT '',
                type_dossier TEXT NOT NULL CHECK (type_dossier IN ('attestation','fiche_paie','mvola')),
                precisions TEXT NOT NULL DEFAULT '',
                statut TEXT NOT NULL DEFAULT 'en_attente'
                    CHECK (statut IN ('en_attente','en_cours','pret','recupere','refuse')),
                commentaire TEXT NOT NULL DEFAULT '',
                document_pdf BYTEA,
                treated_by BIGINT REFERENCES consulteo.app_users(user_id),
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                ready_at TIMESTAMPTZ,
                collected_at TIMESTAMPTZ
            )
        """))
        db.execute(text("""
            ALTER TABLE consulteo.rh_service_requests
            ADD COLUMN IF NOT EXISTS saisie_manuelle BOOLEAN NOT NULL DEFAULT FALSE
        """))
        db.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_rh_service_requests_matricule
            ON consulteo.rh_service_requests (matricule, id DESC)
        """))
        db.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_rh_service_requests_owner
            ON consulteo.rh_service_requests (demandeur_id, matricule, id DESC)
        """))
        db.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_rh_service_requests_type
            ON consulteo.rh_service_requests (type_dossier, id DESC)
        """))
        db.execute(text("""
            CREATE TABLE IF NOT EXISTS consulteo.rh_service_comments (
                id BIGSERIAL PRIMARY KEY,
                request_id BIGINT NOT NULL REFERENCES consulteo.rh_service_requests(id) ON DELETE CASCADE,
                author_id BIGINT REFERENCES consulteo.app_users(user_id) ON DELETE SET NULL,
                author_role TEXT NOT NULL,
                author_side TEXT NOT NULL CHECK (author_side IN ('collaborateur','service')),
                message TEXT NOT NULL CHECK (length(btrim(message)) > 0),
                visibility TEXT NOT NULL CHECK (visibility IN ('shared','recipient')),
                origin TEXT NOT NULL CHECK (origin IN ('message','treatment','legacy')),
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
        db.execute(text("""
            CREATE INDEX IF NOT EXISTS ix_rh_service_comments_request
            ON consulteo.rh_service_comments (request_id, id)
        """))
        db.execute(text("""
            CREATE UNIQUE INDEX IF NOT EXISTS ux_rh_service_comments_legacy
            ON consulteo.rh_service_comments (request_id) WHERE origin='legacy'
        """))
        # Preserve existing treatment comments without making formerly private
        # information visible to a manually identified submitter.
        db.execute(text("""
            INSERT INTO consulteo.rh_service_comments
                (request_id, author_id, author_role, author_side, message, visibility, origin, created_at)
            SELECT r.id, r.treated_by,
                CASE r.type_dossier WHEN 'attestation' THEN 'hro_sanction'
                    WHEN 'fiche_paie' THEN 'qvct' ELSE 'hrbp' END,
                'service', r.commentaire, 'recipient', 'legacy', COALESCE(r.ready_at, r.updated_at)
            FROM consulteo.rh_service_requests r
            WHERE length(btrim(r.commentaire)) > 0
              AND NOT EXISTS (
                SELECT 1 FROM consulteo.rh_service_comments c
                WHERE c.request_id=r.id AND c.origin IN ('legacy','treatment')
              )
            ON CONFLICT (request_id) WHERE origin='legacy' DO NOTHING
        """))


def normalized_matricule(value):
    return (value or "").strip().upper()


def account_matricule(db, user):
    value = db.query(AppUser.employee_number).filter(
        AppUser.user_id == int(user["user_id"])
    ).scalar()
    return normalized_matricule(value)


def is_cn(value):
    return bool(re.fullmatch(r"CN[A-Z0-9]{1,48}", value))


def linked_matricule(db, user):
    matricule = account_matricule(db, user)
    return matricule if is_cn(matricule) else ""


def verified_matricule(db, user):
    """Only a unique, active account association can authorize private documents."""
    matricule = linked_matricule(db, user)
    if not matricule:
        return ""
    count = db.execute(text("""
        SELECT count(*) FROM consulteo.app_users
        WHERE is_active IS TRUE AND upper(trim(employee_number))=:matricule
    """), {"matricule": matricule}).scalar_one()
    return matricule if count == 1 else ""


def employee_profile(db, user, requested_matricule):
    matricule = normalized_matricule(requested_matricule)
    if not is_cn(matricule):
        raise HTTPException(422, "Saisissez un matricule valide commençant par CN.")
    linked = linked_matricule(db, user)
    if linked and linked != matricule:
        raise HTTPException(403, "Utilisez le matricule associé à votre compte.")
    employee = lookup_employee(db, matricule)
    return {
        "matricule": matricule,
        "nom_prenoms": employee["nom_prenoms"],
        "fonction": employee["fonction"],
    }


def owner_filter(db, user):
    return {"uid": int(user["user_id"]), "matricule": verified_matricule(db, user)}


def assigned_type(user):
    kind = ROLE_TYPE.get(user["role"])
    if not kind:
        raise HTTPException(403, "Vous n'avez pas accès au traitement de ces dossiers.")
    return kind


def own_request(db, user, request_id, lock=False):
    matricule = verified_matricule(db, user)
    if not matricule:
        raise HTTPException(404, "Demande introuvable.")
    row = db.execute(text(
        "SELECT " + COLS + " FROM consulteo.rh_service_requests WHERE id=:id "
        "AND matricule=:matricule" + (" FOR UPDATE" if lock else "")
    ), {"id": request_id, "matricule": matricule}).mappings().first()
    if row is None:
        raise HTTPException(404, "Demande introuvable.")
    return row


def staff_request(db, user, request_id, lock=False):
    row = db.execute(text(
        "SELECT " + COLS + " FROM consulteo.rh_service_requests WHERE id=:id "
        "AND type_dossier=:kind" + (" FOR UPDATE" if lock else "")
    ), {"id": request_id, "kind": assigned_type(user)}).mappings().first()
    if row is None:
        raise HTTPException(404, "Demande introuvable.")
    return row


class Creation(BaseModel):
    matricule: str = Field(min_length=3, max_length=50)
    types: list[DocumentType] = Field(min_length=1, max_length=3)
    precisions: dict[DocumentType, str] = Field(default_factory=dict)

    @field_validator("precisions")
    @classmethod
    def limit_notes(cls, value):
        if any(len(note) > 2000 for note in value.values()):
            raise ValueError("Les précisions ne doivent pas dépasser 2000 caractères par type.")
        return value


class Treatment(BaseModel):
    statut: Literal["en_cours", "pret", "refuse"]
    commentaire: str = Field(default="", max_length=2000)
    # Backwards-compatible: an older client did not explicitly authorize
    # sharing its treatment note with an unverified requesting account.
    partager_commentaire: bool = False


class CommentCreation(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    prive: bool = False

    @field_validator("message")
    @classmethod
    def clean_message(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Le commentaire ne peut pas être vide.")
        return value


CommentSpace = Literal["mine", "queue"]


def comment_context(db, user, request_id, space):
    """The thread follows exactly the existing request access boundaries."""
    if space == "queue":
        return staff_request(db, user, request_id), True, "service"
    owner = owner_filter(db, user)
    row = db.execute(text(
        "SELECT " + COLS + " FROM consulteo.rh_service_requests WHERE id=:id AND ("
        "(matricule=:matricule AND :matricule<>'') OR "
        "(:matricule='' AND demandeur_id=:uid AND saisie_manuelle IS TRUE))"
    ), {"id": request_id, **owner}).mappings().first()
    if row is None:
        raise HTTPException(404, "Demande introuvable.")
    verified = bool(owner["matricule"] and owner["matricule"] == row["matricule"])
    return row, verified, "collaborateur"


def append_comment(db, request_id, user, message, side, visibility, origin="message"):
    message = message.strip()
    if not message:
        return
    db.execute(text("""
        INSERT INTO consulteo.rh_service_comments
            (request_id, author_id, author_role, author_side, message, visibility, origin)
        VALUES (:id,:uid,:role,:side,:message,:visibility,:origin)
    """), {"id": request_id, "uid": int(user["user_id"]), "role": user["role"],
           "side": side, "message": message, "visibility": visibility, "origin": origin})


@router.get("/demandes/{request_id}/commentaires")
def read_comments(request_id: int, response: Response, espace: CommentSpace = "mine",
                  user=Depends(current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store, private"
    row, can_read_private, _ = comment_context(db, user, request_id, espace)
    uid = int(user["user_id"])
    result = []
    # The original requester may read their own initial note. It is not a
    # newly disclosed HR treatment note, and verified recipients can see it.
    if (row["precisions"] or "").strip():
        result.append({
            "id": "initial", "author_side": "collaborateur",
            "author_role": "collaborateur", "message": row["precisions"],
            "visibility": "shared", "origin": "initial", "created_at": row["created_at"],
            "mine": row["demandeur_id"] == uid,
        })
    rows = db.execute(text("""
        SELECT id, author_side, author_role, message, visibility, origin, created_at,
            COALESCE(author_id=:uid, FALSE) AS mine
        FROM consulteo.rh_service_comments
        WHERE request_id=:id AND (visibility='shared' OR :can_read_private)
        ORDER BY created_at, id
    """), {"id": request_id, "uid": uid, "can_read_private": can_read_private}).mappings()
    result.extend(dict(item) for item in rows)
    return result


@router.post("/demandes/{request_id}/commentaires", status_code=201)
def create_comment(request_id: int, payload: CommentCreation, request: Request,
                   espace: CommentSpace = "mine", user=Depends(current_user), db: Session = Depends(get_db)):
    _, _, side = comment_context(db, user, request_id, espace)
    if payload.prive and side != "service":
        raise HTTPException(403, "Seul le service chargé du dossier peut réserver un commentaire.")
    append_comment(db, request_id, user, payload.message, side,
                   "recipient" if payload.prive else "shared")
    db.commit()
    request.state.audit_summary = "Commentaire Services RH ajouté"
    return {"ok": True}


@router.get("/profil")
def profile(response: Response, user=Depends(current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    matricule = linked_matricule(db, user)
    return {"matricule": matricule, "lie": bool(matricule),
            "peut_recuperer": bool(verified_matricule(db, user))}


@router.get("/collaborateur/{matricule}")
def find_employee(matricule: str, response: Response, user=Depends(current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return employee_profile(db, user, matricule)


@router.post("/demandes", status_code=201)
def create(payload: Creation, request: Request, user=Depends(current_user), db: Session = Depends(get_db)):
    employee = employee_profile(db, user, payload.matricule)
    manual = verified_matricule(db, user) != employee["matricule"]
    ids = []
    for kind in dict.fromkeys(payload.types):
        ids.append(db.execute(text("""
            INSERT INTO consulteo.rh_service_requests
                (demandeur_id, matricule, nom_prenoms, fonction, type_dossier, precisions, saisie_manuelle)
            VALUES (:uid,:matricule,:nom_prenoms,:fonction,:kind,:precisions,:manual)
            RETURNING id
        """), {**employee, "uid": int(user["user_id"]), "kind": kind,
               "precisions": payload.precisions.get(kind, "").strip(), "manual": manual}).scalar_one())
    db.commit()
    request.state.audit_summary = "Demandes de documents RH créées"
    return {"ids": ids}


@router.get("/mes-demandes")
def my_requests(response: Response, user=Depends(current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    owner = owner_filter(db, user)
    rows = db.execute(text(
        "SELECT " + COLS + ", " + LATEST_COMMENT + " FROM consulteo.rh_service_requests r WHERE "
        "(matricule=:matricule AND :matricule<>'') OR "
        "(:matricule='' AND demandeur_id=:uid AND saisie_manuelle IS TRUE) ORDER BY id DESC"
    ), {**owner, "can_read_private": bool(owner["matricule"])}).mappings()
    result = []
    for row in rows:
        item = dict(row)
        item["peut_recuperer"] = bool(owner["matricule"] and row["matricule"] == owner["matricule"])
        if not item["peut_recuperer"]:
            # A requester without a verified personal identity can follow status,
            # but must not see confidential RH comments or document contents.
            item["commentaire"] = ""
            item["precisions"] = ""
        result.append(item)
    return result


@router.get("/traitement")
def queue(response: Response, user=Depends(current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    rows = db.execute(text(
        "SELECT " + COLS + ", " + LATEST_COMMENT + " FROM consulteo.rh_service_requests r WHERE type_dossier=:kind ORDER BY id DESC"
    ), {"kind": assigned_type(user), "can_read_private": True}).mappings()
    return [dict(row) for row in rows]


def check_treatment(row):
    if row["statut"] not in ("en_attente", "en_cours"):
        raise HTTPException(409, "Cette demande est déjà traitée.")


@router.patch("/demandes/{request_id}/traitement")
def treat(request_id: int, payload: Treatment, request: Request,
          user=Depends(current_user), db: Session = Depends(get_db)):
    row = staff_request(db, user, request_id, lock=True)
    check_treatment(row)
    if payload.statut == "refuse" and not payload.commentaire.strip():
        raise HTTPException(422, "Indiquez le motif du refus.")
    append_comment(db, request_id, user, payload.commentaire, "service",
                   "shared" if payload.partager_commentaire else "recipient", "treatment")
    db.execute(text("""
        UPDATE consulteo.rh_service_requests SET statut=:status, commentaire=:comment,
            treated_by=:uid, updated_at=now(),
            ready_at=CASE WHEN :status='pret' THEN now() ELSE ready_at END
        WHERE id=:id
    """), {"status": payload.statut, "comment": payload.commentaire.strip(),
           "uid": int(user["user_id"]), "id": request_id})
    db.commit()
    request.state.audit_summary = "Statut de la demande RH mis à jour"
    return {"ok": True}


@router.put("/demandes/{request_id}/document")
async def publish_pdf(request_id: int, request: Request, user=Depends(current_user),
                      db: Session = Depends(get_db)):
    # Verify the role and the assignment before accepting document bytes.
    row = staff_request(db, user, request_id)
    check_treatment(row)
    db.rollback()  # do not keep a DB transaction open while receiving the upload
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise HTTPException(415, "Format de publication invalide.")
    buffer = bytearray()
    async for chunk in request.stream():
        if len(buffer) + len(chunk) > MAX_UPLOAD_BODY:
            raise HTTPException(413, "Le PDF ne doit pas dépasser 5 Mo.")
        buffer.extend(chunk)
    try:
        payload = json.loads(buffer)
        content = base64.b64decode(payload["pdf"], validate=True)
        comment = payload.get("commentaire", "")
        share_comment = payload.get("partager_commentaire", False)
        if not isinstance(comment, str) or len(comment) > 2000 or not isinstance(share_comment, bool):
            raise ValueError("Commentaire invalide")
    except (ValueError, KeyError, TypeError, AttributeError, binascii.Error):
        raise HTTPException(422, "Le fichier ou le commentaire est invalide.")
    if len(content) > MAX_PDF_BYTES:
        raise HTTPException(413, "Le PDF ne doit pas dépasser 5 Mo.")
    if not content.startswith(b"%PDF-"):
        raise HTTPException(422, "Le fichier n'est pas un PDF valide.")
    row = staff_request(db, user, request_id, lock=True)
    check_treatment(row)
    append_comment(db, request_id, user, comment, "service",
                   "shared" if share_comment else "recipient", "treatment")
    db.execute(text("""
        UPDATE consulteo.rh_service_requests SET statut='pret', document_pdf=:pdf, commentaire=:comment,
            treated_by=:uid, ready_at=now(), updated_at=now()
        WHERE id=:id
    """), {"id": request_id, "pdf": content, "comment": comment.strip(), "uid": int(user["user_id"])})
    db.commit()
    request.state.audit_summary = "Document PDF mis à disposition du collaborateur"
    return {"ok": True}


@router.get("/demandes/{request_id}/document")
def download(request_id: int, user=Depends(current_user), db: Session = Depends(get_db)):
    # A processor may only retrieve a document of the assigned type; a
    # collaborator may only retrieve a document belonging to their account.
    if user["role"] in ROLE_TYPE:
        row = db.execute(text(
            "SELECT " + COLS + " FROM consulteo.rh_service_requests WHERE id=:id AND "
            "(type_dossier=:kind OR (matricule=:matricule AND :matricule<>''))"
        ), {"id": request_id, "kind": assigned_type(user), **owner_filter(db, user)}).mappings().first()
        if row is None:
            raise HTTPException(404, "Demande introuvable.")
    else:
        row = own_request(db, user, request_id)
    if row["statut"] not in ("pret", "recupere") or not row["document_disponible"]:
        raise HTTPException(404, "Aucun document disponible.")
    content = db.execute(text(
        "SELECT document_pdf FROM consulteo.rh_service_requests WHERE id=:id"
    ), {"id": request_id}).scalar_one()
    return Response(content=bytes(content), media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="RH-{request_id}.pdf"',
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
    })


@router.patch("/demandes/{request_id}/recuperation")
def collect(request_id: int, request: Request, user=Depends(current_user), db: Session = Depends(get_db)):
    row = own_request(db, user, request_id, lock=True)
    if row["statut"] != "pret":
        raise HTTPException(409, "Cette demande n'est pas prête à être récupérée.")
    db.execute(text("""
        UPDATE consulteo.rh_service_requests SET statut='recupere', collected_at=now(), updated_at=now()
        WHERE id=:id
    """), {"id": request_id})
    db.commit()
    request.state.audit_summary = "Récupération du document RH confirmée"
    return {"ok": True}
