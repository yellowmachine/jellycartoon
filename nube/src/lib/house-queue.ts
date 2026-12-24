import type { RadioStream } from 'comun/radio.ts';
import type { HouseQueue } from 'comun/house-queue.ts';
import type { OwnFolderTrack } from '#lib/server/own-music.ts';

/**
 * «Seguir aquí» (#801): what sounds in the house, as it can go on here, from «Tu música» (the
 * family's bucket) alone. Its songs already found there, for the tap to sound at once: a browser
 * that waits for the house between the tap and the sound may not let it sound.
 */
export interface HouseOffer extends Pick<HouseQueue, 'where' | 'device' | 'repeat' | 'index'> {
	/** The one on, as the house says it. */
	title: string;
	artist: string;
	positionSec: number;
	radio: RadioStream | null;
	/** In the house's order; `track` null, not in the bucket. */
	songs: { track: OwnFolderTrack | null; durationSec: number | null }[];
}

/** «En casa», «En la TV». */
export const placeOf = (o: Pick<HouseOffer, 'where' | 'device'>) =>
	o.where === 'altavoces' || !o.device ? 'En casa' : `En ${o.device}`;

/**
 * Where the house is in the queue `elapsedSec` after it was told, and those that can sound here from
 * there: the one on where it was, or, if it is not here, the next one that is, from its beginning
 * (none after it, from the first). `missing`, how many are not. Null, none is, or the house's
 * queue has ended meanwhile.
 */
export function placeNow(
	o: Pick<HouseOffer, 'songs' | 'index' | 'positionSec' | 'repeat'>,
	elapsedSec: number,
	plays: (track: OwnFolderTrack) => boolean = () => true
) {
	let at = o.index;
	let positionSec = o.positionSec + Math.max(elapsedSec, 0);
	for (;;) {
		const length = o.songs[at]?.durationSec;
		// Without its length, it is taken as still on.
		if (!length || positionSec < length) break;
		positionSec -= length;
		at++;
		if (at < o.songs.length) continue;
		if (!o.repeat) return null;
		at = 0;
	}
	const here = o.songs.flatMap((s, i) =>
		s.track && plays(s.track) ? [{ i, track: s.track }] : []
	);
	if (!here.length) return null;
	const start = Math.max(
		here.findIndex((h) => h.i >= at),
		0
	);
	return {
		tracks: here.map((h) => h.track),
		start,
		startSec: here[start]!.i === at ? positionSec : 0,
		missing: o.songs.length - here.length
	};
}
