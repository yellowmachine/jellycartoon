import { count, countDistinct, desc, eq, gt, lt, sql } from 'drizzle-orm';
import { backupRun } from './db/backup.schema.ts';
import { family, house } from './db/family.schema.ts';
import { session, user } from './db/auth.schema.ts';
import { waitlist } from './db/waitlist.schema.ts';
import type { AnyDb } from './family-scope.ts';

/** Who has come in lately: a session used (Better Auth refreshes it once a day) in these days. */
export const ACTIVE_DAYS = 30;
/** A night's copy is late after this long without a good one: a day and a bit. */
export const BACKUP_LATE_HOURS = 26;
/**
 * The copies made before a deploy (#392, `<app>-despliegue`): when there is one, not every night,
 * so only a failed one is an alarm, never their age.
 */
export const isDeployCopy = (name: string) => name.endsWith('-despliegue');
/** The runs shown of each app, and those kept: a week's. */
const RUNS_SHOWN = 7;
const RUNS_KEPT_DAYS = 30;

/** A person, and the last day they came in (/admin, «Última vez»). */
export interface LastSeen {
	id: string;
	name: string;
	email: string;
	/** Their newest session's last use: Better Auth refreshes it once a day, so it says the day. */
	lastSeen: Date | null;
	/** That session's browser, as it said it. */
	userAgent: string | null;
}

export interface BackupRun {
	ok: boolean;
	log: string;
	createdAt: Date;
}

export interface AppBackups {
	name: string;
	/** Its last good copy, if any. */
	lastOk: BackupRun | null;
	/** Its last runs, newest first. */
	runs: BackupRun[];
	/** Its last run failed, or no good one for BACKUP_LATE_HOURS. */
	alarm: boolean;
}

/**
 * The service's administrator's view (/admin), and the copies' reports (/api/admin/copias). The
 * families' tables are read in a transaction with `app.is_admin` (their `adminReads` policies,
 * family.schema.ts): counts of every family's, never written. Sessions, in Better Auth's tables,
 * as its role (`authDb`, #682). `role`: the tests' non-owner role.
 */
export function adminScope(
	db: AnyDb,
	{ role, authDb = db }: { role?: string; authDb?: AnyDb } = {}
) {
	const asAdmin = <T>(fn: (tx: AnyDb) => Promise<T>): Promise<T> =>
		db.transaction(async (tx) => {
			if (role) await tx.execute(sql`select set_config('role', ${role}, true)`);
			await tx.execute(sql`select set_config('app.is_admin', 'true', true)`);
			return fn(tx as unknown as AnyDb);
		});

	return {
		/** Every family's id: for what goes through all of them (kms-migrate.ts). */
		async familyIds() {
			const rows = await asAdmin((tx) => tx.select({ id: family.id }).from(family));
			return rows.map((r) => r.id);
		},
		async counts() {
			const since = new Date(Date.now() - ACTIVE_DAYS * 24 * 60 * 60 * 1000);
			const [active] = await authDb
				.select({ n: countDistinct(session.userId) })
				.from(session)
				.where(gt(session.updatedAt, since));
			return asAdmin(async (tx) => {
				const [[families], [houses], [users], [waiting]] = await Promise.all([
					tx.select({ n: count() }).from(family),
					tx.select({ n: count() }).from(house),
					tx.select({ n: count() }).from(user),
					tx.select({ n: count() }).from(waitlist).where(eq(waitlist.status, 'pending'))
				]);
				return {
					families: families.n,
					houses: houses.n,
					users: users.n,
					active: active.n,
					waiting: waiting.n
				};
			});
		},

		/**
		 * «Última vez»: every account, with the last day they came in and from what; the most recent
		 * first, those never in (or whose sessions have expired and gone) last. Only when, never what
		 * they did.
		 */
		async lastSeen(): Promise<LastSeen[]> {
			// Every name with its table: Drizzle writes a column bare, and inside the subquery
			// "id" would be the session's.
			const newest = (what: string) =>
				sql.raw(`select ${what} from "auth"."session" s where s.user_id = "user"."id"`);
			// Only Better Auth's tables: as its role.
			const rows = await authDb
				.select({
					id: user.id,
					name: user.name,
					email: user.email,
					// As the column reads it (UTC): a bare max() would be read as local time.
					lastSeen: sql<Date | null>`(${newest('max(s.updated_at)')})`.mapWith(session.updatedAt),
					userAgent: sql<
						string | null
					>`(${newest('s.user_agent')} order by s.updated_at desc limit 1)`
				})
				.from(user)
				.orderBy(sql`(${newest('max(s.updated_at)')}) desc nulls last`, user.name);
			return rows.map((r) => ({ ...r, lastSeen: r.lastSeen ? new Date(r.lastSeen) : null }));
		},

		/** Each app that has reported, by name, with its last week's runs. */
		async backups(now = new Date()): Promise<AppBackups[]> {
			const rows = await db
				.select({
					name: backupRun.name,
					ok: backupRun.ok,
					log: backupRun.log,
					createdAt: backupRun.createdAt
				})
				.from(backupRun)
				.orderBy(backupRun.name, desc(backupRun.createdAt));
			const byName = new Map<string, BackupRun[]>();
			for (const { name, ...run } of rows) byName.set(name, [...(byName.get(name) ?? []), run]);
			const late = now.getTime() - BACKUP_LATE_HOURS * 60 * 60 * 1000;
			return [...byName].map(([name, runs]) => {
				const lastOk = runs.find((r) => r.ok) ?? null;
				return {
					name,
					lastOk,
					runs: runs.slice(0, RUNS_SHOWN),
					alarm:
						!runs[0].ok || (!isDeployCopy(name) && (!lastOk || lastOk.createdAt.getTime() < late))
				};
			});
		},

		/** A copy's report; the ones of over a month ago, gone. */
		async recordBackup(run: { name: string; ok: boolean; log: string }) {
			await db.insert(backupRun).values(run);
			await db
				.delete(backupRun)
				.where(
					lt(backupRun.createdAt, new Date(Date.now() - RUNS_KEPT_DAYS * 24 * 60 * 60 * 1000))
				);
		}
	};
}
