"""Tests for sidebar assignments and the server-side access boundaries."""
import hashlib
import hmac
import json
import os
import time
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost/test")
os.environ.setdefault("AUTH_SECRET", "unit-test-secret-not-used-in-production")
os.environ.setdefault("SWAGGER_USERNAME", "test")
os.environ.setdefault("SWAGGER_PASSWORD", "test")

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import ValidationError

from auth import (
    _encode, _SIGNING_KEY, current_user, require_module, require_role,
    require_absence_module,
)
from system.module_access import (
    ROLE_MODULES, assignment_after_update, effective_modules,
    ensure_admin_keeps_access, validate_assignment,
)
from system.schemas import UserUpdate


class ModuleAccessTests(unittest.TestCase):
    def test_existing_accounts_keep_role_defaults(self):
        for role, modules in ROLE_MODULES.items():
            self.assertEqual(effective_modules(role, None), list(modules))
        self.assertEqual(effective_modules("hro_sanction", None), ["sanction-rh", "services-rh"])

    def test_explicit_empty_selection_does_not_restore_defaults(self):
        self.assertEqual(effective_modules("rh", []), [])
        self.assertEqual(validate_assignment("rh", []), [])
        self.assertEqual(UserUpdate(allowed_modules=[]).model_dump(exclude_unset=True), {"allowed_modules": []})

    def test_reset_to_defaults_is_distinct_from_omitted_field(self):
        self.assertEqual(UserUpdate(allowed_modules=None).model_dump(exclude_unset=True), {"allowed_modules": None})
        self.assertEqual(UserUpdate().model_dump(exclude_unset=True), {})
        self.assertIsNone(assignment_after_update("rh", ["services-rh"], {"allowed_modules": None}))

    def test_selecting_module_never_grants_incompatible_role(self):
        with self.assertRaises(HTTPException) as outcome:
            validate_assignment("collaborateur", ["administration"])
        self.assertEqual(outcome.exception.status_code, 422)
        self.assertEqual(effective_modules("collaborateur", ["administration", "services-rh"]), ["services-rh"])
        with self.assertRaises(ValidationError):
            UserUpdate(allowed_modules=["unknown"])

    def test_role_change_prunes_old_custom_modules_without_new_grants(self):
        self.assertEqual(assignment_after_update("qvct", ["consultation", "services-rh"], {}), ["services-rh"])
        self.assertEqual(assignment_after_update("qvct", ["sanction-rh"], {}), [])
        self.assertIsNone(assignment_after_update("qvct", None, {}))

    def test_self_admin_lockout_prevention(self):
        with self.assertRaises(HTTPException) as outcome:
            ensure_admin_keeps_access(1, 1, "rh", ["services-rh"])
        self.assertEqual(outcome.exception.status_code, 409)
        ensure_admin_keeps_access(1, 1, "rh", None)
        ensure_admin_keeps_access(1, 2, "rh", [])

    def test_module_api_is_denied_even_if_role_would_have_access(self):
        user = {"role": "rh", "modules": ["services-rh"]}
        with self.assertRaises(HTTPException) as outcome:
            require_module("consultation")(user=user)
        self.assertEqual(outcome.exception.status_code, 403)
        with self.assertRaises(HTTPException) as outcome:
            require_role("rh", module="administration")(user=user)
        self.assertEqual(outcome.exception.status_code, 403)
        self.assertIs(require_module("services-rh")(user=user), user)

    def test_role_action_guard_is_not_bypassed_by_a_module(self):
        user = {"role": "collaborateur", "modules": ["services-rh"]}
        with self.assertRaises(HTTPException) as outcome:
            require_role("rh", module="services-rh")(user=user)
        self.assertEqual(outcome.exception.status_code, 403)

    def test_absence_modules_are_independently_guarded(self):
        user = {"role": "rh", "modules": ["arret-maladie"]}
        self.assertIs(require_absence_module("arret-maladie", user), user)
        with self.assertRaises(HTTPException) as outcome:
            require_absence_module("conge-maternite", user)
        self.assertEqual(outcome.exception.status_code, 403)

    def test_permission_updates_are_read_from_db_on_existing_token(self):
        user = SimpleNamespace(user_id=7, username="test", is_active=True,
                               password_changed_at=None, role_id=1,
                               allowed_modules=["services-rh", "consultation"])
        role = SimpleNamespace(code="rh")
        db = MagicMock()

        def query_user(*args):
            result = MagicMock()
            result.filter.return_value.first.return_value = user if db.query.call_count % 2 else role
            return result

        db.query.side_effect = query_user
        payload = _encode(json.dumps({
            "user_id": 7, "expires": int(time.time()) + 60, "password_version": None,
        }).encode())
        signature = _encode(hmac.new(_SIGNING_KEY, payload.encode("ascii"), hashlib.sha256).digest())
        credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=payload + "." + signature)
        request = SimpleNamespace(state=SimpleNamespace())
        first = current_user(request, credentials, db)
        self.assertIn("consultation", first["modules"])
        user.allowed_modules = ["services-rh"]
        second = current_user(request, credentials, db)
        self.assertEqual(second["modules"], ["services-rh"])
        with self.assertRaises(HTTPException):
            require_module("consultation")(user=second)


if __name__ == "__main__":
    unittest.main()
