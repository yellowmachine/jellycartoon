import { asc, eq, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { screensaverSet } from '#lib/server/db/schema.ts';
import { getAppSetting, setAppSetting } from '#lib/server/app-settings.ts';

/**
 * The TV view's screensaver (#706): on or off, and its sets of series and films, of which only one
 * is active. With none active there is no screensaver.
 */

export interface ScreensaverSet {
	id: number;
	name: string;
	seriesIds: number[];
	movieIds: number[];
	active: boolean;
}

export const MAX_SET_NAME = 40;

export const screensaverOn = async () => (await getAppSetting('screensaver')) === '1';

export const setScreensaverOn = (on: boolean) => setAppSetting('screensaver', on ? '1' : null);

export const listSets = (): Promise<ScreensaverSet[]> =>
	db
		.select({
			id: screensaverSet.id,
			name: screensaverSet.name,
			seriesIds: screensaverSet.seriesIds,
			movieIds: screensaverSet.movieIds,
			active: screensaverSet.active
		})
		.from(screensaverSet)
		.orderBy(asc(screensaverSet.name));

/** What passes now: the active set, if it is on; null, no screensaver. */
export async function shownSet() {
	if (!(await screensaverOn())) return null;
	const [set] = (await listSets()).filter((s) => s.active);
	return set && (set.seriesIds.length || set.movieIds.length) ? set : null;
}

const ids = (list: unknown[]) => [
	...new Set(list.map(Number).filter((n) => Number.isInteger(n) && n > 0))
];

/** New, or `id` changed. The first one made is the active one. */
export async function saveSet(input: {
	id?: number;
	name: string;
	seriesIds: unknown[];
	movieIds: unknown[];
}) {
	const name = input.name.trim().slice(0, MAX_SET_NAME);
	if (!name) throw new Error('Ponle un nombre');
	const values = { name, seriesIds: ids(input.seriesIds), movieIds: ids(input.movieIds) };
	if (!values.seriesIds.length && !values.movieIds.length)
		throw new Error('Elige al menos una serie o una película');
	try {
		if (input.id) {
			await db.update(screensaverSet).set(values).where(eq(screensaverSet.id, input.id));
			return input.id;
		}
		const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(screensaverSet);
		const [row] = await db
			.insert(screensaverSet)
			.values({ ...values, active: count === 0 })
			.returning({ id: screensaverSet.id });
		return row!.id;
	} catch (error) {
		if (String((error as { cause?: unknown })?.cause ?? error).includes('unique'))
			throw new Error(`Ya hay un set llamado «${name}»`, { cause: error });
		throw error;
	}
}

export const deleteSet = (id: number) => db.delete(screensaverSet).where(eq(screensaverSet.id, id));

/** Only this one active. */
export const activateSet = (id: number) =>
	db.update(screensaverSet).set({ active: sql`${screensaverSet.id} = ${id}` });
