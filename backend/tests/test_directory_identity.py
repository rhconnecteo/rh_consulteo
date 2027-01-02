import unittest
from fastapi import HTTPException
from system.directory import role_from_level, allowed_target
from system.module_access import directory_modules, effective_modules

class DirectoryIdentityTests(unittest.TestCase):
    def test_roles(self):
        for level,role in [(" CSA ","collaborateur"),("CSA\u200b","collaborateur"),("\ufeffCSA\u00a0","collaborateur"),("ＣＳＡ","collaborateur"),("SUPPORT\u200b COMETE","support"),("Support","support"),("Support  Comete","support"),("COMEX","support"),("SUPERVISEUR","production")]:
            self.assertEqual(role_from_level(level),role)
        with self.assertRaises(HTTPException):
            role_from_level("")

    def test_team_boundaries(self):
        manager={"matricule":"CN1","niveau":"MANAGER","client":" Appel entrant YAS "}
        self.assertTrue(allowed_target(manager,{"matricule":"CN2","niveau":"CSA\u200b","client":"appel entrant yas","matricule_superieur":"CN9"}))
        self.assertFalse(allowed_target(manager,{"matricule":"CN3","niveau":"CSA","client":"Mvola"}))
        self.assertFalse(allowed_target(manager,{"matricule":"CN4","niveau":"MANAGER","client":"Appel entrant YAS"}))
        self.assertTrue(allowed_target(manager,{"matricule":"CN4","niveau":"MANAGER","matricule_superieur":"CN1"}))
        self.assertFalse(allowed_target(manager,{"matricule":"CN1","niveau":"MANAGER"}))
        self.assertFalse(allowed_target({"matricule":"CN1","niveau":"MANAGER","client":""},{"matricule":"CN2","niveau":"CSA","client":""}))
        self.assertFalse(allowed_target({"matricule":"CN2","niveau":"CSA"},{"matricule":"CN1","niveau":"MANAGER","matricule_superieur":"CN2"}))

    def test_module_boundaries(self):
        self.assertIn("mon-espace",directory_modules("collaborateur",None))
        self.assertNotIn("mon-equipe",directory_modules("collaborateur",None))
        self.assertNotIn("sanction-rh",directory_modules("collaborateur",None))
        self.assertIn("mon-equipe",directory_modules("production",None))
        self.assertNotIn("cantine",directory_modules("production",None))
        self.assertNotIn("transport",directory_modules("production",None))
        self.assertIn("administration",effective_modules("rh",None))
        self.assertIn("sanction-rh",effective_modules("hro_sanction",None))
