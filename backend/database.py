import os
from pathlib import Path
from sqlalchemy import MetaData, create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from dotenv import load_dotenv
from schema_migration import SCHEMA

# Charge le .env situé dans le même dossier que database.py
load_dotenv(Path(__file__).with_name(".env"))

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError(
        "DATABASE_URL introuvable. Vérifie que le fichier .env existe "
        "dans le dossier backend/ et contient la variable DATABASE_URL."
    )

database_url = make_url(DATABASE_URL)
if database_url.drivername == "postgresql":
    database_url = database_url.set(drivername="postgresql+psycopg")
db_host = os.getenv("DB_HOST")
db_port = os.getenv("DB_PORT")
if db_host or db_port:
    database_url = database_url.set(
        host=db_host or database_url.host,
        port=int(db_port) if db_port else database_url.port,
    )

engine = create_engine(
    database_url,
    connect_args={"client_encoding": "utf8"},  # évite UnicodeDecodeError 0xe9
    pool_pre_ping=True,                        # reconnecte si la connexion est morte
    echo=False,                                # mets True pour voir les requêtes SQL
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    metadata = MetaData(schema=SCHEMA)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()