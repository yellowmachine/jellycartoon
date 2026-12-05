import { inArray } from 'drizzle-orm';
import { ownTrack } from './db/schema.ts';
import type { Kitchen } from './fridge.ts';

/**
 * Songs of the family's «Tu música» by their ids, as the house looks for them by name (#700): their
 * title, artist and length; those not its own, left out (the family's rows only, by `k`).
 */
export async function ownSongNames(k: Kitchen, ids: number[]) {
	const names = new Map<number, { title: string; artist: string; durationSec: number | null }>();
	if (!ids.length) return names;
	const rows = await k.run((tx) =>
		tx
			.select({
				id: ownTrack.id,
				title: ownTrack.title,
				artist: ownTrack.artist,
				durationSec: ownTrack.durationSec
			})
			.from(ownTrack)
			.where(inArray(ownTrack.id, ids))
	);
	for (const { id, ...song } of rows) names.set(id, song);
	return names;
}
