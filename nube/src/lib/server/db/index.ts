import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.ts';
import { AUTH_DATABASE_URL, DATABASE_URL } from '$app/env/private';

if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');
if (!AUTH_DATABASE_URL) throw new Error('AUTH_DATABASE_URL is not set');

const client = postgres(DATABASE_URL, { onnotice: () => {} });

/**
 * As the app's role, to which row-level security applies: the families' tables give nothing
 * outside `withFamily` (family.ts). Better Auth's tables have none.
 */
export const db = drizzle(client, { schema });

/**
 * As Better Auth's role (#682): its tables in the `auth` schema, sessions, passwords and tokens,
 * that the app's role cannot read. Only for Better Auth (auth.ts) and the few that must touch
 * them: the sessions in Ajustes and /admin, a kid's session, trusted devices, a house's ways in.
 */
export const authDb = drizzle(postgres(AUTH_DATABASE_URL, { onnotice: () => {}, max: 5 }), {
	schema
});

export type Db = typeof db;
