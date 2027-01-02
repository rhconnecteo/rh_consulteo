import unittest
from unittest.mock import MagicMock, patch
from datetime import date, datetime
from system.notifications import sidebar_counts

class SidebarNotificationTests(unittest.TestCase):
    def test_rh_counts_only_actionable_authorized_modules(self):
        db=MagicMock()
        db.execute.return_value.scalar_one.side_effect=[2,5,3,1]
        with patch("system.notifications.local_now",return_value=datetime(2027,1,2,9)):
            result=sidebar_counts(db,{"role":"rh","modules":["sanction-rh","cantine","consultation","administration","transport"]})
        self.assertEqual(result,{"sanction-rh":2,"cantine":5,"consultation":3,"administration":1})
        queries=[str(c.args[0]) for c in db.execute.call_args_list]
        self.assertIn("Demande créée",queries[0])
        self.assertIn("completed_at IS NULL",queries[1])
        self.assertIn("validation IS FALSE",queries[1])
        self.assertIn("validation_rh IS FALSE",queries[2])
        self.assertIn("last_login_at IS NULL",queries[3])
        self.assertIn("date_reception_rh IS NULL",queries[0])
        self.assertEqual(db.execute.call_args_list[1].args[1],{"week_start":date(2026,12,28),"week_end":date(2027,1,4)})
        self.assertEqual(db.execute.call_args_list[2].args[1],{"start_today":datetime(2027,1,2),"end_today":datetime(2027,1,3)})
        self.assertIn("COALESCE(validation_date,rdv_manager)",queries[2])

    def test_hro_and_other_service_roles_are_scoped(self):
        for role,kind in (("hro_sanction","attestation"),("qvct","fiche_paie"),("hrbp","mvola")):
            db=MagicMock()
            db.execute.return_value.scalar_one.return_value=4
            self.assertEqual(sidebar_counts(db,{"role":role,"modules":["services-rh"]}),{"services-rh":4})
            self.assertEqual(db.execute.call_args.args[1],{"kind":kind})

    def test_manager_and_collaborator_cannot_get_staff_counts(self):
        for role in ("production","support","collaborateur"):
            db=MagicMock()
            self.assertEqual(sidebar_counts(db,{"role":role,"modules":["sanction-rh","cantine","consultation","services-rh","administration"]}),{})
            db.execute.assert_not_called()

    def test_module_assignment_overrides_role(self):
        db=MagicMock()
        self.assertEqual(sidebar_counts(db,{"role":"rh","modules":[]}),{})
        db.execute.assert_not_called()
