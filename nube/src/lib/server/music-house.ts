import { eq } from 'drizzle-orm';
import type { HouseCall, HouseCallMethod, HouseCallResult } from 'comun/house-call.ts';
import { musicHouse, voiceSatellite } from './db/schema.ts';
import { asFamily, withFamily } from './family.ts';
import { openFor, sealFor } from './family-secret.ts';
import { HouseProblem, personHeaders } from './house.ts';
import { createSatelliteTasks, SatelliteSilent } from './plugs/satellite-tasks.ts';
import { nudgeSatellite, presenceOf } from './satellite-live.ts';

/**
 * The family's music house (#762): a second jellycartoon, the one that feeds the snapserver some
 * of its satellites play from (a Raspberry with the music's disk, always on), where the music of
 * those satellites' alarms plays, though the house (the living room) is off. Seilide does not
 * reach it from outside: one of those satellites, in the same network, calls it (house-call.ts in
 * the satellite), as it orders the snapserver for Altavoces (#751). In memory, as those orders.
 */

/** As the house's: a list is quick, the whole catalogue of songs takes longer. */
const CALL_MS = 10_000;
/** The satellite's own time to pass it on, on top. */
const PASS_MS = 5_000;

const KEY = Symbol.for('seilide.casa-musica.llamadas');
const globals = globalThis as unknown as Record<
	symbol,
	ReturnType<typeof createSatelliteTasks<HouseCall, HouseCallResult>> | undefined
>;
const tasks = (globals[KEY] ??= createSatelliteTasks<HouseCall, HouseCallResult>(nudgeSatellite));

/** For /api/satelite/avisos: the calls it has to make. */
export const houseCallsFor = (satelliteId: string) => tasks.pendingFor(satelliteId);
/** For /api/satelite/casa-musica: its answer, only to a call of its own. */
export const houseCallAnswered = tasks.answer;

export interface MusicHouseLink {
	url: string;
	snapserver: string;
	keyStart: string;
	updatedAt: Date;
}

/** For Ajustes: never the key, only how it starts. */
export async function musicHouseLink(userId: string): Promise<MusicHouseLink | null> {
	const [row] = await withFamily(userId, (tx) => tx.select().from(musicHouse));
	if (!row) return null;
	const key = await openFor(row.familyId, row.key);
	return {
		url: row.url,
		snapserver: row.snapserver,
		keyStart: key?.startsWith('casita_') ? `${key.slice(0, 11)}…` : 'no válida: ponla otra vez',
		updatedAt: row.updatedAt
	};
}

/** Its address, its snapserver and its key (null keeps the one there was). */
export async function saveMusicHouse(
	userId: string,
	{ url, snapserver, key }: { url: string; snapserver: string; key: string | null }
) {
	await withFamily(userId, async (tx, { familyId }) => {
		const [row] = await tx.select({ key: musicHouse.key }).from(musicHouse);
		const stored = key ? await sealFor(familyId, key) : row?.key;
		if (!stored) throw new Error('Falta la clave');
		await tx
			.insert(musicHouse)
			.values({ familyId, url, snapserver, key: stored })
			.onConflictDoUpdate({ target: musicHouse.familyId, set: { url, snapserver, key: stored } });
	});
}

export async function forgetMusicHouse(userId: string) {
	await withFamily(userId, (tx, { familyId }) =>
		tx.delete(musicHouse).where(eq(musicHouse.familyId, familyId))
	);
}

/** The family's, with its key read; null without one, or a key that cannot be read. */
async function musicHouseOf(familyId: string) {
	const [row] = await asFamily(familyId, (tx) => tx.select().from(musicHouse));
	if (!row) return null;
	const key = await openFor(familyId, row.key);
	return key ? { url: row.url, snapserver: row.snapserver, key } : null;
}

