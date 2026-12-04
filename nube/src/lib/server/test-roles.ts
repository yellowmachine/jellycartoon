import { sql } from 'drizzle-orm';
import { grantRoles } from './db/permissions.ts';
import type { AnyDb } from './family-scope.ts';

/**
 * For the tests on PGlite (not the app's), after the migrations: the app's role, `app_user` (as
 * production's `nube_app`), and Better Auth's, `nube_auth` (its very name: auth-rls.schema.ts names it, #682), with what
 * scripts/permisos.sql gives them and nothing more, as scripts/migrate.ts gives it. PGlite enters
 * as a superuser, whom row-level security does not apply to: a test asks as one of these.
 */
export async function appRole(db: AnyDb, role = 'app_user', authRole = 'nube_auth') {
	await db.execute(sql.raw(`create role ${role} nosuperuser nobypassrls`));
	await db.execute(sql.raw(`create role ${authRole} nosuperuser nobypassrls`));
	await grantRoles(db, { app: role, auth: authRole });
}
