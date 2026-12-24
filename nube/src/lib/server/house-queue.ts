import { findByName, nameIndex, type NameIndex } from 'comun/by-name.ts';
import type { HouseQueue, HouseQueues } from 'comun/house-queue.ts';
import type { HouseOffer } from '#lib/house-queue.ts';
import { askHouse, HouseProblem } from './house.ts';
import { bucketOf, ownTracks, type OwnFolderTrack } from './own-music.ts';
import { streamFor } from './radio.ts';
import { controlSpeakers } from './speakers.ts';

/**
 * «Seguir aquí» (#801): what sounds in the house, with its queue, found by title and artist in the
 * family's bucket («Tu música»): the house's own files are not used, so it goes on with the house
 * off. The other way round than a rule's «sigue con mi música en casa» (#700).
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

async function offerOf(familyId: string, q: HouseQueue): Promise<HouseOffer | null> {
	const { where, device, repeat, index, positionSec } = q;
	const base = { where, device, repeat, index, positionSec };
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

/** What sounds in the house now; nothing, too, without a house, asleep, or from before this. */
export async function houseOffers(who: Who, familyId: string): Promise<HouseOffer[]> {
	let queues: HouseQueue[];
	try {
		({ queues } = await askHouse<HouseQueues>(who.id, who.email, '/musica/cola', {}, 8_000));
	} catch (err) {
		if (err instanceof HouseProblem) return [];
		throw err;
	}
	const offers = await Promise.all(queues.map((q) => offerOf(familyId, q)));
	return offers.filter((o) => o !== null);
}

/**
 * Once it sounds here, the house pauses: its speakers at once, a browser at its next save (15 s at
 * most). `resume`, only the speakers: «Que siga también en casa». Null, done; or why not.
 */
export async function pauseHouse(
	who: Who,
	where: HouseOffer['where'],
	action: 'pause' | 'resume'
): Promise<string | null> {
	if (where === 'altavoces') return controlSpeakers(who, action);
	try {
		await askHouse(who.id, who.email, '/musica/cola', {
			method: 'POST',
			body: JSON.stringify({ action: 'pause' })
		});
		return null;
	} catch (err) {
		if (!(err instanceof HouseProblem)) throw err;
		return err.message;
	}
}
