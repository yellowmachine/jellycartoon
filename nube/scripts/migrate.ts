/**
 * Applies pending migrations from ./drizzle, as the database's owner (MIGRATE_DATABASE_URL): the
 * app's role (DATABASE_URL) cannot make tables. Runs before the app starts, in development
 * (`bun run dev`) and in the container (see Dockerfile). Then gives the app's roles what
 * scripts/permisos.sql says, with the tables as they are now (its schemas are made here).
 *
 * Then, with ADMIN_EMAIL, the first family (ADMIN_FAMILY, «Mi casa» without it) and that email's
 * invitation as its administrator (its link, in the log), if it has neither an account nor an open
 * invitation yet: a new install needs no command. Never a password from the environment: it is
 * chosen on signing up, and a deploy does not put an old one back.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { grantRoles } from '../src/lib/server/db/permissions.ts';
import { createFamily, known } from './lib/families.ts';

const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error('MIGRATE_DATABASE_URL is not set');

const client = postgres(url, { max: 1, onnotice: () => {} });
try {
	const db = drizzle(client);
	await migrate(db, { migrationsFolder: 'drizzle' });
	console.log('[migrate] base de datos al día');
	// The app's roles, as their addresses name them (init-db.sh made them).
	const roleOf = (url: string | undefined, otherwise: string) =>
		url ? decodeURIComponent(new URL(url).username) : otherwise;
	const roles = {
		app: roleOf(process.env.DATABASE_URL, 'nube_app'),
		auth: roleOf(process.env.AUTH_DATABASE_URL, 'nube_auth')
	};
	await grantRoles(db, roles);
	console.log(`[migrate] permisos de ${roles.app} y ${roles.auth} al día`);
	const email = process.env.ADMIN_EMAIL?.trim();
	if (email && !(await known(db, email))) {
		const name = process.env.ADMIN_FAMILY?.trim() || 'Mi casa';
		const link = await createFamily(db, name, email);
		console.log(`[migrate] familia «${name}» creada: ${email} crea su cuenta en ${link}`);
	}
} finally {
	await client.end();
}
