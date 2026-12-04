/**
 * Applies pending migrations from ./drizzle, as the database's owner (MIGRATE_DATABASE_URL): the
 * app's role (DATABASE_URL) cannot make tables. Runs before the app starts, in development
 * (`bun run dev`) and in the container (see Dockerfile). Then gives that role what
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
import { grantApp } from '../src/lib/server/db/permissions.ts';
import { createFamily, known } from './lib/families.ts';

const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error('MIGRATE_DATABASE_URL is not set');

const client = postgres(url, { max: 1, onnotice: () => {} });
try {
	const db = drizzle(client);
	await migrate(db, { migrationsFolder: 'drizzle' });
	console.log('[migrate] base de datos al día');
	// The app's role, as DATABASE_URL names it (init-db.sh made it).
	const app = process.env.DATABASE_URL
		? decodeURIComponent(new URL(process.env.DATABASE_URL).username)
		: 'nube_app';
	await grantApp(db, app);
	console.log(`[migrate] permisos de ${app} al día`);
	const email = process.env.ADMIN_EMAIL?.trim();
	if (email && !(await known(db, email))) {
		const name = process.env.ADMIN_FAMILY?.trim() || 'Mi casa';
		const link = await createFamily(db, name, email);
		console.log(`[migrate] familia «${name}» creada: ${email} crea su cuenta en ${link}`);
	}
} finally {
	await client.end();
}
