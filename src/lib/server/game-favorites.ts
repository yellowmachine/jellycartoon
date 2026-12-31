import { and, desc, eq, gte, inArray, max } from 'drizzle-orm';
import { versionsWith } from 'comun/game-versions.ts';
import { db } from '#lib/server/db/index.ts';
import { game, gameFavorite, gameSession } from '#lib/server/db/schema.ts';
import { SHORTEST } from '#lib/server/game-sessions.ts';
import { gamesOf, SYSTEMS, systemCovers, type Game } from '#lib/server/games.ts';

/**
 * Each person's favourite games. A file is marked, but the game is the favourite: with any of its
 * versions open it shows as one, and is no longer one when it is taken off from any of them.
 */

/** The files a person marked, the newest first; of one console, or of all. */
const marked = (userId: string, system?: string) =>
	db
		.select({ system: game.system, file: game.file, at: gameFavorite.createdAt })
		.from(gameFavorite)
		.innerJoin(game, eq(game.id, gameFavorite.gameId))
		.where(and(eq(gameFavorite.userId, userId), system ? eq(game.system, system) : undefined))
		.orderBy(desc(gameFavorite.createdAt));

const filesOf = (rows: { file: string }[]) => new Set(rows.map((r) => r.file));

/** Of a console's list, the files with a star: those with a version the person marked. */
export async function favoriteFiles(userId: string, system: string) {
	const files = filesOf(await marked(userId, system));
	if (!files.size) return [];
	return versionsWith(system, await gamesOf(system), files).map((versions) => versions[0].file);
}

/** Whether a game is one of the person's, whichever its version. */
export async function isFavorite(userId: string, { system, file }: Pick<Game, 'system' | 'file'>) {
	const files = filesOf(await marked(userId, system));
	if (!files.size || files.has(file)) return files.has(file);
	const [versions] = versionsWith(system, await gamesOf(system), new Set([file]));
	return versions?.some((g) => files.has(g.file)) ?? false;
}

/** Marks a game, or takes it off with all its versions; false if there is no such game. */
export async function setFavorite(userId: string, gameId: number, on: boolean) {
	const [row] = await db.select().from(game).where(eq(game.id, gameId));
	if (!row) return false;
	if (on) {
		if (!(await isFavorite(userId, row)))
			await db.insert(gameFavorite).values({ userId, gameId }).onConflictDoNothing();
		return true;
	}
	const [versions] = versionsWith(row.system, await gamesOf(row.system), new Set([row.file]));
	const files = [row.file, ...(versions ?? []).map((g) => g.file)];
	await db.delete(gameFavorite).where(
		and(
			eq(gameFavorite.userId, userId),
			inArray(
				gameFavorite.gameId,
				db
					.select({ id: game.id })
					.from(game)
					.where(and(eq(game.system, row.system), inArray(game.file, files)))
			)
		)
	);
	return true;
}

/**
 * The person's favourites of every console, those played last first, whatever the version; then
 * those never played, the last marked first. Those whose file is not there now are left out.
 */
export async function favoriteGames(userId: string) {
	const rows = await marked(userId);
	if (!rows.length) return [];
	const played = await db
		.select({ system: game.system, file: game.file, last: max(gameSession.endedAt) })
		.from(gameSession)
		.innerJoin(game, eq(game.id, gameSession.gameId))
		.where(and(eq(gameSession.userId, userId), gte(gameSession.seconds, SHORTEST)))
		.groupBy(game.system, game.file);
	const lastOf = new Map(played.map((p) => [`${p.system}/${p.file}`, p.last?.getTime() ?? 0]));
	const bySystem = await Promise.all(
		[...Map.groupBy(rows, (r) => r.system)].map(async ([system, own]) => {
			const at = new Map(own.map((r) => [r.file, r.at.getTime()]));
			const found = versionsWith(system, await gamesOf(system), filesOf(own)).map((versions) => {
				const chosen = versions
					.filter((g) => at.has(g.file))
					.sort((a, b) => at.get(b.file)! - at.get(a.file)!)[0];
				return {
					game: chosen,
					marked: at.get(chosen.file)!,
					played: Math.max(...versions.map((g) => lastOf.get(`${system}/${g.file}`) ?? 0))
				};
			});
			// Not asked to libretro: they were when its page, where it is marked, was opened.
			const covers = await systemCovers(
				system,
				found.map((f) => f.game),
				false
			);
			return found.map((f) => ({ ...f, cover: covers[f.game.file] ?? null }));
		})
	);
	return bySystem
		.flat()
		.sort((a, b) => b.played - a.played || b.marked - a.marked)
		.map(({ game: g, cover }) => ({
			system: g.system,
			console: SYSTEMS[g.system].name,
			file: g.file,
			title: g.title,
			cover
		}));
}
