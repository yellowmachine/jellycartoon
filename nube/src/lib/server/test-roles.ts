import { sql } from 'drizzle-orm';
import { grantApp } from './db/permissions.ts';
import type { AnyDb } from './family-scope.ts';

/**
 * For the tests on PGlite (not the app's), after the migrations: the app's role, `app_user` (as
 * production's `nube_app`), with what scripts/permisos.sql gives it and nothing more, as
 * scripts/migrate.ts gives it. PGlite enters as a superuser, whom row-level security does not
 * apply to: a test asks as this one.
 */
export async function appRole(db: AnyDb, role = 'app_user') {
	await db.execute(sql.raw(`create role ${role} nosuperuser nobypassrls`));
	await grantApp(db, role);
}
