import path from 'node:path';
import { sql } from 'drizzle-orm';
import type { AnyDb } from './family-scope.ts';

/** The app's permissions, as Postgres' first start and production give them (init-db.sh). */
const PERMISSIONS = path.join(import.meta.dir, '../../../scripts/permisos.sql');

/**
 * For the tests on PGlite (not the app's), after the migrations: the app's role, `app_user` (as
 * production's `nube_app`), with what scripts/permisos.sql gives it and nothing more. PGlite
 * enters as a superuser, whom row-level security does not apply to: a test asks as this one.
 */
export async function appRole(db: AnyDb, role = 'app_user') {
	await db.execute(sql.raw(`create role ${role} nosuperuser nobypassrls`));
	const owner = (await db.execute(sql`select current_user as owner`)) as unknown as {
		rows: { owner: string }[];
	};
	// psql's variables, as init-db.sh gives them: the role and the tables' owner.
	const text = (await Bun.file(PERMISSIONS).text())
		.replaceAll(':"app"', `"${role}"`)
		.replaceAll(':"owner"', `"${owner.rows[0]!.owner}"`);
	const statements = text
		.split('\n')
		.filter((line) => !line.trimStart().startsWith('--'))
		.join('\n')
		.split(';')
		.map((s) => s.trim())
		.filter(Boolean);
	for (const statement of statements) await db.execute(sql.raw(statement));
}
