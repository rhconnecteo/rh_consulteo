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

from fastapi import HTTPException, Response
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

    def test_own_request_filters_verified_matricule(self):
        db = MagicMock()
        db.execute.return_value.mappings.return_value.first.return_value = None
        with patch.object(services, "verified_matricule", return_value="CN01234"):
            with self.assertRaises(HTTPException) as outcome:
                services.own_request(db, user(), 20)
        self.assertEqual(outcome.exception.status_code, 404)
        params = db.execute.call_args.args[1]
        self.assertEqual(params, {"id": 20, "matricule": "CN01234"})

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
        }), patch.object(services, "verified_matricule", return_value="CN01234"):
            result = services.create(payload, FakeRequest(), user(), db)
        self.assertEqual(result["ids"], [12, 13])
        self.assertEqual([c.args[1]["kind"] for c in db.execute.call_args_list], ["attestation", "fiche_paie"])
        self.assertEqual([c.args[1]["precisions"] for c in db.execute.call_args_list], ["Travail", "Novembre"])
        db.commit.assert_called_once()

    def test_cannot_submit_for_another_matricule(self):
        db = MagicMock()
        payload = services.Creation(matricule="CN99999", types=["attestation"])
        with patch.object(services, "linked_matricule", return_value="CN01234"):
            with self.assertRaises(HTTPException) as outcome:
                services.create(payload, FakeRequest(), user(), db)
        self.assertEqual(outcome.exception.status_code, 403)
        db.execute.assert_not_called()

    def test_unlinked_account_profile_does_not_block_the_form(self):
        db = MagicMock()
        with patch.object(services, "account_matricule", return_value=""):
            result = services.profile(Response(), user(), db)
        self.assertEqual(result, {"matricule": "", "lie": False, "peut_recuperer": False})

    def test_unlinked_account_lookup_and_manual_submission(self):
        db = MagicMock()
        db.execute.return_value.scalar_one.return_value = 42
        employee = {"nom_prenoms": "Exemple", "fonction": "Test"}
        with patch.object(services, "account_matricule", return_value=""), patch.object(
                services, "lookup_employee", return_value=employee) as lookup:
            found = services.find_employee(" cn01234 ", Response(), user(), db)
            payload = services.Creation(matricule="cn01234", types=["attestation"])
            result = services.create(payload, FakeRequest(), user(), db)
        self.assertEqual(found, {"matricule": "CN01234", **employee})
        self.assertEqual(result["ids"], [42])
        lookup.assert_called_with(db, "CN01234")
        self.assertTrue(db.execute.call_args.args[1]["manual"])

    def test_manual_lookup_rejects_invalid_matricule(self):
        db = MagicMock()
        with patch.object(services, "lookup_employee") as lookup:
            with self.assertRaises(HTTPException) as outcome:
                services.employee_profile(db, user(), "CI01234")
        self.assertEqual(outcome.exception.status_code, 422)
        lookup.assert_not_called()

    def test_unlinked_account_cannot_download_or_confirm_pickup(self):
        db = MagicMock()
        with patch.object(services, "verified_matricule", return_value=""):
            for action in (
                lambda: services.download(42, user(), db),
                lambda: services.collect(42, FakeRequest(), user(), db),
            ):
                with self.assertRaises(HTTPException) as outcome:
                    action()
                self.assertEqual(outcome.exception.status_code, 404)
        db.execute.assert_not_called()

    def test_manual_request_status_hides_private_comments(self):
        db = MagicMock()
        db.execute.return_value.mappings.return_value = [
            {"id": 42, "matricule": "CN01234", "statut": "pret",
             "document_disponible": True, "commentaire": "Confidentiel", "precisions": "Paie"}
        ]
        with patch.object(services, "verified_matricule", return_value=""):
            result = services.my_requests(Response(), user(), db)
        self.assertFalse(result[0]["peut_recuperer"])
        self.assertEqual(result[0]["commentaire"], "")
        self.assertEqual(result[0]["precisions"], "")
        self.assertEqual(db.execute.call_args.args[1], {"uid": 7, "matricule": "", "can_read_private": False})

    def test_verified_recipient_can_access_request_submitted_on_their_behalf(self):
        db = MagicMock()
        row = {"id": 42, "demandeur_id": 99, "matricule": "CN01234", "statut": "pret",
               "document_disponible": True, "commentaire": "Disponible", "precisions": ""}
        db.execute.return_value.mappings.return_value = [row]
        with patch.object(services, "verified_matricule", return_value="CN01234"):
            result = services.my_requests(Response(), user(), db)
        self.assertTrue(result[0]["peut_recuperer"])
        self.assertEqual(result[0]["commentaire"], "Disponible")
        db.execute.return_value.mappings.return_value = MagicMock()
        db.execute.return_value.mappings.return_value.first.return_value = row
        with patch.object(services, "verified_matricule", return_value="CN01234"):
            self.assertEqual(services.own_request(db, user(), 42)["id"], 42)
        self.assertEqual(db.execute.call_args.args[1], {"id": 42, "matricule": "CN01234"})

    def test_ambiguous_account_associations_do_not_grant_private_access(self):
        db = MagicMock()
        db.execute.return_value.scalar_one.return_value = 2
        with patch.object(services, "account_matricule", return_value="CN01234"):
            self.assertEqual(services.verified_matricule(db, user()), "")

    def test_closed_requests_cannot_be_changed(self):
        for status in ("pret", "recupere", "refuse"):
            with self.assertRaises(HTTPException) as outcome:
                services.check_treatment({"statut": status})
            self.assertEqual(outcome.exception.status_code, 409)

    def test_comment_fields_reject_blank_and_oversized_messages(self):
        from pydantic import ValidationError
        for value in ("   ", "a" * 2001):
            with self.assertRaises(ValidationError):
                services.CommentCreation(message=value)
        self.assertEqual(services.CommentCreation(message=" Bonjour ").message, "Bonjour")

    def test_manual_requester_can_open_only_own_thread(self):
        db = MagicMock()
        row = {"matricule": "CN01234", "demandeur_id": 7, "statut": "pret"}
        db.execute.return_value.mappings.return_value.first.return_value = row
        with patch.object(services, "verified_matricule", return_value=""):
            result, private, side = services.comment_context(db, user(), 42, "mine")
        self.assertEqual(result, row)
        self.assertFalse(private)
        self.assertEqual(side, "collaborateur")
        self.assertEqual(db.execute.call_args.args[1], {"id": 42, "uid": 7, "matricule": ""})
        self.assertIn("demandeur_id=:uid AND saisie_manuelle IS TRUE", str(db.execute.call_args.args[0]))

    def test_thread_reuses_the_assigned_service_authorization(self):
        for role, kind in services.ROLE_TYPE.items():
            db = MagicMock()
            db.execute.return_value.mappings.return_value.first.return_value = {"id": 42}
            _, can_read_private, side = services.comment_context(db, user(role), 42, "queue")
            self.assertTrue(can_read_private)
            self.assertEqual(side, "service")
            self.assertEqual(db.execute.call_args.args[1], {"id": 42, "kind": kind})

    def test_private_message_cannot_be_created_by_collaborator(self):
        db = MagicMock()
        with patch.object(services, "comment_context", return_value=({}, True, "collaborateur")):
            with self.assertRaises(HTTPException) as outcome:
                services.create_comment(42, services.CommentCreation(message="test", prive=True),
                                        FakeRequest(), "mine", user(), db)
        self.assertEqual(outcome.exception.status_code, 403)
        db.execute.assert_not_called()
        db.commit.assert_not_called()

    def test_status_note_visibility_requires_explicit_consent(self):
        for share in (False, True):
            db = MagicMock()
            with patch.object(services, "staff_request", return_value={"statut": "en_cours"}):
                services.treat(42, services.Treatment(statut="pret", commentaire="Disponible",
                                                      partager_commentaire=share), FakeRequest(),
                              user("hro_sanction"), db)
            params = db.execute.call_args_list[0].args[1]
            self.assertEqual(params["visibility"], "shared" if share else "recipient")
            self.assertEqual(params["origin"], "treatment")
            db.commit.assert_called_once()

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
