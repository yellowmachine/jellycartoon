import { findByName, type NameIndex } from 'comun/by-name.ts';
import type { HouseSong } from 'comun/music.ts';

/**
 * The songs as the house's ids, in order, and where `start` lands among them: the same song, or
 * the next one found (`fromStart`: from its beginning, not where the phone was). `missing`, those
 * of Seilide's not found.
 */
export function placeSongs(songs: HouseSong[], start: number, map: NameIndex) {
	const ids: number[] = [];
	let missing = 0;
	let at = -1;
	let fromStart = false;
	for (const [i, s] of songs.entries()) {
		const id =
			typeof s === 'number'
				? s
				: s.title
					? findByName(map, {
							titles: [s.title],
							artists: [s.artist],
							durationSec: s.durationSec
						})
					: null;
		if (id === null) {
			missing++;
			if (i === start) fromStart = true;
			continue;
		}
		if (at < 0 && i >= start) at = ids.length;
		ids.push(id);
	}
	return { ids, start: Math.max(at, 0), fromStart: fromStart || at < 0, missing };
}
