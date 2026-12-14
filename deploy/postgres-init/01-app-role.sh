#!/bin/sh
# Runs once, when the database volume is created. Creates the role the API
# connects as. It must not be a superuser nor have BYPASSRLS: row level
# security is skipped for both, and the tenant isolation would be decoration.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --set=app_password="$APP_DB_PASSWORD" <<'SQL'
CREATE ROLE my_wedding LOGIN PASSWORD :'app_password' CREATEDB NOSUPERUSER NOBYPASSRLS;
SQL
