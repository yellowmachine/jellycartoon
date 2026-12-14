import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { HouseProblem } from '#lib/server/house.ts';
import { catalog } from '#lib/server/music.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { musicHousePlace, tellMusicHouse } from '#lib/server/music-house.ts';
import type { AlarmSong } from 'comun/alarms.ts';
import type { MusicAlbum } from 'comun/music.ts';

/** Every song of the music house, through a satellite (#762): longer than a list. */
const CATALOG_MS = 25_000;

/**
 * The songs for an alarm that wakes with one (#703): asked only when «Canción» is chosen, not with
 * the Agenda. Each with the rest of its album after it, as by voice (find-song.ts in the house),
 * so that it rings the same set one way or the other. Those of the house that plays where it is to
 * sound (`lugar`): the music house's (#762, `house`) in the rooms of its satellites, else the
 * house's.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const who = { id: locals.user!.id, email: locals.user!.email };
	const place = url.searchParams.get('lugar') ?? '';
	try {
		const k = await kitchenOf(who.id);
		const fromMusicHouse = await musicHousePlace(k.familyId, place);
		const albums = fromMusicHouse
			? (
					await tellMusicHouse<{ albums: MusicAlbum[] }>(k.familyId, '/musica/catalogo', {
						method: 'GET',
						person: { userId: who.id, email: who.email },
						satelliteId: place.slice('satelite:'.length),
						timeoutMs: CATALOG_MS
					})
				).albums
			: await catalog(who);
		const songs: AlarmSong[] = albums.flatMap((a) =>
			a.tracks.map((t, i) => ({
				id: t.id,
				title: t.title,
				artist: t.artist || a.artist,
				album: a.title,
				then: a.tracks.slice(i + 1).map((n) => n.id)
			}))
		);
		return json({ house: fromMusicHouse ? 'musica' : null, songs });
	} catch (problem) {
		if (problem instanceof HouseProblem) error(503, 'No se llega a la casa');
		throw problem;
	}
};
