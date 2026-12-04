-- What the app's roles may do in the database: use the rows of the tables, never make or change
-- them (the migrations, as their owner), so that row-level security applies to them
-- (family.schema.ts). The one place it is said: given after each migration (scripts/migrate.ts,
-- src/lib/server/db/permissions.ts) and in the tests (src/lib/server/test-roles.ts).
--
-- psql variables: `app`, the app's role (nube_app); `auth`, Better Auth's (nube_auth); `owner`,
-- the tables' owner (POSTGRES_USER).
-- It runs again on each start: what is here is what the app may do, with the tables there now.

GRANT USAGE ON SCHEMA public TO :"app";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app";

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app";

ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
	GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app";

ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
	GRANT USAGE, SELECT ON SEQUENCES TO :"app";

-- Better Auth's tables (auth.schema.ts), in their own schema (#682, phase 6): its role's, all of
-- them (sessions, passwords, tokens). Its own schema only: the families' rows, never.
GRANT USAGE ON SCHEMA auth TO :"auth";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO :"auth";

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA auth TO :"auth";

-- For now, the app may still do with them what it did in public, until it has moved to Better
-- Auth's role all it does with them; then, only some columns of `user`.
GRANT USAGE ON SCHEMA auth TO :"app";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA auth TO :"app";
