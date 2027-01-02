"""Schema migration tests. Live PostgreSQL checks use an explicit disposable DB."""
import os
import re
import unittest
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost/test")
os.environ.setdefault("AUTH_SECRET", "unit-test-secret-not-used-in-production")
os.environ.setdefault("SWAGGER_USERNAME", "test")
os.environ.setdefault("SWAGGER_PASSWORD", "test")

from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import make_url
from database import Base
import models
from cantine import models as cantine_models
from modules.absences import models as absence_models
from services_rh import router as services
from sanction_rh import router as sanctions
from schema_migration import (
    MIGRATION_FILE, PUBLIC_TABLES, RELATIONS, SCHEMA,
    ensure_consulteo_schema, migration_plan,
)


class SchemaPlanTests(unittest.TestCase):
    def test_migration_and_application_agree_on_every_relation(self):
        mappings = tuple(re.findall(
            r"\('([^']+)','([^']+)','([^']+)','(table|view)'\)",
            MIGRATION_FILE.read_text(encoding="utf-8"),
        ))
        self.assertEqual(mappings, RELATIONS)
        self.assertEqual(sum(kind == "table" for _, _, _, kind in RELATIONS), 21)
        self.assertEqual(sum(kind == "view" for _, _, _, kind in RELATIONS), 2)
        self.assertFalse(any(name == "base" for _, name, _, _ in RELATIONS))
        self.assertEqual(
            set(Base.metadata.tables),
            {f"{SCHEMA}.{name}" for name in PUBLIC_TABLES if name != "rh_service_requests"},
        )
        query = str(select(models.AppUser))
        self.assertIn("consulteo.app_users", query)

    def test_plan_never_touches_other_tables_and_conflicts_are_blockers(self):
        objects = {
            ("public", "base"): "r",
            ("public", "unrelated"): "r",
            ("public", "rdvostie"): "r",
            ("public", "app_users"): "r",
            ("consulteo", "app_users"): "r",
            ("sanction_rh", "v_kpi_sanctions"): "v",
            ("consulteo", "rh_information"): "r",
            ("consulteo", "demex"): "r",
        }
        plan = {old: state for old, _, state in migration_plan(objects)}
        self.assertEqual(plan["public.rdvostie"], "DEPLACER")
        self.assertEqual(plan["public.app_users"], "CONFLIT")
        self.assertEqual(plan["sanction_rh.v_kpi_sanctions"], "DEPLACER")
        self.assertEqual(plan["sanction_rh.demex"], "CONFLIT_NOM")
        self.assertEqual(plan["public.rh_information"], "DEJA_MIGRE")
        self.assertNotIn("public.base", plan)
        self.assertNotIn("public.unrelated", plan)

    def test_startup_refuses_legacy_objects(self):
        connection = MagicMock()
        with patch("schema_migration.catalog", return_value={("public", "app_users"): "r"}), patch(
            "schema_migration.assert_default_schema_supported"
        ):
            with self.assertRaisesRegex(RuntimeError, "Migration Consulteo nécessaire"):
                ensure_consulteo_schema(connection)
        executed = " ".join(str(call.args[0]) for call in connection.execute.call_args_list)
        self.assertNotIn("CREATE SCHEMA", executed)


TEST_URL = os.environ.get("CONSULTEO_SCHEMA_TEST_URL")


