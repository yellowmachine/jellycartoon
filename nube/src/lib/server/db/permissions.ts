import path from 'node:path';
import { sql, type SQL } from 'drizzle-orm';

/** What the app's role may do (scripts/permisos.sql): the one place it is said. */
const FILE = path.join(import.meta.dir, '../../../../scripts/permisos.sql');

/** A drizzle database, of postgres-js (migrate.ts) or of PGlite (the tests). */
interface Executes {
	execute(query: SQL): Promise<unknown>;
}

/** The rows of a query, whichever driver gave them. */
const rowsOf = <T>(result: unknown) =>
	(Array.isArray(result) ? result : (result as { rows: T[] }).rows) as T[];

/**
 * Gives the app's roles what scripts/permisos.sql says, as the tables' owner (who runs it): after
 * each migration (scripts/migrate.ts), so the tables of the schemas the migrations make are there,
 * and in the tests (test-roles.ts). It can run again and again. `app`: the app's role (nube_app);
 * `auth`: Better Auth's (nube_auth, #682).
 */
export async function grantRoles(db: Executes, { app, auth }: { app: string; auth: string }) {
	for (const role of [app, auth])
		if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error(`Rol raro: ${role}`);
	const [{ owner }] = rowsOf<{ owner: string }>(
		await db.execute(sql`select current_user as owner`)
	);
	// Its psql variables, as `psql -v app=… -v owner=…` would give them.
	const text = (await Bun.file(FILE).text())
		.replaceAll(':"app"', `"${app}"`)
		.replaceAll(':"auth"', `"${auth}"`)
		.replaceAll(':"owner"', `"${owner}"`);
	const statements = text
		.split('\n')
		.filter((line) => !line.trimStart().startsWith('--'))
		.join('\n')
		.split(';')
		.map((s) => s.trim())
		.filter(Boolean);
	for (const statement of statements) await db.execute(sql.raw(statement));
}
