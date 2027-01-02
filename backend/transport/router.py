"""Transport catalogue and regular employee assignments in the Consulteo schema."""
import json
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from auth import require_module, require_role
from database import get_db
from sanction_rh.router import lookup as lookup_employee

router = APIRouter(prefix="/transport", tags=["Transport"])
access = require_module("transport")
manage = require_role("rh", module="transport")

# Source: Classeur21.xlsx, Feuil1. Feuil2/3 repeat subsets.
# Duplicate stop names are intentional; position is their identity.
INITIAL_CARS = {
  "CAR 1A": [
    "Andranomena",
    "Ambatolampy",
    "Ambohijanahary",
    "Ambodifasina",
    "Ivato",
    "Ambohidratrimo"
  ],
  "CAR 1B": [
    "Andranomena",
    "Ambohibao Andranoro",
    "Imerinafovoany",
    "Talatamaty",
    "Bel'air",
    "Fanavotana",
    "Ambohitrimanjaka"
  ],
  "CAR 2": [
    "Rocade",
    "Ankazomanga",
    "Ankadifotsy",
    "Besarety",
    "Ampasampito",
    "Ambohimirary",
    "Tsarahonenana",
    "Andraisoro",
    "Ambatomaro",
    "Mahazo",
    "Ambatomaro",
    "Ambohimangakely Ikanja"
  ],
  "CAR 3": [
    "Digue",
    "Ankazomanga",
    "Analakely",
    "Isoraka",
    "Anosy",
    "Andrefanambohijanahary",
    "Ankadimbahoaka",
    "Ambohitsoa",
    "Mahazoarivo",
    "Mandroseza",
    "Ankaditratombo",
    "Ambohipo Sud Sampanan'Ambohidrazaka",
    "Alasora commune"
  ],
  "CAR 4": [
    "Andranomena",
    "Rocade",
    "Ankazomanga",
    "Andravohangy ambony",
    "Ampandrana",
    "Ampahibe",
    "Ambaranjana",
    "Tsiadana",
    "Ambanidia",
    "Ambatoroka",
    "Ambohipo"
  ],
  "CAR 5": [
    "Andraomena Andohatapenaka",
    "Apasika",
    "Horizon Itaosy",
    "Ambonisoa",
    "Andranonaotra Dalle",
    "Vinany Ambohimamory",
    "Ampitatafika",
    "Malaza",
    "Fenoarivo (Ariva ihany)"
  ],
  "CAR 6": [
    "Andranomena",
    "Ambodimita",
    "Anosisoa Ambohimanarina",
    "Tsarasaotra",
    "Alarobia",
    "Androhibe",
    "Analamahitsy",
    "Ambohitrarahaba",
    "Ankadikely",
    "Sabnam"
  ],
  "CAR 7B": [
    "Andranomena",
    "Ankazomanga",
    "Manjakaray",
    "Mascar",
    "Mahavoky",
    "Besarety",
    "Betongolo",
    "Ampahibe",
    "Antsahabe",
    "Ankazotokana",
    "Anjohy",
    "Andohalo",
    "Ambatovinaky",
    "Ambatonakanga",
    "Mahamasina"
  ],
  "CAR 7A": [
    "Digue",
    "Ankazomanaga",
    "Antanimena",
    "Analakely",
    "Mahamasina",
    "Tsimbazaza",
    "Ankadimbahoaka",
    "Andoaranofotsy",
    "Ambohijanaka"
  ],
  "CAR 8": [
    "Andranomena",
    "Ambohimanarina",
    "Ankazomanga",
    "Antoamadinika",
    "Antanimena",
    "67ha",
    "Cenam",
    "Ilanivato",
    "Anosibe",
    "Namontana",
    "Anosizato",
    "Ankaditany"
  ],
  "CAR 9": [
    "Ambohimanarina"
  ]
}

