-- Run with psql as neondb_owner after Alembic migrations reach head:
--   psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -v DBNAME="neondb" -v RUNTIME_PASSWORD="..." -f scripts/neon-runtime-role.sql
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='aurajournal_runtime') THEN
    CREATE ROLE aurajournal_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'aurajournal_runtime'
             AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
     OR EXISTS (SELECT FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname='aurajournal_runtime')) THEN
    RAISE EXCEPTION 'Review aurajournal_runtime privileges before provisioning';
  END IF;
END $$;
ALTER ROLE aurajournal_runtime WITH PASSWORD :'RUNTIME_PASSWORD';
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON DATABASE :"DBNAME" FROM PUBLIC;
REVOKE ALL ON DATABASE :"DBNAME" FROM aurajournal_runtime;
GRANT CONNECT ON DATABASE :"DBNAME" TO aurajournal_runtime;
REVOKE ALL ON SCHEMA public FROM aurajournal_runtime;
GRANT USAGE ON SCHEMA public TO aurajournal_runtime;
DO $$
DECLARE item text;
BEGIN
  FOREACH item IN ARRAY ARRAY['users','journal_entries','mood_records','journal_images',
                              'journal_image_blobs','journal_photos','auth_sessions','login_attempts',
                              'rate_limit_buckets','weekly_reflections','pixel_art_jobs',
                              'reflection_chats','reflection_chat_messages',
                              'reflection_chat_sources','memoir_titles',
                              'memoir_chapter_titles','annual_recap_personas',
                              'alembic_version'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, aurajournal_runtime', item);
    IF item <> 'alembic_version' THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO aurajournal_runtime', item);
    END IF;
  END LOOP;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
COMMIT;
