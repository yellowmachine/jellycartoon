#!/bin/bash
# The app's roles, once, when the database is made (Postgres' /docker-entrypoint-initdb.d in
# compose.yaml; by hand in production, see docs/…/seilide/produccion.md): the app's (nube_app) and
# Better Auth's (nube_auth, #682), neither the tables' owner, who makes them in the migrations
# (MIGRATE_DATABASE_URL): so row-level security applies to the app (family.schema.ts). What each
# may do, scripts/permisos.sql, given after each migration (scripts/migrate.ts).
set -euo pipefail

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
	CREATE ROLE ${APP_DB_USER} WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${APP_DB_PASSWORD}';
	GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${APP_DB_USER};
	CREATE ROLE ${AUTH_DB_USER} WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${AUTH_DB_PASSWORD}';
	GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ${AUTH_DB_USER};
EOSQL