def init_transport(connection):
    """Create and seed once, inside the startup schema transaction."""
    for ddl in (
        """CREATE TABLE IF NOT EXISTS consulteo.transport_cars (
            id BIGSERIAL PRIMARY KEY,
            code VARCHAR(80) NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
            immatriculation VARCHAR(80),
            capacite INTEGER CHECK (capacite > 0),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )""",
        """CREATE TABLE IF NOT EXISTS consulteo.transport_trajets (
            id BIGSERIAL PRIMARY KEY,
            car_id BIGINT NOT NULL REFERENCES consulteo.transport_cars(id) ON DELETE RESTRICT,
            position INTEGER NOT NULL CHECK (position > 0),
            nom VARCHAR(255) NOT NULL CHECK (length(trim(nom)) > 0),
            UNIQUE(car_id, position)
        )""",
        """ALTER TABLE consulteo.transport_cars ADD COLUMN IF NOT EXISTS trace JSONB NOT NULL DEFAULT '[]'::jsonb""",
        """ALTER TABLE consulteo.transport_trajets ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION""",
        """ALTER TABLE consulteo.transport_trajets ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION""",
        """CREATE TABLE IF NOT EXISTS consulteo.transport_affectations (
            matricule VARCHAR(50) PRIMARY KEY,
            nom_prenoms TEXT NOT NULL,
            trajet_id BIGINT NOT NULL REFERENCES consulteo.transport_trajets(id) ON DELETE RESTRICT,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )""",
        """CREATE INDEX IF NOT EXISTS ix_transport_affectations_trajet
            ON consulteo.transport_affectations(trajet_id)""",
        """CREATE TABLE IF NOT EXISTS consulteo.transport_initialisation (
            version VARCHAR(80) PRIMARY KEY,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )""",
    ):
        connection.execute(text(ddl))
    inserted = connection.execute(text("""
        INSERT INTO consulteo.transport_initialisation(version) VALUES ('classeur21-v1')
        ON CONFLICT DO NOTHING RETURNING version
    """)).scalar_one_or_none()
    if inserted:
        # Never reinsert deleted records on reboot. Skip existing cars rather than overwriting them.
        for code, stops in INITIAL_CARS.items():
            car_id = connection.execute(text("""
                INSERT INTO consulteo.transport_cars(code) VALUES (:code)
                ON CONFLICT (code) DO NOTHING RETURNING id
            """), {"code": code}).scalar_one_or_none()
            if car_id is not None:
                connection.execute(text("""
                    INSERT INTO consulteo.transport_trajets(car_id, position, nom)
                    VALUES (:car_id, :position, :nom)
                """), [{"car_id": car_id, "position": idx, "nom": name}
                       for idx, name in enumerate(stops, 1)])

    # Preserve the imported road geometry separately from named stops. Import once:
    # existing assignments, stop IDs, order and manually maintained cars are untouched.
    geometry_inserted = connection.execute(text("""
        INSERT INTO consulteo.transport_initialisation(version) VALUES ('mymaps-kml-v1')
        ON CONFLICT DO NOTHING RETURNING version
    """)).scalar_one_or_none()
    if geometry_inserted:
        geometry = json.loads(Path(__file__).with_name("route_geometry.json").read_text(encoding="utf-8"))
        for code, points in geometry.items():
            connection.execute(text("""
                UPDATE consulteo.transport_cars SET trace=CAST(:trace AS jsonb)
                WHERE code=:code AND trace='[]'::jsonb
            """), {"code": code, "trace": json.dumps(points)})
    # NOT VALID retains pre-migration stops without coordinates, but PostgreSQL
    # enforces the constraint on every subsequent insert/update.
    connection.execute(text("""
        DO $$ BEGIN
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint
                WHERE conrelid='consulteo.transport_trajets'::regclass
                  AND conname='transport_trajets_coordinates_required'
            ) THEN
                ALTER TABLE consulteo.transport_trajets
                ADD CONSTRAINT transport_trajets_coordinates_required CHECK (
                    latitude IS NOT NULL AND longitude IS NOT NULL
                    AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180
                ) NOT VALID;
            END IF;
        END $$;
    """))


