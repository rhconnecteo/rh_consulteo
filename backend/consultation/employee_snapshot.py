"""Read-only employee directory and immutable consultation profile snapshots."""
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

PROFILE_COLUMNS = ("nom_prenoms", "fonction", "statut", "rattachement")

def lookup_consultation_employee(db, matricule: str) -> dict:
    matricule = str(matricule or "").strip().upper()
    if not matricule or len(matricule) > 50:
        raise HTTPException(422, "Matricule invalide.")
    try:
        rows = db.execute(text("""
            SELECT upper(btrim(matricule)) AS matricule, nom_prenoms, fonction, statut, rattachement
            FROM public.base WHERE upper(btrim(matricule))=:matricule LIMIT 2
        """), {"matricule": matricule}).mappings().all()
    except SQLAlchemyError as error:
        raise HTTPException(503, "La base des collaborateurs est momentanément indisponible.") from error
    if len(rows) != 1:
        raise HTTPException(404 if not rows else 409,
                            "Matricule introuvable dans la base." if not rows else "Matricule non unique dans la base. Contactez le RH.")
    return dict(rows[0])

def ensure_snapshot_columns(db):
    db.execute(text("""
        ALTER TABLE consulteo.rdvostie
        ADD COLUMN IF NOT EXISTS nom_prenoms TEXT,
        ADD COLUMN IF NOT EXISTS fonction TEXT,
        ADD COLUMN IF NOT EXISTS statut TEXT,
        ADD COLUMN IF NOT EXISTS rattachement TEXT,
        ADD COLUMN IF NOT EXISTS profil_source TEXT
    """))
    # The source table is independent; installations with a missing or older
    # directory must still be able to start. Never invent historical attributes.
    required = {*PROFILE_COLUMNS, "matricule"}
    present = set(db.execute(text("""
        SELECT column_name FROM information_schema.columns
        WHERE table_schema='public' AND table_name='base'
    """)).scalars())
    if not required.issubset(present):
        return
    # Backfill only records with a unique matching employee and no snapshot.
    # These attributes describe the current directory, not historical employment.
    db.execute(text("""
        WITH directory AS (
          SELECT upper(btrim(matricule)) AS matricule,
            max(nom_prenoms) AS nom_prenoms, max(fonction) AS fonction,
            max(statut) AS statut, max(rattachement) AS rattachement
          FROM public.base WHERE nullif(btrim(matricule),'') IS NOT NULL
          GROUP BY upper(btrim(matricule)) HAVING count(*)=1
        )
        UPDATE consulteo.rdvostie r SET
          nom_prenoms=coalesce(r.nom_prenoms,b.nom_prenoms),
          fonction=coalesce(r.fonction,b.fonction), statut=coalesce(r.statut,b.statut),
          rattachement=coalesce(r.rattachement,b.rattachement), profil_source='base_actuelle'
        FROM directory b WHERE r.profil_source IS NULL AND upper(btrim(r.matricule))=b.matricule
    """))
