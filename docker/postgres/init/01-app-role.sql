-- The application connects as a role that is neither a superuser nor BYPASSRLS.
-- Row level security does not apply to superusers, so connecting as "postgres"
-- would silently turn the last tenant barrier off (see docs/adr/0003).
--
-- Runs automatically on a fresh data volume. On an existing volume, run it once:
--   docker compose exec db psql -U postgres -f /docker-entrypoint-initdb.d/01-app-role.sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'my_wedding') THEN
    CREATE ROLE my_wedding LOGIN PASSWORD 'my_wedding' CREATEDB NOSUPERUSER NOBYPASSRLS;
  END IF;
END
$$;
