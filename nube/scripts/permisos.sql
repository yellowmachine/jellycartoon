-- What the app's role may do in the database: use the rows of the tables, never make or change
-- them (the migrations, as their owner), so that row-level security applies to it
-- (family.schema.ts). The one place it is said: Postgres' first start (init-db.sh), the tests
-- (src/lib/server/test-roles.ts), and production by hand (docs/…/seilide/produccion.md).
--
-- psql variables: `app`, the app's role (nube_app); `owner`, the tables' owner (POSTGRES_USER).
-- It can run again: the tables there now, and those the migrations make from now on.

GRANT USAGE ON SCHEMA public TO :"app";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app";

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app";

ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
	GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app";

ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public
	GRANT USAGE, SELECT ON SEQUENCES TO :"app";
