import unittest
from unittest.mock import MagicMock
from system.notifications import sidebar_counts

class SidebarNotificationTests(unittest.TestCase):
    def test_rh_counts_only_actionable_authorized_modules(self):
        db=MagicMock()
        db.execute.return_value.scalar_one.side_effect=[2,5,3,1]
        result=sidebar_counts(db,{"role":"rh","modules":["sanction-rh","cantine","consultation","administration","transport"]})
        self.assertEqual(result,{"sanction-rh":2,"cantine":5,"consultation":3,"administration":1})
        queries=[str(c.args[0]) for c in db.execute.call_args_list]
        self.assertIn("Demande créée",queries[0])
        self.assertIn("completed_at IS NULL",queries[1])
        self.assertIn("validation IS FALSE",queries[1])
        self.assertIn("validation_rh IS FALSE",queries[2])
        self.assertIn("last_login_at IS NULL",queries[3])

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
