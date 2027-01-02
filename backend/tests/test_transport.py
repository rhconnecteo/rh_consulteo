"""Transport catalogue, access and persistence regression tests."""
import os
import unittest
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost/test")
os.environ.setdefault("AUTH_SECRET", "unit-test-secret-not-used-in-production")
os.environ.setdefault("SWAGGER_USERNAME", "test")
os.environ.setdefault("SWAGGER_PASSWORD", "test")

from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from transport import router as tr
from system.module_access import effective_modules


class TransportUnitTests(unittest.TestCase):
    def test_initial_catalogue_matches_workbook(self):
        self.assertEqual(len(tr.INITIAL_CARS), 11)
        self.assertEqual(sum(map(len, tr.INITIAL_CARS.values())), 105)
        self.assertEqual(tr.INITIAL_CARS["CAR 2"].count("Ambatomaro"), 2)

    def test_access(self):
        for role in ("rh", "production", "support", "collaborateur"):
            user = {"role": role, "modules": effective_modules(role, None)}
            self.assertIs(tr.access(user=user), user)
            if role == "rh":
                self.assertIs(tr.manage(user=user), user)
            else:
                with self.assertRaises(HTTPException) as error:
                    tr.manage(user=user)
                self.assertEqual(error.exception.status_code, 403)
        with self.assertRaises(HTTPException):
            tr.access(user={"role": "rh", "modules": []})


@unittest.skipUnless(os.environ.get("CONSULTEO_SCHEMA_TEST_URL"), "PostgreSQL de test non configuré")
class TransportDatabaseTests(unittest.TestCase):
    def setUp(self):
        url = make_url(os.environ["CONSULTEO_SCHEMA_TEST_URL"])
        self.assertEqual(url.database, "consulteo_schema_test")
        engine = create_engine(url.set(drivername="postgresql+psycopg"))
        conn = engine.connect()
        tx = conn.begin()
        self.addCleanup(engine.dispose)
        self.addCleanup(conn.close)
        self.addCleanup(tx.rollback)
        conn.execute(text("CREATE SCHEMA consulteo"))
        self.conn = conn
        tr.init_transport(conn)
        self.db = Session(conn, join_transaction_mode="create_savepoint")
        self.addCleanup(self.db.close)
        self.rh = {"role": "rh", "user_id": "1"}

    def test_seed_is_idempotent_and_deleted_stop_stays_deleted(self):
        cars = tr.catalogue(None, self.db)["cars"]
        self.assertEqual(len(cars), 11)
        self.assertEqual(sum(len(c["trajets"]) for c in cars), 105)
        car = next(c for c in cars if c["code"] == "CAR 9")
        tr.delete_trajet(car["trajets"][0]["id"], None, self.db)
        tr.init_transport(self.conn)
        self.assertEqual(sum(len(c["trajets"]) for c in tr.catalogue(None, self.db)["cars"]), 104)

    def test_crud_assignment_and_protected_deletion(self):
        car = tr.create_car(tr.CarInput(code=" car test "), None, self.db)
        stop = tr.create_trajet(car["id"], tr.TrajetInput(nom="Arrêt test"), None, self.db)
        self.assertEqual(stop["position"], 1)
        with patch.object(tr, "lookup_employee", return_value={"nom_prenoms": "Test Collaborateur"}):
            tr.save_assignment(tr.AffectationInput(matricule=" cn00001 ", trajet_id=stop["id"]), None, self.db)
        rows = tr.assignments(self.rh, self.db)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["car"], "CAR TEST")
        with self.assertRaises(HTTPException) as error:
            tr.delete_trajet(stop["id"], None, self.db)
        self.assertEqual(error.exception.status_code, 409)
        tr.delete_assignment("CN00001", None, self.db)
        tr.delete_trajet(stop["id"], None, self.db)
        tr.delete_car(car["id"], None, self.db)
        self.assertEqual(tr.assignments(self.rh, self.db), [])

    def test_non_rh_reads_only_own_assignment(self):
        self.conn.execute(text("""CREATE TABLE consulteo.app_users(
            user_id BIGINT PRIMARY KEY, employee_number TEXT, is_active BOOLEAN)"""))
        self.conn.execute(text("""INSERT INTO consulteo.app_users VALUES
            (1,'CN00001',true),(2,'CN00002',true)"""))
        stop = tr.catalogue(None, self.db)["cars"][0]["trajets"][0]
        with patch.object(tr, "lookup_employee", return_value={"nom_prenoms": "Test"}):
            for matricule in ("CN00001", "CN00002"):
                tr.save_assignment(tr.AffectationInput(matricule=matricule, trajet_id=stop["id"]), None, self.db)
        rows = tr.assignments({"role":"collaborateur", "user_id":"1"}, self.db)
        self.assertEqual([r["matricule"] for r in rows], ["CN00001"])
        self.assertEqual(tr.assignments({"role":"collaborateur", "user_id":"99"}, self.db), [])
