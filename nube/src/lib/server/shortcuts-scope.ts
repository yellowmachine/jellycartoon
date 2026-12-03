import { and, asc, eq, max, sql } from 'drizzle-orm';
import { shortcut } from './db/user.schema.ts';
import { userScope, type AnyDb } from './family-scope.ts';
import { MAX_SHORTCUT_NAME, MAX_SHORTCUTS, pinnablePath, type Shortcut } from '#lib/shortcuts.ts';

export type { Shortcut };

/** Only an https address is kept as its picture. */
const iconOf = (raw: string | null | undefined) => {
	if (!raw || raw.length > 500) return null;
	try {
		return new URL(raw).protocol === 'https:' ? raw : null;
	} catch {
		return null;
	}
};

/** Why one was not pinned, to say so. */
export class ShortcutProblem extends Error {}

/**
 * A person's shortcuts (#691): theirs only, by Postgres too (`userRows`). Apart, to be tested on
 * PGlite.
 */
export function shortcutsScope(db: AnyDb, { role }: { role?: string } = {}) {
	const asUser = userScope(db, { role });
	return {
		/** In their order. */
		list: (userId: string): Promise<Shortcut[]> =>
			asUser(userId, (tx) =>
				tx
					.select({
						id: shortcut.id,
						path: shortcut.path,
						name: shortcut.name,
						icon: shortcut.icon
					})
					.from(shortcut)
					.where(eq(shortcut.userId, userId))
					.orderBy(asc(shortcut.position), asc(shortcut.id))
			),
		/** At the end; already pinned, as it was. Throws a ShortcutProblem. */
		pin: (
			userId: string,
			input: { path: string; name: string; icon?: string | null }
		): Promise<Shortcut> =>
			asUser(userId, async (tx) => {
				const path = pinnablePath(input.path);
				if (!path) throw new ShortcutProblem('Esta página no se puede anclar');
				const name = input.name.trim().slice(0, MAX_SHORTCUT_NAME);
				if (!name) throw new ShortcutProblem('Falta el nombre');
				const [had] = await tx
					.select({
						id: shortcut.id,
						path: shortcut.path,
						name: shortcut.name,
						icon: shortcut.icon
					})
					.from(shortcut)
					.where(and(eq(shortcut.userId, userId), eq(shortcut.path, path)));
				if (had) return had;
				const [{ n, last } = { n: 0, last: null }] = await tx
					.select({ n: sql<number>`count(*)::int`, last: max(shortcut.position) })
					.from(shortcut)
					.where(eq(shortcut.userId, userId));
				if (n >= MAX_SHORTCUTS)
					throw new ShortcutProblem(`Ya tienes ${MAX_SHORTCUTS}: quita alguno en Ajustes`);
				const [made] = await tx
					.insert(shortcut)
					.values({ userId, path, name, icon: iconOf(input.icon), position: (last ?? -1) + 1 })
					.returning({
						id: shortcut.id,
						path: shortcut.path,
						name: shortcut.name,
						icon: shortcut.icon
					});
				return made!;
			}),
		rename: (userId: string, id: number, name: string) =>
			asUser(userId, async (tx) => {
				if (!Number.isInteger(id)) return;
				const trimmed = name.trim().slice(0, MAX_SHORTCUT_NAME);
				if (!trimmed) return;
				await tx
					.update(shortcut)
					.set({ name: trimmed })
					.where(and(eq(shortcut.userId, userId), eq(shortcut.id, id)));
			}),
		/** One place before (-1) or after (1): it swaps places with its neighbour. */
		move: (userId: string, id: number, by: -1 | 1) =>
			asUser(userId, async (tx) => {
				if (!Number.isInteger(id)) return;
				const rows = await tx
					.select({ id: shortcut.id })
					.from(shortcut)
					.where(eq(shortcut.userId, userId))
					.orderBy(asc(shortcut.position), asc(shortcut.id));
				const at = rows.findIndex((r) => r.id === id);
				const to = at + by;
				if (at < 0 || to < 0 || to >= rows.length) return;
				[rows[at], rows[to]] = [rows[to]!, rows[at]!];
				// Numbered again from 0: also mends ties left by older rows.
				for (const [position, r] of rows.entries())
					await tx
						.update(shortcut)
						.set({ position })
						.where(and(eq(shortcut.userId, userId), eq(shortcut.id, r.id)));
			}),
		remove: (userId: string, id: number) =>
			asUser(userId, async (tx) => {
				if (!Number.isInteger(id)) return;
				await tx.delete(shortcut).where(and(eq(shortcut.userId, userId), eq(shortcut.id, id)));
			})
	};
}
