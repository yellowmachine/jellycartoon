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

-- The app's role, of them, only what it shows of a person and what it changes (#682): never a
-- session, a password, a token or a second step's secret. All taken first, as these tables came
-- from public with all of it (and anything given before stays given): then, column by column.
-- `updated_at`, because Drizzle writes it on each change (auth.schema.ts, $onUpdate).
REVOKE ALL ON ALL TABLES IN SCHEMA auth FROM :"app";

GRANT USAGE ON SCHEMA auth TO :"app";

GRANT SELECT (id, name, email, email_verified, created_at, two_factor_enabled)
	ON auth."user" TO :"app";

GRANT UPDATE (name, email_verified, updated_at) ON auth."user" TO :"app";