/** Whether the music house is the one that plays in this satellite's room: its snapserver. */
export async function servesSatellite(familyId: string, satelliteId: string) {
	const [[home], [satellite]] = await asFamily(familyId, (tx) =>
		Promise.all([
			tx.select({ snapserver: musicHouse.snapserver }).from(musicHouse),
			tx
				.select({ snapserver: voiceSatellite.snapserver })
				.from(voiceSatellite)
				.where(eq(voiceSatellite.id, satelliteId))
		])
	);
	return Boolean(home && satellite?.snapserver && satellite.snapserver === home.snapserver);
}

/** The satellites in whose rooms the music house plays: those of its snapserver. */
export async function musicHouseSatellites(familyId: string) {
	return asFamily(familyId, async (tx) => {
		const [home] = await tx.select({ snapserver: musicHouse.snapserver }).from(musicHouse);
		if (!home) return [];
		const rows = await tx
			.select({ id: voiceSatellite.id })
			.from(voiceSatellite)
			.where(eq(voiceSatellite.snapserver, home.snapserver));
		return rows.map((r) => r.id);
	});
}

/** Whether a place (`satelite:<id>`) plays through the music house. */
export async function musicHousePlace(familyId: string, place: string) {
	if (!place.startsWith('satelite:')) return false;
	return servesSatellite(familyId, place.slice('satelite:'.length));
}

/**
 * Its satellites connected now (those playing from its snapserver): `first`, if it is one of
 * them, before the rest.
 */
async function callersOf(familyId: string, snapserver: string, first?: string) {
	const rows = await asFamily(familyId, (tx) =>
		tx
			.select({ id: voiceSatellite.id })
			.from(voiceSatellite)
			.where(eq(voiceSatellite.snapserver, snapserver))
	);
	const { here } = presenceOf(rows.map((r) => r.id));
	return first && here.includes(first) ? [first, ...here.filter((id) => id !== first)] : here;
}

/**
 * A request to the music house's API (`path` under /api/v1), through one of its satellites: in the
 * family's name, or in a person's (`userId` and `email`, as the house's `askHouse`). Its JSON, or a
 * HouseProblem as the house's: `unreachable` when no satellite of its is connected, or the house
 * does not answer them.
 */
export async function tellMusicHouse<T>(
	familyId: string,
	path: string,
	{
		method = 'POST',
		body,
		person,
		satelliteId,
		timeoutMs = CALL_MS
	}: {
		method?: HouseCallMethod;
		body?: unknown;
		person?: { userId: string; email: string };
		/** The one ringing, asked first. */
		satelliteId?: string;
		timeoutMs?: number;
	} = {}
): Promise<T> {
	const home = await musicHouseOf(familyId);
	if (!home) throw new HouseProblem('Tu familia no ha conectado su casa de música');
	const callers = await callersOf(familyId, home.snapserver, satelliteId);
	if (!callers.length)
		throw new HouseProblem(
			'Ningún satélite de la casa de música está conectado para llamarla',
			null,
			true
		);
	const headers = person
		? { 'x-persona': person.email, ...(await personHeaders(person.userId)) }
		: undefined;
	let last: HouseCallResult | null = null;
	// One after another: the first that reaches it.
	for (const satellite of callers) {
		try {
			last = await tasks.ask(
				satellite,
				{
					url: home.url,
					key: home.key,
					method,
					path: `/api/v1${path}`,
					...(body === undefined ? {} : { body }),
					...(headers ? { headers } : {}),
					timeoutMs
				},
				timeoutMs + PASS_MS
			);
		} catch (err) {
			if (err instanceof SatelliteSilent) continue;
			throw err;
		}
		if (last.status !== undefined) break;
	}
	if (!last || last.status === undefined)
		throw new HouseProblem(
			last?.problem ?? 'La casa de música no contesta: ¿está encendida?',
			null,
			true
		);
	if (last.status < 200 || last.status >= 300) {
		const said = (last.body as { message?: unknown } | null)?.message;
		throw new HouseProblem(
			last.status === 401
				? 'La casa de música no acepta la clave: crea otra en su Ajustes → Casa → «Seilide»'
				: typeof said === 'string' && said
					? said
					: `La casa de música contestó ${last.status}`,
			last.status
		);
	}
	return last.body as T;
}
