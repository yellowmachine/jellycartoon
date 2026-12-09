import { and, eq, sql } from 'drizzle-orm';
import { savedPlace } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { who } from './trips.ts';

/**
 * Which of their places kept in Viajes they look the weather of the most (El tiempo shows them
 * first): each look one more, and every look half as much this many days later, so that a summer's
 * holiday place does not stay first all year.
 */
export const HALF_LIFE_DAYS = 30;
const DAY_MS = 86_400_000;

/** Its score as of `now`: what it had at `at`, worn down since. */
export function scoreNow(score: number, at: Date | null, now = new Date()) {
	if (!at || score <= 0) return 0;
	return score * 0.5 ** (Math.max(0, now.getTime() - at.getTime()) / DAY_MS / HALF_LIFE_DAYS);
}

/** Its weather looked at once more (El tiempo, Preguntar, the voice, a rule). Only theirs. */
export async function lookedAtWeather(k: Kitchen, placeId: number) {
	const userId = who(k);
	await k.run((tx) =>
		tx
			.update(savedPlace)
			.set({
				// Constants written in (not parameters): Postgres need not guess their type.
				weatherScore: sql`${savedPlace.weatherScore} * power(0.5, extract(epoch from (now() - coalesce(${savedPlace.weatherAt}, now()))) / ${sql.raw(String(DAY_MS / 1000))} / ${sql.raw(String(HALF_LIFE_DAYS))}) + 1`,
				weatherAt: sql`now()`
			})
			.where(and(eq(savedPlace.id, placeId), eq(savedPlace.userId, userId)))
	);
}

/** Their places for El tiempo: the most looked at first; those never, by name. */
export async function placesByWeatherUse(k: Kitchen) {
	const userId = who(k);
	const rows = await k.run((tx) =>
		tx
			.select({
				id: savedPlace.id,
				name: savedPlace.name,
				lat: savedPlace.lat,
				lon: savedPlace.lon,
				score: savedPlace.weatherScore,
				at: savedPlace.weatherAt
			})
			.from(savedPlace)
			.where(eq(savedPlace.userId, userId))
	);
	return byUse(rows).map(({ id, name, lat, lon }) => ({ id, name, lat, lon }));
}

/** The most looked at first (scoreNow), then by name. */
export function byUse<T extends { name: string; score: number; at: Date | null }>(
	rows: T[],
	now = new Date()
) {
	return rows
		.map((r) => ({ r, s: scoreNow(r.score, r.at, now) }))
		.sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name, 'es'))
		.map(({ r }) => r);
}