class CarInput(BaseModel):
    code: str = Field(min_length=1, max_length=80)
    immatriculation: str | None = Field(default=None, max_length=80)
    capacite: int | None = Field(default=None, ge=1, le=500)

    @field_validator("code")
    @classmethod
    def normalize_code(cls, v):
        v = " ".join(v.upper().split())
        if not v:
            raise ValueError("Le nom du car est obligatoire.")
        return v

    @field_validator("immatriculation")
    @classmethod
    def normalize_registration(cls, v):
        return v.strip().upper() or None if v is not None else None


class TrajetInput(BaseModel):
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    nom: str = Field(min_length=1, max_length=255)
    position: int | None = Field(default=None, ge=1, le=10000)

    @field_validator("nom")
    @classmethod
    def normalize_name(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("Le nom du trajet est obligatoire.")
        return v


class AffectationInput(BaseModel):
    matricule: str = Field(min_length=1, max_length=50)
    trajet_id: int = Field(gt=0)

    @field_validator("matricule")
    @classmethod
    def normalize_matricule(cls, v):
        v = v.strip().upper()
        if not v:
            raise ValueError("Le matricule est obligatoire.")
        return v


def one(db, statement, params, missing):
    row = db.execute(text(statement), params).mappings().first()
    if row is None:
        raise HTTPException(404, missing)
    return dict(row)


def write(db, statement, params, message, missing=None):
    try:
        row = db.execute(text(statement), params).mappings().first()
        if row is None and missing:
            raise HTTPException(404, missing)
        db.commit()
        return dict(row) if row else {"ok": True}
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, message) from exc


@router.get("/catalogue")
def catalogue(_=Depends(access), db: Session = Depends(get_db)):
    cars = [dict(r) for r in db.execute(text("""
        SELECT id, code, immatriculation, capacite, trace FROM consulteo.transport_cars ORDER BY code
    """)).mappings()]
    stops = [dict(r) for r in db.execute(text("""
        SELECT id, car_id, position, nom, latitude, longitude FROM consulteo.transport_trajets ORDER BY car_id, position
    """)).mappings()]
    grouped = {}
    for stop in stops:
        grouped.setdefault(stop["car_id"], []).append(stop)
    for car in cars:
        car["trajets"] = grouped.get(car["id"], [])
    return {"cars": cars}


@router.post("/cars", status_code=201)
def create_car(payload: CarInput, _=Depends(manage), db: Session = Depends(get_db)):
    return write(db, """INSERT INTO consulteo.transport_cars(code, immatriculation, capacite)
        VALUES(:code,:immatriculation,:capacite) RETURNING id,code,immatriculation,capacite""",
        payload.model_dump(), "Ce car existe déjà.")


@router.put("/cars/{car_id}")
def update_car(car_id: int, payload: CarInput, _=Depends(manage), db: Session = Depends(get_db)):
    return write(db, """UPDATE consulteo.transport_cars SET code=:code,
        immatriculation=:immatriculation, capacite=:capacite WHERE id=:id
        RETURNING id,code,immatriculation,capacite""",
        {**payload.model_dump(), "id": car_id}, "Ce code de car existe déjà.", "Car introuvable.")


@router.delete("/cars/{car_id}")
def delete_car(car_id: int, _=Depends(manage), db: Session = Depends(get_db)):
    # Explicitly refuse deletion when any stops still exist; no cascading loss.
    return write(db, "DELETE FROM consulteo.transport_cars WHERE id=:id RETURNING id",
                 {"id": car_id}, "Retirez d'abord les trajets de ce car.", "Car introuvable.")


@router.post("/cars/{car_id}/trajets", status_code=201)
def create_trajet(car_id: int, payload: TrajetInput, _=Depends(manage), db: Session = Depends(get_db)):
    one(db, "SELECT id FROM consulteo.transport_cars WHERE id=:id FOR UPDATE",
        {"id": car_id}, "Car introuvable.")
    position = payload.position
    if position is None:
        position = db.execute(text("""SELECT coalesce(max(position),0)+1
            FROM consulteo.transport_trajets WHERE car_id=:id"""), {"id": car_id}).scalar_one()
    return write(db, """INSERT INTO consulteo.transport_trajets(car_id,nom,position,latitude,longitude)
        VALUES(:car_id,:nom,:position,:latitude,:longitude) RETURNING id,car_id,nom,position,latitude,longitude""",
        {**payload.model_dump(), "car_id": car_id, "position": position},
        "Cette position est déjà utilisée dans ce car.")


