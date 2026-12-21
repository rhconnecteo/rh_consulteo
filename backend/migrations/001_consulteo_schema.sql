-- Consulteo : exécuter sur la bonne base, après sauvegarde et arrêt du backend.
-- Ce bloc DO est atomique : toute erreur annule l'ensemble des déplacements.
-- Il ne supprime, ne copie et ne fusionne aucune donnée.
DO $consulteo_migration$
DECLARE
    item record;
    source_oid oid;
    target_oid oid;
    source_kind "char";
    target_kind "char";
    verb text;
    moved_oid oid;
    original_schema name := pg_catalog.current_schema();
BEGIN
    PERFORM pg_catalog.set_config('lock_timeout', '5s', true);
    PERFORM pg_catalog.pg_advisory_xact_lock(1798027, 1);
    IF original_schema IS NOT NULL
       AND original_schema NOT IN ('public', 'consulteo', 'sanction_rh')
       AND EXISTS (
           SELECT 1 FROM pg_catalog.pg_class c
           JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname=original_schema
             AND c.relname IN ('rdvostie','ostie_presence','blocked_slots',
                 'cantine','cantine_settings','cantine_meals_available',
                 'cantine_addition_snapshots','cantine_mail_actions',
                 'hospitalisations','rh_absences','app_roles','app_users',
                 'audit_logs','rh_information','rh_service_requests')
       )
    THEN
        RAISE EXCEPTION 'Vérifier le schéma historique non standard : %', original_schema;
    END IF;

    -- No changes to the application's global connection search_path.
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='consulteo') THEN
        CREATE SCHEMA consulteo;
    END IF;
    FOR item IN
        SELECT * FROM (VALUES
            ('public','rdvostie','rdvostie','table'),
            ('public','ostie_presence','ostie_presence','table'),
            ('public','blocked_slots','blocked_slots','table'),
            ('public','cantine','cantine','table'),
            ('public','cantine_settings','cantine_settings','table'),
            ('public','cantine_meals_available','cantine_meals_available','table'),
            ('public','cantine_addition_snapshots','cantine_addition_snapshots','table'),
            ('public','cantine_mail_actions','cantine_mail_actions','table'),
            ('public','hospitalisations','hospitalisations','table'),
            ('public','rh_absences','rh_absences','table'),
            ('public','app_roles','app_roles','table'),
            ('public','app_users','app_users','table'),
            ('public','audit_logs','audit_logs','table'),
            ('public','rh_information','rh_information','table'),
            ('public','rh_service_requests','rh_service_requests','table'),
            ('sanction_rh','dossiers','sanction_dossiers','table'),
            ('sanction_rh','demex','sanction_demex','table'),
            ('sanction_rh','decisions','sanction_decisions','table'),
            ('sanction_rh','historique','sanction_historique','table'),
            ('sanction_rh','jours_feries','sanction_jours_feries','table'),
            ('sanction_rh','suivi_etapes','sanction_suivi_etapes','table'),
            ('sanction_rh','v_suivi_dossiers','v_suivi_dossiers','view'),
            ('sanction_rh','v_kpi_sanctions','v_kpi_sanctions','view')
        ) AS mapping(source_schema, source_name, target_name, object_type)
    LOOP
        SELECT c.oid, c.relkind INTO source_oid, source_kind
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname=item.source_schema AND c.relname=item.source_name;

        SELECT c.oid, c.relkind INTO target_oid, target_kind
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='consulteo' AND c.relname=item.target_name;

        IF item.source_name <> item.target_name AND EXISTS (
            SELECT 1 FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='consulteo' AND c.relname=item.source_name
        ) THEN
            RAISE EXCEPTION 'Conflit de nom : consulteo.% existe déjà. Vérifiez la migration manuelle avant de continuer.',
                item.source_name;
        END IF;

        IF source_oid IS NOT NULL AND target_oid IS NOT NULL THEN
            RAISE EXCEPTION 'Conflit : %.% et consulteo.% existent. Aucune fusion automatique.',
                item.source_schema, item.source_name, item.target_name;
        END IF;

        IF (source_oid IS NOT NULL AND NOT (
                (item.object_type='table' AND source_kind IN ('r','p'))
                OR (item.object_type='view' AND source_kind='v')))
           OR (target_oid IS NOT NULL AND NOT (
                (item.object_type='table' AND target_kind IN ('r','p'))
                OR (item.object_type='view' AND target_kind='v')))
        THEN
            RAISE EXCEPTION 'Type inattendu pour %.% / consulteo.%',
                item.source_schema, item.source_name, item.target_name;
        END IF;

        IF source_oid IS NULL THEN
            CONTINUE; -- Object already migrated, or not installed yet.
        END IF;

        verb := CASE WHEN item.object_type='view' THEN 'VIEW' ELSE 'TABLE' END;
        IF item.source_name <> item.target_name THEN
            EXECUTE pg_catalog.format('ALTER %s %I.%I RENAME TO %I',
                verb, item.source_schema, item.source_name, item.target_name);
        END IF;
        EXECUTE pg_catalog.format('ALTER %s %I.%I SET SCHEMA %I',
            verb, item.source_schema, item.target_name, 'consulteo');

        -- Confirm an actual move of the same object, not a data copy.
        SELECT c.oid INTO moved_oid
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='consulteo' AND c.relname=item.target_name;
        IF moved_oid IS DISTINCT FROM source_oid THEN
            RAISE EXCEPTION 'Identité de la relation non conservée : consulteo.%', item.target_name;
        END IF;
        RAISE NOTICE 'Déplacé : %.% -> consulteo.%',
            item.source_schema, item.source_name, item.target_name;
    END LOOP;
    -- Leave the old sanction_rh schema and any unrelated objects untouched.
END;
$consulteo_migration$;
