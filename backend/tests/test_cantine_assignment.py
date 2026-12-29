"""Regression tests for assigning a meal to an incomplete Cantine day."""
import os
import unittest
from datetime import date
from unittest.mock import patch

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost/test")

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from cantine import crud
from cantine.models import Cantine, CantineMealPool, CantineMailAction
from cantine.schemas import CantineAssignment
from schema_migration import SCHEMA


class CantineAssignmentTests(unittest.TestCase):
    def setUp(self):
        self.day = date(2026, 12, 29)
        self.engine = create_engine(
            "sqlite://",
            execution_options={"schema_translate_map": {SCHEMA: None}},
        )
        for model in (Cantine, CantineMealPool, CantineMailAction):
            model.__table__.create(self.engine)
        self.db = Session(self.engine)
        self.clock = patch.object(crud, "_today_in_madagascar", return_value=self.day)
        self.clock.start()
        self.addCleanup(self.clock.stop)
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db.close)

    def prepare(self, planning, choice, attribution=None, rajout=False, validation=False):
        recipient = Cantine(
            matricule="CN00002", date=self.day, nom_prenom="Test",
            planning=planning, choix=choice, attribution=attribution,
            rajout=rajout, validation=validation,
        )
        pool = CantineMealPool(source_matricule="CN00001", date=self.day, repas="Poulet")
        self.db.add_all([recipient, pool])
        self.db.commit()
        return recipient, pool

    def assign(self, pool):
        return crud.assign_meal(
            self.db, pool,
            CantineAssignment(matricule="CN00002", nom_prenom="Test"),
            requester="rh-test",
        )

    def test_leave_with_existing_choice_can_receive_meal(self):
        recipient, pool = self.prepare("CONGE", "Poisson")
        result = self.assign(pool)
        self.assertEqual(result.choix, "Poisson")
        self.assertEqual(result.attribution, "Poulet")
        self.assertEqual(result.planning, "CONGE")
        self.assertEqual(result.attribution_source_matricule, "CN00001")
        self.assertTrue(result.validation)
        self.assertEqual(self.db.query(CantineMealPool).count(), 0)
        action = self.db.query(CantineMailAction).one()
        self.assertEqual(action.repas, "Poulet")
        self.assertEqual(action.action_type, "attribution")

    def test_off_with_choice_can_receive_meal(self):
        _, pool = self.prepare("OFF", "Poisson")
        self.assertEqual(self.assign(pool).attribution, "Poulet")

    def test_working_with_choice_cannot_receive_second_meal(self):
        _, pool = self.prepare("08:00", "Poisson")
        with self.assertRaises(ValueError):
            self.assign(pool)
        self.assertEqual(self.db.query(CantineMealPool).count(), 1)

    def test_existing_assignment_cannot_receive_second_meal(self):
        _, pool = self.prepare("CONGE", "Poisson", attribution="Riz")
        with self.assertRaises(ValueError):
            self.assign(pool)

    def test_pending_addition_is_blocked(self):
        _, pool = self.prepare("CONGE", "Poisson", rajout=True)
        with self.assertRaisesRegex(ValueError, "validation RH"):
            self.assign(pool)

    def test_approved_default_addition_is_blocked(self):
        _, pool = self.prepare(None, None, rajout=True, validation=True)
        with self.assertRaises(ValueError):
            self.assign(pool)

    def test_planned_without_choice_is_eligible(self):
        _, pool = self.prepare("08:00", "AUCUN CHOIX")
        self.assertEqual(self.assign(pool).attribution, "Poulet")