@router.put("/trajets/{trajet_id}")
def update_trajet(trajet_id: int, payload: TrajetInput, _=Depends(manage), db: Session = Depends(get_db)):
    return write(db, """UPDATE consulteo.transport_trajets SET nom=:nom,
        position=coalesce(:position,position), latitude=:latitude, longitude=:longitude
        WHERE id=:id RETURNING id,car_id,nom,position,latitude,longitude""",
        {**payload.model_dump(), "id": trajet_id}, "Cette position est déjà utilisée dans ce car.",
        "Trajet introuvable.")


@router.delete("/trajets/{trajet_id}")
def delete_trajet(trajet_id: int, _=Depends(manage), db: Session = Depends(get_db)):
    return write(db, "DELETE FROM consulteo.transport_trajets WHERE id=:id RETURNING id",
        {"id": trajet_id}, "Ce trajet est affecté à un collaborateur. Modifiez son affectation avant de le supprimer.",
        "Trajet introuvable.")


ASSIGNMENT_SELECT = """SELECT a.matricule,a.nom_prenoms,a.trajet_id,a.updated_at,
    t.nom AS trajet,t.position,c.id AS car_id,c.code AS car
    FROM consulteo.transport_affectations a JOIN consulteo.transport_trajets t ON t.id=a.trajet_id
    JOIN consulteo.transport_cars c ON c.id=t.car_id"""


@router.get("/affectations")
def assignments(user=Depends(access), db: Session = Depends(get_db)):
    # Only RH can enumerate employee assignments. Other users see their own.
    if user["role"] == "rh":
        return [dict(r) for r in db.execute(text(ASSIGNMENT_SELECT + " ORDER BY a.nom_prenoms,a.matricule")).mappings()]
    matricule = db.execute(text("""SELECT upper(trim(employee_number)) FROM consulteo.app_users
        WHERE user_id=:id AND is_active IS TRUE"""), {"id": int(user["user_id"])}).scalar_one_or_none()
    if not matricule:
        return []
    count = db.execute(text("""SELECT count(*) FROM consulteo.app_users
        WHERE is_active IS TRUE AND upper(trim(employee_number))=:m"""), {"m": matricule}).scalar_one()
    if count != 1:
        return []
    return [dict(r) for r in db.execute(text(ASSIGNMENT_SELECT + " WHERE a.matricule=:m"), {"m": matricule}).mappings()]


@router.get("/collaborateurs/{matricule}")
def employee(matricule: str, _=Depends(manage), db: Session = Depends(get_db)):
    return lookup_employee(db, matricule.strip().upper())


@router.put("/affectations")
def save_assignment(payload: AffectationInput, _=Depends(manage), db: Session = Depends(get_db)):
    profile = lookup_employee(db, payload.matricule)
    return write(db, """INSERT INTO consulteo.transport_affectations(matricule,nom_prenoms,trajet_id)
        VALUES(:matricule,:nom,:trajet_id) ON CONFLICT(matricule) DO UPDATE SET
        nom_prenoms=excluded.nom_prenoms,trajet_id=excluded.trajet_id,updated_at=now()
        RETURNING matricule,trajet_id""",
        {"matricule": payload.matricule, "nom": profile["nom_prenoms"], "trajet_id": payload.trajet_id},
        "Trajet introuvable ou supprimé. Actualisez le catalogue.")


@router.delete("/affectations/{matricule}")
def delete_assignment(matricule: str, _=Depends(manage), db: Session = Depends(get_db)):
    return write(db, "DELETE FROM consulteo.transport_affectations WHERE matricule=:m RETURNING matricule",
                 {"m": matricule.strip().upper()}, "Suppression impossible.", "Affectation introuvable.")

