"""Explicit, non-destructive relocation of Consulteo's legacy PostgreSQL objects.

The application never falls back to public tables: an existing installation must
run the migration while its backend is stopped. Fresh installations create
their tables directly in the dedicated schema.
"""
import argparse
from pathlib import Path

from sqlalchemy import text


SCHEMA = "consulteo"
# (source schema, source name, destination name, expected object type)
PUBLIC_TABLES = (
    "rdvostie", "ostie_presence", "blocked_slots",
    "cantine", "cantine_settings", "cantine_meals_available",
    "cantine_addition_snapshots", "cantine_mail_actions",
    "hospitalisations", "rh_absences",
    "app_roles", "app_users", "audit_logs", "rh_information",
    "rh_service_requests",
)
SANCTION_TABLES = (
    "dossiers", "demex", "decisions", "historique", "jours_feries", "suivi_etapes",
)
SANCTION_VIEWS = ("v_suivi_dossiers", "v_kpi_sanctions")
RELATIONS = (
    tuple(("public", name, name, "table") for name in PUBLIC_TABLES)
    + tuple(("sanction_rh", name, f"sanction_{name}", "table") for name in SANCTION_TABLES)
    + tuple(("sanction_rh", name, name, "view") for name in SANCTION_VIEWS)
)
MIGRATION_FILE = Path(__file__).with_name("migrations") / "001_consulteo_schema.sql"


def catalog(connection):
    return {
        (namespace, relation): kind
        for namespace, relation, kind in connection.execute(text("""
            SELECT n.nspname::text, c.relname::text, c.relkind::text
            FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname IN ('public','sanction_rh','consulteo')
               OR n.nspname = pg_catalog.current_schema()
        """))
    }


def migration_plan(objects):
    """No data is read. A duplicate is a blocker, never an instruction to merge."""
    plan = []
    for source_schema, source_name, target_name, object_type in RELATIONS:
        source = (source_schema, source_name)
        target = (SCHEMA, target_name)
        allowed_kinds = ("r", "p") if object_type == "table" else ("v",)
        if source_schema == "sanction_rh" and source_name != target_name and (SCHEMA, source_name) in objects:
            # A previous manual move without the prefix may contain real data.
            # Never initialize an empty prefixed table alongside it.
            state = "CONFLIT_NOM"
        elif source in objects and target in objects:
            state = "CONFLIT"
        elif source in objects:
            state = "DEPLACER" if objects[source] in allowed_kinds else "CONFLIT_TYPE"
        elif target in objects:
            state = "DEJA_MIGRE" if objects[target] in allowed_kinds else "CONFLIT_TYPE"
        else:
            state = "ABSENT"
        plan.append((f"{source_schema}.{source_name}", f"{SCHEMA}.{target_name}", state))
    return plan


def assert_default_schema_supported(connection, objects):
    # Old ORM used an unqualified search path. Never silently initialize empty
    # tables if that connection previously resolved a different default schema.
    current = connection.execute(text("SELECT pg_catalog.current_schema()")).scalar_one()
    if current and current not in ("public", SCHEMA, "sanction_rh"):
        unexpected = [f"{current}.{name}" for name in PUBLIC_TABLES if (current, name) in objects]
        if unexpected:
            raise RuntimeError(
                "Tables historiques possibles hors public : " + ", ".join(unexpected)
                + ". Vérifiez le schéma source avant toute migration."
            )


def ensure_consulteo_schema(connection):
    """Call before ORM create_all; do not migrate implicitly on app startup."""
    # Serialize initial creation with the explicit migration.
    connection.execute(text("SELECT pg_catalog.pg_advisory_xact_lock(1798027, 1)"))
    objects = catalog(connection)
    assert_default_schema_supported(connection, objects)
    pending = [
        f"{old} -> {new} ({state})"
        for old, new, state in migration_plan(objects)
        if state not in ("ABSENT", "DEJA_MIGRE")
    ]
    if pending:
        raise RuntimeError(
            "Migration Consulteo nécessaire avant le démarrage. "
            "Arrêtez l'ancien backend, sauvegardez la base puis lancez "
            "python -m schema_migration (diagnostic), puis --apply après vérification. "
            "Objets concernés : " + "; ".join(pending)
        )
    exists = connection.execute(text(
        "SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='consulteo')"
    )).scalar_one()
    if not exists:
        connection.execute(text("CREATE SCHEMA consulteo"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true",
                        help="Déplace les objets autorisés dans une transaction (après sauvegarde et arrêt).")
    args = parser.parse_args()
    from database import engine

    with engine.begin() as connection:
        objects = catalog(connection)
        assert_default_schema_supported(connection, objects)
        plan = migration_plan(objects)
        print("Base :", engine.url.database)
        for old, new, state in plan:
            print(f"{state:14s} {old} -> {new}")
        if any(state.startswith("CONFLIT") for _, _, state in plan):
            raise SystemExit("Conflit : aucune table n'a été modifiée. Résolvez les doublons/types manuellement.")
        if not args.apply:
            print("Diagnostic uniquement. Aucune modification. Ajoutez --apply pour migrer.")
            return
        # Same single PostgreSQL DO statement used in pgAdmin. text() lets
        # SQLAlchemy escape percent characters for psycopg's pyformat dialect.
        connection.execute(text(MIGRATION_FILE.read_text(encoding="utf-8")))
        ensure_consulteo_schema(connection)
    print("Migration terminée. public.base n'a pas été modifiée.")


if __name__ == "__main__":
    main()
