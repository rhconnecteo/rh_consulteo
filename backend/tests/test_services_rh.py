"""Unit tests for the HR service routing and access boundaries."""
import asyncio
import base64
import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

# No database connection is made by these tests.
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost/test")
os.environ.setdefault("AUTH_SECRET", "unit-test-secret-not-used-in-production")
os.environ.setdefault("SWAGGER_USERNAME", "test")
os.environ.setdefault("SWAGGER_PASSWORD", "test")

from fastapi import HTTPException
from services_rh import router as services


def user(role="collaborateur", uid="7"):
    return {"role": role, "user_id": uid, "username": "test"}


class FakeRequest:
    def __init__(self, body=b""):
        self.headers = {"content-type": "application/json"}
        self.state = SimpleNamespace()
        self.body = body

    async def stream(self):
        yield self.body


class ServicesRhTests(unittest.TestCase):
    def test_assignment(self):
        self.assertEqual(services.assigned_type(user("hro_sanction")), "attestation")
        self.assertEqual(services.assigned_type(user("qvct")), "fiche_paie")
        self.assertEqual(services.assigned_type(user("hrbp")), "mvola")
        for role in ("rh", "collaborateur", "production", "support"):
            with self.assertRaises(HTTPException) as outcome:
                services.assigned_type(user(role))
            self.assertEqual(outcome.exception.status_code, 403)

    def test_own_request_filters_account_and_matricule(self):
        db = MagicMock()
        db.execute.return_value.mappings.return_value.first.return_value = None
        with patch.object(services, "account_matricule", return_value="CN01234"):
            with self.assertRaises(HTTPException) as outcome:
                services.own_request(db, user(), 20)
        self.assertEqual(outcome.exception.status_code, 404)
        params = db.execute.call_args.args[1]
        self.assertEqual(params, {"id": 20, "uid": 7, "matricule": "CN01234"})

    def test_staff_request_cannot_read_other_service(self):
        db = MagicMock()
        db.execute.return_value.mappings.return_value.first.return_value = None
        with self.assertRaises(HTTPException) as outcome:
            services.staff_request(db, user("qvct"), 20)
        self.assertEqual(outcome.exception.status_code, 404)
        self.assertEqual(db.execute.call_args.args[1], {"id": 20, "kind": "fiche_paie"})

    def test_multiselect_creates_separate_requests_and_notes(self):
        db = MagicMock()
        db.execute.return_value.scalar_one.side_effect = [12, 13]
        payload = services.Creation(matricule="CN01234", types=["attestation", "fiche_paie", "attestation"],
                                    precisions={"attestation": "Travail", "fiche_paie": "Novembre"})
        with patch.object(services, "employee_profile", return_value={
            "matricule": "CN01234", "nom_prenoms": "Exemple", "fonction": "Test",
        }):
            result = services.create(payload, FakeRequest(), user(), db)
        self.assertEqual(result["ids"], [12, 13])
        self.assertEqual([c.args[1]["kind"] for c in db.execute.call_args_list], ["attestation", "fiche_paie"])
        self.assertEqual([c.args[1]["precisions"] for c in db.execute.call_args_list], ["Travail", "Novembre"])
        db.commit.assert_called_once()

    def test_cannot_submit_for_another_matricule(self):
        db = MagicMock()
        payload = services.Creation(matricule="CN99999", types=["attestation"])
        with patch.object(services, "employee_profile", return_value={"matricule": "CN01234"}):
            with self.assertRaises(HTTPException) as outcome:
                services.create(payload, FakeRequest(), user(), db)
        self.assertEqual(outcome.exception.status_code, 403)
        db.execute.assert_not_called()

    def test_closed_requests_cannot_be_changed(self):
        for status in ("pret", "recupere", "refuse"):
            with self.assertRaises(HTTPException) as outcome:
                services.check_treatment({"statut": status})
            self.assertEqual(outcome.exception.status_code, 409)

    def test_invalid_pdf_cannot_be_published(self):
        db = MagicMock()
        body = json.dumps({"pdf": base64.b64encode(b"not pdf").decode()}).encode()
        with patch.object(services, "staff_request", return_value={"statut": "en_attente"}):
            with self.assertRaises(HTTPException) as outcome:
                asyncio.run(services.publish_pdf(12, FakeRequest(body), user("hro_sanction"), db))
        self.assertEqual(outcome.exception.status_code, 422)
        db.commit.assert_not_called()

    def test_pdf_publication_checks_assignment_and_saves_comment(self):
        db = MagicMock()
        pdf = b"%PDF-1.4\n"
        body = json.dumps({"pdf": base64.b64encode(pdf).decode(), "commentaire": "Disponible"}).encode()
        with patch.object(services, "staff_request", return_value={"statut": "en_attente"}) as access_check:
            result = asyncio.run(services.publish_pdf(12, FakeRequest(body), user("hro_sanction"), db))
        self.assertEqual(result, {"ok": True})
        self.assertEqual(access_check.call_count, 2)
        self.assertEqual(access_check.call_args.kwargs, {"lock": True})
        params = db.execute.call_args.args[1]
        self.assertEqual(params["pdf"], pdf)
        self.assertEqual(params["comment"], "Disponible")
        db.commit.assert_called_once()


if __name__ == "__main__":
    unittest.main()
