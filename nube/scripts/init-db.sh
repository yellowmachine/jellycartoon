#!/bin/bash
# The app's role, once, when the database is made (Postgres' /docker-entrypoint-initdb.d in
# compose.yaml; by hand in production, see docs/…/seilide/produccion.md). Not the tables' owner, who makes them in the
# migrations (MIGRATE_DATABASE_URL): so row-level security applies to the app (family.schema.ts).
# What it may do, permisos.sql, mounted beside this (not in the folder: Postgres would run it alone).
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
	CREATE ROLE ${APP_DB_USER} WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${APP_DB_PASSWORD}';
	GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${APP_DB_USER};
EOSQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
	-v app="$APP_DB_USER" -v owner="$POSTGRES_USER" -f /seilide/permisos.sql
