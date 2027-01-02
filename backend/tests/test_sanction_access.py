"""Read-only RH visibility without broadening manager or mutation rights."""
from datetime import datetime, timedelta, timezone
import os
import unittest
from unittest.mock import MagicMock, patch

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost/test")
os.environ.setdefault("AUTH_SECRET", "unit-test-secret-not-used-in-production")
os.environ.setdefault("SWAGGER_USERNAME", "test")
os.environ.setdefault("SWAGGER_PASSWORD", "test")

from fastapi import HTTPException
from sanction_rh import router as sanctions
from system.module_access import effective_modules


def user(role, uid=10):
    return {"role": role, "user_id": str(uid), "username": "test",
            "modules": effective_modules(role, None)}


class SanctionAccessTests(unittest.TestCase):
    def test_unqualified_fault_closes_without_decision_or_notification(self):
        db = MagicMock()
        db.execute.return_value.mappings.return_value.first.return_value = {
            "date_cloture": None, "date_reception_rh": True, "statut_actuel": "Analyse de la réponse"
        }
        actual = datetime(2026, 1, 1, tzinfo=timezone.utc)
        payload = sanctions.SuiviForm(reception_demande=True, date_reelle_demex=actual,
            date_reception_reponse_demex=actual, analyse_reponse="Aucune faute",
            faute_qualifiee=False)
        with patch.object(sanctions, "suivi_form", side_effect=[{},
                {"echeance_remise_demex": None, "echeance_reponse_demex": None,
                 "echeance_epl": None, "echeance_notification": None}]), patch.object(sanctions,"history"):
            sanctions.save_suivi(21, payload, user("hro_sanction"), db)
        update = next(c.args[1] for c in db.execute.call_args_list if "UPDATE consulteo.sanction_dossiers SET" in str(c.args[0]))
        self.assertEqual(update["s"], "Dossier clôturé")
        self.assertTrue(update["cloturer"])
        self.assertEqual(update["decision"], "Sans sanction")
        for key in ("type_sanction", "date_notification_degre", "date_notification_finale", "date_convocation_epl"):
            self.assertIsNone(update[key])
        db.commit.assert_called_once()

    def test_notification_closes_direct_and_epl_without_manual_flag(self):
        actual = datetime(2026, 1, 1, tzinfo=timezone.utc)
        common = dict(reception_demande=True, date_reelle_demex=actual,
                      date_reception_reponse_demex=actual, analyse_reponse="Faute qualifiée",
                      faute_qualifiee=True)
        for decision, fields in (
            ("Sanction 1er degré", dict(type_sanction="Blâme", date_notification_degre=actual)),
            ("Sanction 2e degré", dict(type_sanction="Mise à pied", date_notification_degre=actual,
                 date_debut_mise_a_pied=actual.date(), date_fin_mise_a_pied=actual.date())),
            ("Procédure EPL", dict(resultat_epl="Licenciement avec préavis", date_convocation_epl=actual,
                 date_reelle_epl=actual, date_notification_finale=actual)),
            ("Procédure EPL", dict(resultat_epl="Mise à pied", date_convocation_epl=actual,
                 date_reelle_epl=actual, date_notification_finale=actual,
                 date_debut_mise_a_pied=actual.date(), date_fin_mise_a_pied=actual.date())),
        ):
            with self.subTest(decision=decision, fields=fields):
                db = MagicMock()
                db.execute.return_value.mappings.return_value.first.return_value = {
                    "date_cloture": None, "date_reception_rh": True, "statut_actuel": "EPL réalisé"
                }
                payload = sanctions.SuiviForm(**common, decision=decision, **fields)
                self.assertFalse(payload.cloturer)
                with patch.object(sanctions, "suivi_form", side_effect=[{},
                        {"echeance_remise_demex": None, "echeance_reponse_demex": None,
                         "echeance_epl": None, "echeance_notification": None}]), patch.object(sanctions,"history"):
                    sanctions.save_suivi(21, payload, user("hro_sanction"), db)
                update = next(c.args[1] for c in db.execute.call_args_list if "UPDATE consulteo.sanction_dossiers SET" in str(c.args[0]))
                self.assertTrue(update["cloturer"])
                self.assertEqual(update["s"], "Dossier clôturé")
                db.commit.assert_called_once()

    def test_epl_without_notification_remains_open_and_suspension_requires_period(self):
        actual = datetime(2026, 1, 1, tzinfo=timezone.utc)
        common = dict(reception_demande=True, date_reelle_demex=actual,
                      date_reception_reponse_demex=actual, analyse_reponse="Faute qualifiée",
                      faute_qualifiee=True, decision="Procédure EPL", date_convocation_epl=actual,
                      date_reelle_epl=actual, resultat_epl="Mise à pied")
        db = MagicMock()
        db.execute.return_value.mappings.return_value.first.return_value = {
            "date_cloture": None, "date_reception_rh": True, "statut_actuel": "EPL réalisé"
        }
        with patch.object(sanctions, "suivi_form", side_effect=[{},
                {"echeance_remise_demex": None, "echeance_reponse_demex": None,
                 "echeance_epl": None, "echeance_notification": None}]), patch.object(sanctions,"history"):
            sanctions.save_suivi(21, sanctions.SuiviForm(**common), user("hro_sanction"), db)
        update = next(c.args[1] for c in db.execute.call_args_list if "UPDATE consulteo.sanction_dossiers SET" in str(c.args[0]))
        self.assertFalse(update["cloturer"])
        db.reset_mock()
        with patch.object(sanctions, "suivi_form", return_value={}):
            with self.assertRaises(HTTPException) as error:
                sanctions.save_suivi(21, sanctions.SuiviForm(**common, date_notification_finale=actual),
                                     user("hro_sanction"), db)
        self.assertEqual(error.exception.status_code,422)
        db.commit.assert_not_called()

    def test_future_epl_convocation_allowed_but_future_actual_event_rejected(self):
        actual = datetime(2026, 1, 1, tzinfo=timezone.utc)
        future = datetime.now(timezone.utc) + timedelta(days=7)
        common = dict(reception_demande=True, date_reelle_demex=actual,
                      date_reception_reponse_demex=actual, analyse_reponse="Faute qualifiée",
                      faute_qualifiee=True, decision="Procédure EPL")
        for convocation in (datetime(2026, 1, 8, tzinfo=timezone.utc), future):
            db = MagicMock()
            db.execute.return_value.mappings.return_value.first.return_value = {
                "date_cloture": None, "date_reception_rh": True, "statut_actuel": "En attente de décision"
            }
            with patch.object(sanctions, "suivi_form", side_effect=[{},
                    {"echeance_remise_demex": None, "echeance_reponse_demex": None,
                     "echeance_epl": None, "echeance_notification": None}]), patch.object(sanctions,"history"):
                sanctions.save_suivi(21, sanctions.SuiviForm(**common,date_convocation_epl=convocation),
                                     user("hro_sanction"),db)
            update = next(c.args[1] for c in db.execute.call_args_list if "UPDATE consulteo.sanction_dossiers SET" in str(c.args[0]))
            self.assertEqual(update["s"],"Convocation EPL")
            self.assertFalse(update["cloturer"])
            db.commit.assert_called_once()
        db.reset_mock()
        with patch.object(sanctions,"suivi_form",return_value={}):
            with self.assertRaises(HTTPException) as failure:
                sanctions.save_suivi(21, sanctions.SuiviForm(**common,date_convocation_epl=future,
                    date_reelle_epl=future+timedelta(days=1),resultat_epl="Mise à pied"),user("hro_sanction"),db)
        self.assertEqual(failure.exception.status_code,422)
        self.assertIn("EPL réalisé",failure.exception.detail)
        db.commit.assert_not_called()

    def test_rh_list_includes_dossiers_from_other_requesters(self):
        db = MagicMock()
        db.execute.return_value.mappings.return_value = [{"id": 21}, {"id": 22}]
        self.assertEqual(sanctions.dossiers(sanctions.access(user=user("rh")), db), [{"id": 21}, {"id": 22}])
        self.assertNotIn("WHERE demandeur_id=:uid", str(db.execute.call_args.args[0]))
        sanctions.dossiers(sanctions.access(user=user("hro_sanction")), db)
        self.assertNotIn("WHERE demandeur_id=:uid", str(db.execute.call_args.args[0]))
        for role in ("production", "support"):
            sanctions.dossiers(sanctions.access(user=user(role)), db)
            self.assertIn("WHERE demandeur_id=:uid", str(db.execute.call_args.args[0]))

    def test_read_details_and_history_for_rh_but_not_unrelated_manager(self):
        db = MagicMock()
        db.execute.return_value.scalar_one_or_none.return_value = 42
        db.execute.return_value.mappings.return_value = [{"id": 21, "commentaire": "test"}]
        self.assertEqual(sanctions.timeline(21, user("rh"), db)[0]["commentaire"], "test")
        with patch.object(sanctions, "suivi_form", return_value={"id": 21}) as read:
            self.assertEqual(sanctions.read_suivi(21, user("rh"), db), {"id": 21})
            read.assert_called_once_with(db, 21)
        for endpoint in (sanctions.timeline, sanctions.read_suivi):
            with self.assertRaises(HTTPException) as error:
                endpoint(21, user("production"), db)
            self.assertEqual(error.exception.status_code, 404)
        db.execute.return_value.scalar_one_or_none.return_value = 10
        with patch.object(sanctions, "suivi_form", return_value={"id": 21}):
            self.assertEqual(sanctions.read_suivi(21, user("production"), db), {"id":21})

    def test_steps_are_readable_by_rh_and_only_owner_manager(self):
        db = MagicMock()
        db.execute.return_value.mappings.return_value.first.return_value = {"demandeur_id":42,"procedure_code":"cdi12"}
        self.assertEqual(sanctions.get_steps(21,user("rh"),db)["procedure"], "cdi12")
        with self.assertRaises(HTTPException) as error:
            sanctions.get_steps(21,user("support"),db)
        self.assertEqual(error.exception.status_code,404)

    def test_rh_can_only_read_and_module_permission_is_required(self):
        for role in ("rh","hro_sanction","production","support"):
            self.assertEqual(sanctions.access(user=user(role))["role"],role)
        self.assertEqual(sanctions.overview_access(user=user("rh"))["role"],"rh")
        for guard in (sanctions.rh,sanctions.create_access):
            with self.assertRaises(HTTPException) as error:
                guard(user=user("rh"))
            self.assertEqual(error.exception.status_code,403)
        for role in ("production","support","hro_sanction"):
            self.assertEqual(sanctions.create_access(user=user(role))["role"],role)
        self.assertEqual(sanctions.rh(user=user("hro_sanction"))["role"],"hro_sanction")
        for role in ("rh","hro_sanction","production","support"):
            with self.assertRaises(HTTPException) as denied:
                sanctions.access(user={**user(role),"modules":[]})
            self.assertEqual(denied.exception.status_code,403)
        # Verify the actual routes are wired to their specific write guard.
        for route in sanctions.router.routes:
            if "POST" in route.methods or "PUT" in route.methods:
                guards = {d.call for d in route.dependant.dependencies}
                expected = sanctions.create_access if route.path == "/sanction-rh/dossiers" and "POST" in route.methods else sanctions.rh
                self.assertIn(expected,guards)


if __name__ == "__main__":
    unittest.main()
