"""Small, role-scoped counts for actions pending in the application sidebar."""
from datetime import datetime, time, timedelta
from sqlalchemy import text
from time_utils import local_now

# Only fixed, server-owned queries are selected; no SQL comes from a client.
SERVICE_TYPES = {"hro_sanction": "attestation", "qvct": "fiche_paie", "hrbp": "mvola"}

def sidebar_counts(db, user):
    role = user["role"]
    modules = set(user.get("modules", []))
    counts = {}
    today=local_now().date()
    start_today=datetime.combine(today,time.min)
    end_today=start_today+timedelta(days=1)
    week_start=today-timedelta(days=today.weekday())
    week_end=week_start+timedelta(days=7)
    def count(sql, params=None):
        return int(db.execute(text(sql), params or {}).scalar_one())

    if role in ("rh", "hro_sanction") and "sanction-rh" in modules:
        counts["sanction-rh"] = count("""
            SELECT count(*) FROM consulteo.sanction_dossiers
            WHERE statut_actuel='Demande créée' AND date_reception_rh IS NULL AND date_cloture IS NULL
        """)
    if role == "rh" and "cantine" in modules:
        # Unapproved meals plus approved/addition or attribution mail actions not yet sent.
        counts["cantine"] = count("""
            SELECT (SELECT count(*) FROM consulteo.cantine
                    WHERE rajout IS TRUE AND validation IS FALSE
                      AND date >= :week_start AND date < :week_end)
                 + (SELECT count(*) FROM consulteo.cantine_mail_actions
                    WHERE completed_at IS NULL
                      AND date >= :week_start AND date < :week_end)
        """, {"week_start":week_start,"week_end":week_end})
    if role == "rh" and "consultation" in modules:
        counts["consultation"] = count("""
            SELECT count(*) FROM consulteo.rdvostie WHERE validation_rh IS FALSE
              AND COALESCE(validation_date,rdv_manager) >= :start_today
              AND COALESCE(validation_date,rdv_manager) < :end_today
        """, {"start_today":start_today,"end_today":end_today})
    if role in SERVICE_TYPES and "services-rh" in modules:
        counts["services-rh"] = count("""
            SELECT count(*) FROM consulteo.rh_service_requests
            WHERE type_dossier=:kind AND statut='en_attente'
        """, {"kind": SERVICE_TYPES[role]})
    if role == "rh" and "administration" in modules:
        # Disabled users are not new registrations. Use the registration audit
        # and exclude accounts already activated, even if subsequently disabled.
        counts["administration"] = count("""
            SELECT count(*) FROM consulteo.app_users u
            WHERE u.deleted_at IS NULL AND u.is_active IS FALSE AND u.last_login_at IS NULL
              AND EXISTS (SELECT 1 FROM consulteo.audit_logs a
                  WHERE a.module='users' AND a.action='create' AND a.entity_type='app_user'
                    AND a.entity_id=u.user_id::text
                    AND a.summary='Demande de création de compte à valider par RH')
              AND NOT EXISTS (SELECT 1 FROM consulteo.audit_logs a
                  WHERE a.module='users' AND a.action='update' AND a.entity_type='app_user'
                    AND a.entity_id=u.user_id::text AND a.after_data->>'is_active'='true')
        """)
    return counts