@unittest.skipUnless(TEST_URL, "PostgreSQL de test non configuré")
class PostgreSQLMigrationTests(unittest.TestCase):
    def setUp(self):
        url = make_url(TEST_URL)
        if url.database != "consulteo_schema_test":
            self.fail("Utilisez exclusivement une base jetable nommée consulteo_schema_test.")
        self.engine = create_engine(url.set(drivername="postgresql+psycopg"))
        self.connection = self.engine.connect()
        self.tx = self.connection.begin()
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.connection.close)
        self.addCleanup(self.tx.rollback)
        self.assertFalse(self.scalar("""
            SELECT EXISTS(SELECT 1 FROM pg_catalog.pg_namespace
            WHERE nspname IN ('consulteo','sanction_rh'))
        """), "Les schémas de test doivent être absents au départ")

    def execute(self, sql):
        return self.connection.execute(text(sql))

    def scalar(self, sql):
        return self.execute(sql).scalar_one()

    def migrate(self):
        self.execute(MIGRATION_FILE.read_text(encoding="utf-8"))

    def test_relocation_preserves_rows_oids_sequences_fk_views_and_pdf(self):
        self.execute("CREATE SCHEMA sanction_rh")
        self.execute("CREATE TABLE public.base (id BIGSERIAL PRIMARY KEY, matricule TEXT)")
        self.execute("INSERT INTO public.base(matricule) VALUES ('CN_TEST')")
        self.execute("CREATE TABLE public.unrelated (id INT)")
        self.execute("CREATE TABLE public.app_roles (role_id BIGSERIAL PRIMARY KEY, code TEXT)")
        self.execute("INSERT INTO public.app_roles(code) VALUES ('rh')")
        self.execute("""CREATE TABLE public.app_users (
            user_id BIGSERIAL PRIMARY KEY, role_id BIGINT REFERENCES public.app_roles(role_id),
            username TEXT)""")
        self.execute("INSERT INTO public.app_users(role_id,username) VALUES (1,'test')")
        self.execute("""CREATE TABLE public.rh_service_requests (
            id BIGSERIAL PRIMARY KEY, demandeur_id BIGINT REFERENCES public.app_users(user_id),
            document_pdf BYTEA)""")
        self.execute("INSERT INTO public.rh_service_requests(demandeur_id,document_pdf) VALUES (1,decode('25504446','hex'))")
        self.execute("CREATE TABLE sanction_rh.dossiers (id BIGSERIAL PRIMARY KEY, statut TEXT)")
        self.execute("INSERT INTO sanction_rh.dossiers(statut) VALUES ('test')")
        self.execute("CREATE TABLE sanction_rh.demex (dossier_id BIGINT PRIMARY KEY REFERENCES sanction_rh.dossiers(id))")
        self.execute("INSERT INTO sanction_rh.demex VALUES (1)")
        self.execute("CREATE VIEW sanction_rh.v_suivi_dossiers AS SELECT * FROM sanction_rh.dossiers")
        self.execute("CREATE VIEW sanction_rh.v_kpi_sanctions AS SELECT * FROM sanction_rh.demex")
        special = {
            ("public","app_roles"), ("public","app_users"), ("public","rh_service_requests"),
            ("sanction_rh","dossiers"), ("sanction_rh","demex"),
        }
        for namespace, name, _, object_type in RELATIONS:
            if object_type == "table" and (namespace, name) not in special:
                self.execute(f"CREATE TABLE {namespace}.{name} (id BIGSERIAL PRIMARY KEY)")
                self.execute(f"INSERT INTO {namespace}.{name} DEFAULT VALUES")
        oid_before = {
            (namespace, name): self.scalar(f"SELECT '{namespace}.{name}'::regclass::oid")
            for namespace, name, _, _ in RELATIONS
        }
        base_before = self.scalar("SELECT 'public.base'::regclass::oid")
        self.migrate()
        for namespace, name, target, object_type in RELATIONS:
            self.assertIsNone(self.scalar(f"SELECT to_regclass('{namespace}.{name}')"))
            self.assertEqual(self.scalar(f"SELECT 'consulteo.{target}'::regclass::oid"),
                             oid_before[namespace,name])
            self.assertEqual(self.scalar(f"SELECT count(*) FROM consulteo.{target}"), 1)
        self.assertEqual(self.scalar("SELECT 'public.base'::regclass::oid"), base_before)
        self.assertEqual(self.scalar("SELECT matricule FROM public.base"), "CN_TEST")
        self.assertTrue(self.scalar("SELECT to_regclass('public.unrelated') IS NOT NULL"))
        self.assertEqual(self.scalar("SELECT encode(document_pdf,'hex') FROM consulteo.rh_service_requests"), "25504446")
        self.assertEqual(self.scalar("""INSERT INTO consulteo.app_users(role_id,username)
            VALUES (1,'second') RETURNING user_id"""), 2)
        self.assertTrue(self.scalar("SELECT pg_get_serial_sequence('consulteo.sanction_dossiers','id') LIKE 'consulteo.%'"))
        with self.assertRaises(Exception), self.connection.begin_nested():
            self.execute("INSERT INTO consulteo.sanction_demex VALUES (999)")
        self.migrate()  # Second execution is a no-op.
        ensure_consulteo_schema(self.connection)

    def test_duplicate_rolls_back_all_moves(self):
        self.execute("CREATE SCHEMA consulteo")
        self.execute("CREATE TABLE public.rdvostie (id INT)")
        self.execute("INSERT INTO public.rdvostie VALUES (1)")
        self.execute("CREATE TABLE public.app_users (id INT)")
        self.execute("CREATE TABLE consulteo.app_users (id INT)")
        with self.assertRaisesRegex(Exception, "Conflit"), self.connection.begin_nested():
            self.migrate()
        self.assertEqual(self.scalar("SELECT id FROM public.rdvostie"), 1)
        self.assertIsNone(self.scalar("SELECT to_regclass('consulteo.rdvostie')"))

    def test_fresh_schema_creates_all_application_relations(self):
        self.execute("CREATE TABLE public.base (matricule TEXT)")
        ensure_consulteo_schema(self.connection)
        Base.metadata.create_all(bind=self.connection)

        @contextmanager
        def same_connection():
            yield self.connection

        fake_engine = SimpleNamespace(begin=same_connection)
        with patch.object(services, "engine", fake_engine), patch.object(sanctions, "engine", fake_engine):
            sanctions.init_sanctions()
            services.init_services_rh()
        for namespace, name, target, _ in RELATIONS:
            self.assertIsNone(self.scalar(f"SELECT to_regclass('{namespace}.{name}')"))
            self.assertTrue(self.scalar(f"SELECT to_regclass('consulteo.{target}') IS NOT NULL"))
        self.assertTrue(self.scalar("SELECT to_regclass('public.base') IS NOT NULL"))


    def test_already_notified_cases_are_closed_once_without_touching_incomplete_cases(self):
        ensure_consulteo_schema(self.connection)
        Base.metadata.create_all(bind=self.connection)

        @contextmanager
        def same_connection():
            yield self.connection

        fake_engine = SimpleNamespace(begin=same_connection)
        with patch.object(sanctions, "engine", fake_engine):
            sanctions.init_sanctions()
        self.execute("""INSERT INTO consulteo.sanction_dossiers
            (id,demandeur_id,demandeur,matricule,nom_prenoms,description_faits,statut_actuel,date_reception_rh)
            SELECT i,1,'Manager','TEST','Test','Faits','Notification de la sanction',now()-interval '5 days'
            FROM generate_series(1,3) i""")
        self.execute("""INSERT INTO consulteo.sanction_demex
            (dossier_id,date_reelle_demex,date_reception_reponse_demex,analyse_reponse)
            SELECT id,now()-interval '4 days',now()-interval '3 days','Faute qualifiée'
            FROM consulteo.sanction_dossiers""")
        self.execute("""INSERT INTO consulteo.sanction_decisions
            (dossier_id,decision,type_sanction,faute_qualifiee,date_convocation_epl,date_reelle_epl,resultat_epl,date_notification_finale)
            SELECT id,'Procédure EPL',CASE WHEN id=2 THEN 'Mise à pied' ELSE 'Licenciement avec préavis' END,
                true,now()-interval '2 days',now()-interval '1 day',
                CASE WHEN id=2 THEN 'Mise à pied' ELSE 'Licenciement avec préavis' END,
                CASE WHEN id=3 THEN NULL ELSE now() END
            FROM consulteo.sanction_dossiers""")
        with patch.object(sanctions, "engine", fake_engine):
            sanctions.init_sanctions()
            sanctions.init_sanctions()
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.sanction_dossiers WHERE date_cloture IS NOT NULL"),1)
        self.assertEqual(self.scalar("SELECT statut_actuel FROM consulteo.sanction_dossiers WHERE id=1"),"Dossier clôturé")
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.sanction_historique WHERE utilisateur='Système'"),1)
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.sanction_dossiers WHERE id IN (2,3) AND date_cloture IS NULL"),2)

    def test_consultation_snapshot_backfill_and_lookup(self):
        from consultation.employee_snapshot import ensure_snapshot_columns, lookup_consultation_employee
        from fastapi import HTTPException
        self.execute("""CREATE TABLE public.base (matricule text,nom_prenoms text,fonction text,statut text,rattachement text)""")
        self.execute("""INSERT INTO public.base VALUES (' CN01 ','Personne A','CSA','CDI','YAS'),('CN02','B','A','CDD','MVola'),('cn02','C','B','CDI','YAS')""")
        ensure_consulteo_schema(self.connection)
        Base.metadata.create_all(bind=self.connection)
        self.execute("""INSERT INTO consulteo.rdvostie(matricule,rdv_manager,validation_rh,
            planning_jour_j_debut,planning_jour_j_fin,planning_jour_j1_debut,planning_jour_j1_fin,
            urgent,o_n,aller_ostie,retour,created_at)
            SELECT i,now(),false,'08:00','17:00','08:00','17:00',false,false,false,false,now()
            FROM unnest(ARRAY['CN01','CN02','CN03']) i""")
        ensure_snapshot_columns(self.connection)
        self.assertEqual(lookup_consultation_employee(self.connection,"cn01")["rattachement"],"YAS")
        self.assertEqual(self.scalar("SELECT statut FROM consulteo.rdvostie WHERE matricule='CN01'"),"CDI")
        self.assertEqual(self.scalar("SELECT profil_source FROM consulteo.rdvostie WHERE matricule='CN01'"),"base_actuelle")
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.rdvostie WHERE profil_source IS NULL"),2)
        self.execute("UPDATE public.base SET fonction='Manager' WHERE upper(btrim(matricule))='CN01'")
        ensure_snapshot_columns(self.connection)
        self.assertEqual(self.scalar("SELECT fonction FROM consulteo.rdvostie WHERE matricule='CN01'"),"CSA")
        with self.assertRaises(HTTPException) as error:
            lookup_consultation_employee(self.connection,"CN02")
        self.assertEqual(error.exception.status_code,409)

    def test_sidebar_counts_on_postgresql(self):
        from system.notifications import sidebar_counts
        ensure_consulteo_schema(self.connection)
        Base.metadata.create_all(bind=self.connection)

        @contextmanager
        def same_connection():
            yield self.connection

        fake_engine = SimpleNamespace(begin=same_connection)
        with patch.object(sanctions, "engine", fake_engine), patch.object(services, "engine", fake_engine):
            sanctions.init_sanctions()
            services.init_services_rh()
        self.execute("""INSERT INTO consulteo.sanction_dossiers
            (demandeur_id,demandeur,matricule,nom_prenoms,description_faits)
            VALUES (1,'Manager','TEST','Test','Faits')""")
        self.execute("""INSERT INTO consulteo.cantine(matricule,date,rajout,validation)
            VALUES ('TEST',current_date,true,false),('TEST2',current_date,true,true)""")
        self.execute("""INSERT INTO consulteo.cantine_mail_actions(action_type,matricule,date,created_at)
            VALUES ('attribution','TEST2',current_date,now())""")
        self.execute("""INSERT INTO consulteo.rdvostie(matricule,rdv_manager,validation_rh,
            planning_jour_j_debut,planning_jour_j_fin,planning_jour_j1_debut,planning_jour_j1_fin,
            urgent,o_n,aller_ostie,retour,created_at)
            VALUES ('TEST',now(),false,'08:00','17:00','08:00','17:00',false,false,false,false,now())""")
        self.execute("""INSERT INTO consulteo.app_roles(code,label) VALUES ('collaborateur','Collaborateur')
            ON CONFLICT (code) DO NOTHING""")
        uid=self.scalar("""INSERT INTO consulteo.app_users(username,password_hash,role_id,is_active,failed_login_attempts)
            SELECT 'notification_test','test',role_id,false,0 FROM consulteo.app_roles WHERE code='collaborateur'
            RETURNING user_id""")
        self.connection.execute(text("""INSERT INTO consulteo.audit_logs(actor_user_id,action,module,entity_type,entity_id,summary)
            VALUES (:uid,'create','users','app_user',CAST(:uid AS text),'Demande de création de compte à valider par RH')"""),{"uid":uid})
        self.connection.execute(text("""INSERT INTO consulteo.rh_service_requests(demandeur_id,matricule,nom_prenoms,type_dossier)
            VALUES (:uid,'TEST','Test','attestation'),(:uid,'TEST','Test','mvola')"""),{"uid":uid})
        rh={"role":"rh","modules":["sanction-rh","cantine","consultation","administration"]}
        hro={"role":"hro_sanction","modules":["sanction-rh","services-rh"]}
        self.assertEqual(sidebar_counts(self.connection,rh),{"sanction-rh":1,"cantine":2,"consultation":1,"administration":1})
        self.assertEqual(sidebar_counts(self.connection,hro),{"sanction-rh":1,"services-rh":1})
        self.execute("UPDATE consulteo.sanction_dossiers SET statut_actuel='Réception de la demande'")
        self.execute("UPDATE consulteo.cantine SET validation=true")
        self.execute("UPDATE consulteo.cantine_mail_actions SET completed_at=now()")
        self.execute("UPDATE consulteo.rdvostie SET validation_rh=true")
        self.execute("UPDATE consulteo.app_users SET is_active=true")
        self.execute("UPDATE consulteo.rh_service_requests SET statut='en_cours'")
        self.assertEqual(sidebar_counts(self.connection,rh),{"sanction-rh":0,"cantine":0,"consultation":0,"administration":0})
        self.assertEqual(sidebar_counts(self.connection,hro),{"sanction-rh":0,"services-rh":0})

    def test_service_comment_thread_permissions_and_legacy_preservation(self):
        from fastapi import HTTPException, Response
        from sqlalchemy.orm import Session

        ensure_consulteo_schema(self.connection)
        Base.metadata.create_all(bind=self.connection)

        @contextmanager
        def same_connection():
            yield self.connection

        fake_engine = SimpleNamespace(begin=same_connection)
        with patch.object(services, "engine", fake_engine):
            services.init_services_rh()
        self.execute("""INSERT INTO consulteo.app_roles(code,label)
            VALUES ('collaborateur','Collaborateur'),('hro_sanction','HRO')""")

        def make_user(name, role, matricule=None):
            uid = self.connection.execute(text("""
                INSERT INTO consulteo.app_users(username,password_hash,employee_number,role_id,is_active,failed_login_attempts)
                SELECT :name,'test',:matricule,role_id,TRUE,0 FROM consulteo.app_roles WHERE code=:role
                RETURNING user_id
            """), {"name": name, "role": role, "matricule": matricule}).scalar_one()
            return {"user_id": uid, "role": role, "username": name}

        requester = make_user("demandeur_demo", "collaborateur")
        recipient = make_user("collaborateur_demo", "collaborateur", "CN00001")
        unrelated = make_user("autre_demo", "collaborateur", "CN00002")
        hro = make_user("hro_demo", "hro_sanction")
        qvct = make_user("qvct_demo", "qvct")
        request_id = self.connection.execute(text("""
            INSERT INTO consulteo.rh_service_requests
                (demandeur_id,matricule,nom_prenoms,type_dossier,precisions,statut,commentaire,treated_by,saisie_manuelle)
            VALUES (:uid,'CN00001','Collaborateur démo','attestation','Précision initiale','en_cours',
                    'Ancien commentaire confidentiel',:staff,TRUE)
            RETURNING id
        """), {"uid": requester["user_id"], "staff": hro["user_id"]}).scalar_one()
        with patch.object(services, "engine", fake_engine):
            services.init_services_rh()
            services.init_services_rh()
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.rh_service_comments"), 1)

        session = Session(bind=self.connection, join_transaction_mode="create_savepoint")
        self.addCleanup(session.close)
        request = SimpleNamespace(state=SimpleNamespace())

        def send(actor, space, message, private=False):
            return services.create_comment(
                request_id, services.CommentCreation(message=message, prive=private),
                request, space, actor, session,
            )

        def read(actor, space):
            return services.read_comments(request_id, Response(), space, actor, session)

        self.assertEqual(services.my_requests(Response(), requester, session)[0]["dernier_commentaire"],
                         "Précision initiale")
        self.assertEqual(services.my_requests(Response(), recipient, session)[0]["dernier_commentaire"],
                         "Ancien commentaire confidentiel")

        services.treat(request_id, services.Treatment(statut="pret", commentaire="Document prêt",
                       partager_commentaire=True), request, hro, session)
        send(requester, "mine", "Merci, quand puis-je venir ?")
        send(hro, "queue", "Passez au service HRO.")
        send(hro, "queue", "Information privée", private=True)

        manual = [m["message"] for m in read(requester, "mine")]
        self.assertEqual(manual, ["Précision initiale", "Document prêt",
                                 "Merci, quand puis-je venir ?", "Passez au service HRO."])
        verified = [m["message"] for m in read(recipient, "mine")]
        for value in manual + ["Ancien commentaire confidentiel", "Information privée"]:
            self.assertIn(value, verified)
        self.assertEqual([m["message"] for m in read(hro, "queue")], verified)

        # Lists expose just the latest comment the current account may read.
        # A private comment must never replace the last shared comment in a
        # manually submitted request's public-facing summary.
        self.assertEqual(services.my_requests(Response(), requester, session)[0]["dernier_commentaire"],
                         "Passez au service HRO.")
        self.assertEqual(services.my_requests(Response(), recipient, session)[0]["dernier_commentaire"],
                         "Information privée")
        self.assertEqual(services.queue(Response(), hro, session)[0]["dernier_commentaire"],
                         "Information privée")
        self.assertEqual(services.my_requests(Response(), unrelated, session), [])
        self.assertEqual(services.queue(Response(), qvct, session), [])

        for actor, space in ((unrelated, "mine"), (qvct, "queue"), (requester, "queue")):
            with self.assertRaises(HTTPException):
                read(actor, space)
            with self.assertRaises(HTTPException):
                send(actor, space, "Accès interdit")
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.rh_service_comments"), 5)
        self.assertEqual(self.scalar("SELECT statut FROM consulteo.rh_service_requests"), "pret")
        session.close()
        with patch.object(services, "engine", fake_engine):
            services.init_services_rh()
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.rh_service_comments"), 5)

    def test_directory_postgresql_scope_and_unique_matricules(self):
        from system.directory import IDENTITY_FIELDS, lookup, team_members, require_team_target, directory_level_map, role_from_level
        from fastapi import HTTPException
        self.execute("CREATE TABLE public.base ("+",".join(f"{field} text" for field in IDENTITY_FIELDS)+")")
        self.execute("""
            INSERT INTO public.base (matricule,nom_prenoms,fonction,niveau,client,matricule_superieur)
            VALUES ('CN1','Manager','Superviseur','MANAGER','Appel entrant YAS',NULL),
                   ('CN2','Agent A','CSA','CSA' || chr(8203),'appel  entrant yas','CN9'),
                   ('CN3','Agent B','CSA','CSA','MVOLA','CN9'),
                   ('CN4','Direct','Superviseur','MANAGER','MVOLA','CN1'),
                   ('CN5','Peer','Superviseur','MANAGER','Appel entrant YAS','CN9'),
                   ('CN6','Duplicate A','CSA','CSA','Appel entrant YAS','CN1'),
                   ('CN6','Duplicate B','CSA','CSA','Appel entrant YAS','CN1')
        """)
        levels=directory_level_map(self.connection,{"CN1","CN2","CN6","MISSING"})
        self.assertEqual(set(levels),{"CN1","CN2"})
        self.assertEqual(role_from_level(levels["CN2"]),"collaborateur")
        actor=lookup(self.connection,"cn1")
        self.assertNotIn("superieur_hierarchique",actor)
        members=team_members(self.connection,actor)
        self.assertEqual({r["matricule"] for r in members},{"CN2","CN4"})
        self.assertEqual(next(r for r in members if r["matricule"]=="CN4")["matricule_superieur"],"CN1")
        user={"directory_managed":True,"matricule":"CN1","role":"production"}
        require_team_target(self.connection,user,"CN2")
        require_team_target(self.connection,user,"CN4")
        for m in ("CN3","CN5","CN6"):
            with self.assertRaises(HTTPException):
                require_team_target(self.connection,user,m)

    def test_directory_bulk_creation_skips_existing_archived_and_invalid(self):
        from sqlalchemy.orm import Session
        from fastapi import Response
        from auth import verify_password
        from system.router import preview_directory_bulk, provision_directory_bulk
        from system.schemas import DirectoryBulkProvision
        from system.directory import IDENTITY_FIELDS
        self.execute("CREATE SCHEMA consulteo")
        Base.metadata.create_all(bind=self.connection)
        self.execute("CREATE TABLE public.base ("+",".join(f"{field} text" for field in IDENTITY_FIELDS)+")")
        self.execute("""INSERT INTO public.base(matricule,nom_prenoms,fonction,niveau) VALUES
            ('CN1','Agent','CSA','CSA'),('CN2','Manager','Superviseur','MANAGER'),
            ('CN3','Support','RH','SUPPORT COMETE'),('CN4','Existant','CSA','CSA'),
            ('CN5','Archive','CSA','CSA'),('CN6','Fonction manquante',NULL,'CSA'),
            ('CN7','Niveau manquant','CSA',NULL),('CN8','Doublon A','CSA','CSA'),
            ('CN8','Doublon B','CSA','CSA')""")
        self.execute("INSERT INTO consulteo.app_roles(code,label) VALUES ('rh','RH'),('production','Manager'),('collaborateur','Collaborateur'),('support','Support')")
        rh_id=self.scalar("""INSERT INTO consulteo.app_users(username,password_hash,role_id,is_active,failed_login_attempts)
            SELECT 'rh_test','test',role_id,TRUE,0 FROM consulteo.app_roles WHERE code='rh' RETURNING user_id""")
        self.execute("""INSERT INTO consulteo.app_users(username,password_hash,employee_number,role_id,is_active,failed_login_attempts,deleted_at)
            SELECT 'ancien','oldhash','cn4',role_id,FALSE,0,NULL FROM consulteo.app_roles WHERE code='collaborateur'""")
        self.execute("""INSERT INTO consulteo.app_users(username,password_hash,employee_number,role_id,is_active,failed_login_attempts,deleted_at)
            SELECT 'CN5','archivehash','CN5',role_id,FALSE,0,now() FROM consulteo.app_roles WHERE code='collaborateur'""")
        session=Session(bind=self.connection,join_transaction_mode="create_savepoint")
        self.addCleanup(session.close)
        actor={"user_id":rh_id,"username":"rh_test","role":"rh"}
        request=SimpleNamespace(client=None,headers={})
        response=Response()
        preview=preview_directory_bulk(response,actor,session)
        self.assertEqual(response.headers["Cache-Control"],"no-store")
        self.assertEqual(preview["matricules"],["CN1","CN2","CN3"])
        self.assertEqual((preview["total"],preview["a_creer"],preview["existants"],preview["archives"],preview["invalides"]),(9,3,1,1,4))
        batch=DirectoryBulkProvision(matricules=["CN1","CN2","CN3","CN4","CN5","CN6","CN7","CN8","CN1"])
        result=provision_directory_bulk(batch,response,request,actor,session)
        self.assertEqual([u["role"] for u in result["created"]],["collaborateur","production","support"])
        self.assertEqual(result["skipped"],["CN4","CN5","CN6","CN7","CN8"])
        self.assertEqual(len(set(u["temporary_password"] for u in result["created"])),3)
        for u in result["created"]:
            row=self.connection.execute(text("SELECT password_hash,must_change_password,directory_managed,is_active FROM consulteo.app_users WHERE username=:m"),{"m":u["matricule"]}).mappings().one()
            self.assertTrue(verify_password(u["temporary_password"],row["password_hash"]))
            self.assertTrue(row["must_change_password"] and row["directory_managed"] and row["is_active"])
            self.assertNotEqual(row["password_hash"],u["temporary_password"])
        self.assertEqual(self.scalar("SELECT password_hash FROM consulteo.app_users WHERE username='ancien'"),"oldhash")
        self.assertEqual(self.scalar("SELECT password_hash FROM consulteo.app_users WHERE username='CN5'"),"archivehash")
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.audit_logs WHERE action='create'"),3)
        again=provision_directory_bulk(batch,Response(),request,actor,session)
        self.assertEqual(again["created"],[])
        self.assertEqual(len(again["skipped"]),8)
        self.assertEqual(preview_directory_bulk(Response(),actor,session)["a_creer"],0)

    def test_directory_role_sync_repairs_existing_csa(self):
        from sqlalchemy.orm import Session
        from system.router import list_users, sync_directory_role
        from system.directory import IDENTITY_FIELDS
        self.execute("CREATE SCHEMA consulteo")
        Base.metadata.create_all(bind=self.connection)
        self.execute("CREATE TABLE public.base ("+",".join(f"{field} text" for field in IDENTITY_FIELDS)+")")
        self.execute("INSERT INTO public.base(matricule,nom_prenoms,fonction,niveau) VALUES ('CN123','Agent test','CSA','CSA' || chr(8203))")
        self.execute("INSERT INTO consulteo.app_roles(code,label) VALUES ('rh','RH'),('production','Manager'),('collaborateur','Collaborateur')")
        rh_id=self.scalar("""INSERT INTO consulteo.app_users(username,password_hash,role_id,is_active,failed_login_attempts)
            SELECT 'rh_test','test',role_id,TRUE,0 FROM consulteo.app_roles WHERE code='rh' RETURNING user_id""")
        user_id=self.scalar("""INSERT INTO consulteo.app_users(username,password_hash,employee_number,role_id,is_active,failed_login_attempts,directory_managed)
            SELECT 'CN123','test','CN123',role_id,TRUE,0,TRUE FROM consulteo.app_roles WHERE code='production' RETURNING user_id""")
        session=Session(bind=self.connection,join_transaction_mode="create_savepoint")
        self.addCleanup(session.close)
        actor={"user_id":rh_id,"username":"rh_test","role":"rh"}
        entry=next(r for r in list_users(actor,session) if r["user_id"]==user_id)
        self.assertEqual(entry["role_code"],"collaborateur")
        self.assertEqual(entry["directory_role_status"],"different")
        repaired=sync_directory_role(user_id,SimpleNamespace(client=None),actor,session)
        self.assertEqual(repaired["directory_role_status"],"synchronized")
        self.assertEqual(self.scalar("SELECT r.code FROM consulteo.app_users u JOIN consulteo.app_roles r USING(role_id) WHERE u.username='CN123'"),"collaborateur")
        self.assertEqual(self.scalar("SELECT password_hash FROM consulteo.app_users WHERE username='CN123'"),"test")

    def test_user_archive_preserves_history_and_blocks_reactivation(self):
        from sqlalchemy.orm import Session
        from fastapi import HTTPException
        from system.router import delete_user, restore_user, list_users, update_user
        from system.schemas import UserUpdate
        self.execute("CREATE SCHEMA consulteo")
        Base.metadata.create_all(bind=self.connection)
        self.execute("INSERT INTO consulteo.app_roles(code,label) VALUES ('rh','RH'),('collaborateur','Collaborateur')")
        rh_id=self.scalar("""INSERT INTO consulteo.app_users(username,password_hash,role_id,is_active,failed_login_attempts)
            SELECT 'rh_test','test',role_id,TRUE,0 FROM consulteo.app_roles WHERE code='rh' RETURNING user_id""")
        user_id=self.scalar("""INSERT INTO consulteo.app_users(username,password_hash,employee_number,role_id,is_active,failed_login_attempts)
            SELECT 'CN123','test','CN123',role_id,TRUE,0 FROM consulteo.app_roles WHERE code='collaborateur' RETURNING user_id""")
        self.execute("CREATE TABLE consulteo.user_archive_history (user_id bigint REFERENCES consulteo.app_users(user_id))")
        self.execute(f"INSERT INTO consulteo.user_archive_history VALUES ({user_id})")
        session=Session(bind=self.connection,join_transaction_mode="create_savepoint")
        self.addCleanup(session.close)
        actor={"user_id":rh_id,"username":"rh_test","role":"rh"}
        request=SimpleNamespace(client=None,headers={})
        with self.assertRaises(HTTPException):
            delete_user(rh_id,request,actor,session)
        delete_user(user_id,request,actor,session)
        self.assertNotIn(user_id,[u["user_id"] for u in list_users(actor,session)])
        archived=list_users(actor,session,True)
        self.assertEqual([u["user_id"] for u in archived],[user_id])
        self.assertFalse(archived[0]["is_active"])
        self.assertIsNotNone(archived[0]["deleted_at"])
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.user_archive_history"),1)
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.audit_logs WHERE action='delete'"),1)
        with self.assertRaises(HTTPException):
            update_user(user_id,UserUpdate(is_active=True),request,actor,session)
        restore_user(user_id,request,actor,session)
        restored=next(u for u in list_users(actor,session) if u["user_id"]==user_id)
        self.assertFalse(restored["is_active"])
        self.assertIsNone(restored["deleted_at"])
        self.assertEqual(list_users(actor,session,True),[])

    def test_base_import_replaces_rows_and_preserves_uuid(self):
        from sqlalchemy.orm import Session
        from system.router import _process_base_excel
        from test_base_import import workbook_bytes
        from fastapi import HTTPException
        self.execute("CREATE SCHEMA consulteo")
        Base.metadata.create_all(bind=self.connection)
        self.execute("CREATE TABLE public.base (id uuid PRIMARY KEY, matricule text CONSTRAINT reject_cn3 CHECK(matricule<>'CN3'), direction text)")
        self.execute("INSERT INTO public.base VALUES ('00000000-0000-0000-0000-000000000001','CN1','ancienne direction'),('00000000-0000-0000-0000-000000000002','CN2','départ')")
        self.execute("INSERT INTO consulteo.app_roles(code,label) VALUES ('rh','RH')")
        rh_id=self.scalar("""INSERT INTO consulteo.app_users(username,password_hash,role_id,is_active,failed_login_attempts)
            SELECT 'rh_test','test',role_id,TRUE,0 FROM consulteo.app_roles WHERE code='rh' RETURNING user_id""")
        session=Session(bind=self.connection,join_transaction_mode="create_savepoint")
        self.addCleanup(session.close)
        actor={"user_id":rh_id,"username":"rh_test","role":"rh"}
        raw=workbook_bytes([
            {"matricule":"CN1","nom_prenoms":"Agent conservé","fonction":"CSA","niveau":"CSA","management":"Collabo"},
            {"matricule":"CN3","nom_prenoms":"Manager ajouté","fonction":"Superviseur","niveau":"MANAGER","management":"MC"}])
        preview=_process_base_excel(session,raw,"BASE",1,actor)
        self.assertEqual((preview["avant"],preview["apres"],preview["ajouts"],preview["retraits"]),(2,2,1,1))
        self.assertEqual(self.scalar("SELECT direction FROM public.base WHERE matricule='CN1'"),"ancienne direction")
        with self.assertRaises(HTTPException):
            _process_base_excel(session,raw,"BASE",1,actor,"0"*64)
        self.assertEqual(self.scalar("SELECT count(*) FROM public.base"),2)
        with self.assertRaises(HTTPException):
            _process_base_excel(session,raw,"BASE",1,actor,preview["fingerprint"])
        self.assertEqual(self.scalar("SELECT count(*) FROM public.base"),2)
        self.assertEqual(self.scalar("SELECT direction FROM public.base WHERE matricule='CN1'"),"ancienne direction")
        self.execute("ALTER TABLE public.base DROP CONSTRAINT reject_cn3")
        result=_process_base_excel(session,raw,"BASE",1,actor,preview["fingerprint"])
        self.assertTrue(result["importe"])
        self.assertEqual(self.scalar("SELECT id::text FROM public.base WHERE matricule='CN1'"),"00000000-0000-0000-0000-000000000001")
        self.assertIsNone(self.scalar("SELECT direction FROM public.base WHERE matricule='CN1'"))
        self.assertEqual(self.scalar("SELECT management FROM public.base WHERE matricule='CN3'"),"MC")
        self.assertEqual(self.scalar("SELECT count(*) FROM public.base WHERE matricule='CN2'"),0)
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.audit_logs WHERE module='base'"),1)
        # No legacy name field or other removed column is recreated by Excel.
        self.assertFalse(self.scalar("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='base' AND column_name='superieur_hierarchique')"))
        from system.directory import lookup
        profile=lookup(session,"CN1",personal=True)
        self.assertEqual(profile["matricule"],"CN1")
        self.assertEqual(profile["management"],"Collabo")

    def test_base_import_allows_unreferenced_removal_but_preserves_foreign_keys(self):
        from sqlalchemy.orm import Session
        from system.router import _process_base_excel
        from test_base_import import workbook_bytes
        from fastapi import HTTPException
        self.execute("CREATE SCHEMA consulteo")
        Base.metadata.create_all(bind=self.connection)
        self.execute("CREATE TABLE public.base (id uuid PRIMARY KEY, matricule text UNIQUE, direction text UNIQUE)")
        self.execute("""INSERT INTO public.base VALUES
            ('00000000-0000-0000-0000-000000000001','CN1','ancienne direction'),
            ('00000000-0000-0000-0000-000000000002','CN2','autre direction')""")
        self.execute("""CREATE TABLE public.foreign_history
            (employee_id uuid REFERENCES public.base(id) ON DELETE CASCADE)""")
        self.execute("INSERT INTO public.foreign_history VALUES ('00000000-0000-0000-0000-000000000001')")
        self.execute("INSERT INTO consulteo.app_roles(code,label) VALUES ('rh','RH')")
        rh_id=self.scalar("""INSERT INTO consulteo.app_users(username,password_hash,role_id,is_active,failed_login_attempts)
            SELECT 'rh_test','test',role_id,TRUE,0 FROM consulteo.app_roles WHERE code='rh' RETURNING user_id""")
        session=Session(bind=self.connection,join_transaction_mode="create_savepoint")
        self.addCleanup(session.close)
        actor={"user_id":rh_id,"username":"rh_test","role":"rh"}
        raw=workbook_bytes([{"matricule":"CN1","nom_prenoms":"Agent conservé","fonction":"CSA","niveau":"CSA","management":"Collabo"}])
        # A change of a referenced legacy key must not trigger ON UPDATE CASCADE.
        self.execute("CREATE TABLE public.direction_history (direction text REFERENCES public.base(direction) ON UPDATE CASCADE)")
        self.execute("INSERT INTO public.direction_history VALUES ('ancienne direction')")
        preview=_process_base_excel(session,raw,"BASE",1,actor)
        with self.assertRaises(HTTPException) as update_error:
            _process_base_excel(session,raw,"BASE",1,actor,preview["fingerprint"])
        self.assertIn("direction_history",update_error.exception.detail)
        self.assertEqual(self.scalar("SELECT direction FROM public.direction_history"),"ancienne direction")
        self.execute("DELETE FROM public.direction_history")
        result=_process_base_excel(session,raw,"BASE",1,actor,preview["fingerprint"])
        self.assertTrue(result["importe"])
        self.assertEqual(self.scalar("SELECT count(*) FROM public.base"),1)
        self.assertEqual(self.scalar("SELECT count(*) FROM public.foreign_history"),1)
        # The existence of a foreign key did not prevent CN2's removal. CN1, however,
        # has an actual dependent record, and its removal must roll back.
        raw=workbook_bytes([{"matricule":"CN3","nom_prenoms":"Nouvel agent","fonction":"CSA","niveau":"CSA","management":"Collabo"}])
        preview=_process_base_excel(session,raw,"BASE",1,actor)
        with self.assertRaises(HTTPException) as error:
            _process_base_excel(session,raw,"BASE",1,actor,preview["fingerprint"])
        self.assertIn("foreign_history",error.exception.detail)
        self.assertEqual(self.scalar("SELECT matricule FROM public.base"),"CN1")
        self.assertEqual(self.scalar("SELECT count(*) FROM public.foreign_history"),1)
        self.assertEqual(self.scalar("SELECT count(*) FROM consulteo.audit_logs WHERE module='base'"),1)

    def test_sidebar_notifications_are_limited_to_local_today_week_and_new_sanctions(self):
        from datetime import datetime
        from system.notifications import sidebar_counts
        self.execute("CREATE SCHEMA consulteo")
        self.execute("CREATE TABLE consulteo.rdvostie(rdv_manager timestamp, validation_date timestamp, validation_rh boolean)")
        self.execute("""INSERT INTO consulteo.rdvostie VALUES
            ('2027-01-01 09:00',NULL,FALSE),
            ('2027-01-02 09:00',NULL,FALSE),
            ('2027-01-02 10:00',NULL,TRUE),
            ('2027-01-03 09:00',NULL,FALSE),
            ('2027-01-01 09:00','2027-01-02 11:00',FALSE),
            ('2027-01-02 12:00','2027-01-03 12:00',FALSE)""")
        self.execute("CREATE TABLE consulteo.cantine(date date, rajout boolean, validation boolean)")
        self.execute("""INSERT INTO consulteo.cantine VALUES
            ('2026-12-27',TRUE,FALSE),('2026-12-28',TRUE,FALSE),
            ('2027-01-03',TRUE,FALSE),('2027-01-04',TRUE,FALSE),
            ('2027-01-02',TRUE,TRUE),('2027-01-02',FALSE,FALSE)""")
        self.execute("CREATE TABLE consulteo.cantine_mail_actions(date date, completed_at timestamp)")
        self.execute("""INSERT INTO consulteo.cantine_mail_actions VALUES
            ('2026-12-27',NULL),('2027-01-01',NULL),
            ('2027-01-04',NULL),('2027-01-02','2027-01-02 09:00')""")
        self.execute("CREATE TABLE consulteo.sanction_dossiers(statut_actuel text,date_reception_rh timestamp,date_cloture timestamp)")
        self.execute("""INSERT INTO consulteo.sanction_dossiers VALUES
            ('Demande créée',NULL,NULL),
            ('Demande créée','2027-01-01',NULL),
            ('Demande créée',NULL,'2027-01-01'),
            ('Réception de la demande','2027-01-01',NULL)""")
        with patch("system.notifications.local_now",return_value=datetime(2027,1,2,9)):
            self.assertEqual(sidebar_counts(self.connection,{"role":"rh","modules":["consultation","cantine","sanction-rh"]}),
                             {"consultation":2,"cantine":3,"sanction-rh":1})
