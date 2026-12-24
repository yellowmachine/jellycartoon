import type { NamedSong } from './by-name.ts';

/**
 * What sounds in the house, with its queue (#801, «Seguir aquí»): GET /api/v1/musica/cola, for
 * Seilide to go on with it on the phone. The songs by their names, not their ids: Seilide plays its
 * own, from the family's bucket.
 */
export interface HouseQueue {
	/** The house's speakers (Snapcast), or a browser of this person's in the house's app. */
	where: 'altavoces' | 'navegador';
	/** A browser's, as it is shown: «la TV», «la tablet de la cocina». */
	device: string | null;
	/** A station instead of the songs, by its uuid. */
	radio: { uuid: string; name: string } | null;
	/** In the order they sound, shuffled or not; the first title and artist, those shown. */
	songs: NamedSong[];
	index: number;
	/** Into the one on, when it was told. */
	positionSec: number;
	repeat: boolean;
}

/** Only what sounds: paused is not offered. */
export interface HouseQueues {
	queues: HouseQueue[];
}

/** Told at most, around the one on: a queue with the whole music is not sent whole. */
export const QUEUE_BEFORE = 50;
export const QUEUE_AFTER = 450;

/** Those around `index`, and where it is among them. */
export function around<T>(list: T[], index: number) {
	const from = Math.max(0, index - QUEUE_BEFORE);
	return { list: list.slice(from, index + QUEUE_AFTER), index: index - from };
}
