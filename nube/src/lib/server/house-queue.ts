import { findByName, nameIndex, type NameIndex } from 'comun/by-name.ts';
import type { HouseQueue, HouseQueues } from 'comun/house-queue.ts';
import type { Home, HouseOffer } from '#lib/house-queue.ts';
import { askHouse, HouseProblem } from './house.ts';
import { tellMusicHouse } from './music-house.ts';
import { bucketOf, ownTracks, type OwnFolderTrack } from './own-music.ts';
import { streamFor } from './radio.ts';
import { ORDERS } from './speakers.ts';

/**
 * «Seguir aquí» (#801): what sounds in the house, with its queue, found by title and artist in the
 * family's bucket («Tu música»): the house's own files are not used, so it goes on with the house
 * off. The same from the music house (#762), asked through one of its satellites. The other way
 * round than a rule's «sigue con mi música en casa» (#700).
 */

type Who = { id: string; email: string };

/** Asked for every little while, with the page open: the names are not read each time. */
const KEEP_MS = 5 * 60_000;
/** Those of a few families at once, the last ones asked for. */
const MAX_FAMILIES = 20;
interface Names {
	at: number;
	index: NameIndex;
	tracks: Map<number, OwnFolderTrack>;
}
const kept = new Map<string, Names>();

async function namesOf(familyId: string): Promise<Names> {
	const known = kept.get(familyId);
	if (known && Date.now() - known.at < KEEP_MS) return known;
	const rows = await ownTracks(familyId);
	const names = {
		at: Date.now(),
		index: nameIndex(
			rows.map(({ track, artists }) => ({
				id: track.id,
				titles: [track.title],
				artists,
				durationSec: track.durationSec
			}))
		),
		tracks: new Map(rows.map(({ track }) => [track.id, track]))
	};
	kept.delete(familyId);
	if (kept.size >= MAX_FAMILIES) kept.delete(kept.keys().next().value!);
	kept.set(familyId, names);
	return names;
}

async function offerOf(familyId: string, home: Home, q: HouseQueue): Promise<HouseOffer | null> {
	const { where, device, repeat, index, positionSec } = q;
	const base = { home, where, device, repeat, index, positionSec };
	if (q.radio) {
		const radio = await streamFor(q.radio.uuid).catch(() => null);
		return radio && { ...base, title: q.radio.name, artist: 'Radio', radio, songs: [] };
	}
	const now = q.songs[index];
	// Without a bucket there is nothing to go on with here.
	if (!now || !(await bucketOf(familyId))) return null;
	const names = await namesOf(familyId);
	return {
		...base,
		title: now.titles[0] ?? 'música',
		artist: now.artists[0] ?? '',
		radio: null,
		songs: q.songs.map((s) => {
			const id = findByName(names.index, s);
			return {
				track: id === null ? null : (names.tracks.get(id) ?? null),
				durationSec: s.durationSec
			};
		})
	};
}

/** Under a music house's 15 s: the page asks again in 30. */
const ASK_MS = 8_000;

/** A request to either house's music, in this person's name; a POST with `body`. */
function ask<T>(who: Who, familyId: string, home: Home, path: string, body?: unknown) {
	const method = body === undefined ? 'GET' : 'POST';
	return home === 'musica'
		? tellMusicHouse<T>(familyId, path, {
				method,
				body,
				person: { userId: who.id, email: who.email },
				timeoutMs: ASK_MS
			})
		: askHouse<T>(
				who.id,
				who.email,
				path,
				body === undefined ? {} : { method, body: JSON.stringify(body) },
				ASK_MS
			);
}

/**
 * What sounds in that house now; nothing, too, without one, asleep, or from before this (or, the
 * music house's, with no satellite connected to ask it).
 */
export async function houseOffers(who: Who, familyId: string, home: Home): Promise<HouseOffer[]> {
	let queues: HouseQueue[];
	try {
		({ queues } = await ask<HouseQueues>(who, familyId, home, '/musica/cola'));
	} catch (err) {
		if (err instanceof HouseProblem) return [];
		throw err;
	}
	const offers = await Promise.all(queues.map((q) => offerOf(familyId, home, q)));
	return offers.filter((o) => o !== null);
}

/**
 * Once it sounds here, the house pauses: its speakers at once, a browser at its next save (15 s at
 * most). `resume`, only the speakers: «Que siga también en casa». Null, done; or why not.
 */
export async function pauseHouse(
	who: Who,
	familyId: string,
	{ home, where }: Pick<HouseOffer, 'home' | 'where'>,
	action: 'pause' | 'resume'
): Promise<string | null> {
	try {
		if (where === 'altavoces') await ask(who, familyId, home, '/musica/snapcast', ORDERS[action]);
		else await ask(who, familyId, home, '/musica/cola', { action: 'pause' });
		return null;
	} catch (err) {
		if (!(err instanceof HouseProblem)) throw err;
		return err.message;
	}
}
