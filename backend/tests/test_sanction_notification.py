"""Regressions for the notification deadline before and after saving a decision."""
import os
import unittest
from datetime import date, datetime, time
from unittest.mock import MagicMock, patch

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost/test")
os.environ.setdefault("AUTH_SECRET", "unit-test-secret-not-used-in-production")
os.environ.setdefault("SWAGGER_USERNAME", "test")
os.environ.setdefault("SWAGGER_PASSWORD", "test")

from sanction_rh import router as sanctions


class NotificationDeadlineTests(unittest.TestCase):
    def suivi(self, decision=None, actual_epl=None, holidays=None):
        row = {
            "date_demande": datetime(2026, 12, 21, 8, tzinfo=sanctions.TZ),
            "date_reception_rh": None,
            "date_reelle_demex": None,
            "date_reception_reponse_demex": None,
            "date_convocation_epl": None,
            "date_reelle_epl": actual_epl,
            "date_notification_degre": None,
            "date_notification_finale": None,
            "date_cloture": None,
            "decision": decision,
        }
        db = MagicMock()
        db.execute.return_value.mappings.return_value.first.side_effect = [row, None]
        with patch.object(sanctions, "holidays_for", return_value=holidays or set()):
            return sanctions.suivi_form(db, 1)

    def test_direct_preview_is_available_before_decision_is_saved(self):
        result = self.suivi(holidays={date(2026, 12, 25)})
        self.assertEqual(result["echeance_notification_degre"],
                         datetime.combine(date(2026, 12, 30), time.max, sanctions.TZ))
        self.assertIsNone(result["echeance_notification"])
        self.assertEqual(result["jours_feries"], ["2026-12-25"])
        self.assertNotIn("Notification de la sanction", [k["libelle"] for k in result["kpis"]])

    def test_both_direct_degrees_use_same_j_plus_six_deadline(self):
        for decision in ("Sanction 1er degré", "Sanction 2e degré"):
            with self.subTest(decision=decision):
                result = self.suivi(decision)
                self.assertEqual(result["echeance_notification"], result["echeance_notification_degre"])
                self.assertEqual(result["echeance_notification"].date(), date(2026, 12, 29))
                self.assertEqual(result["kpis"][-1]["echeance"], result["echeance_notification"])

    def test_epl_notification_remains_three_working_days_from_actual_epl(self):
        result = self.suivi("Procédure EPL",
                            datetime(2026, 12, 18, 15, 30, tzinfo=sanctions.TZ),
                            {date(2026, 12, 21)})
        self.assertEqual(result["echeance_notification"],
                         datetime.combine(date(2026, 12, 24), time.max, sanctions.TZ))
        self.assertIsNone(self.suivi("Procédure EPL")["echeance_notification"])
        self.assertIsNone(self.suivi("Sans sanction")["echeance_notification"])
