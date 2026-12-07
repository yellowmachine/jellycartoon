import { sharedPlace } from 'comun/road/shared-place.ts';
import type { LngLat } from 'comun/road.ts';
import { familyPlace } from '#lib/server/family-settings.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { orsFor } from '#lib/server/road/ors.ts';

/**
 * A place shared from a map («Compartir → Seilide», or «📥 A Seilide» on a map's page), to the
 * question of what to do with it (/compartido/sitio): where it is; with only its name and address
 * (Google's phone app), searched near home as written, then the address alone; not found, what to
 * search, for Carretera's box or Viajes' finder.
 */
export async function placeChooser(text: string, k: Kitchen) {
	const place = await sharedPlace(text);
	const name = place?.name ?? 'Sitio compartido';
	const search = place?.search ?? null;
	const address = search?.split(',').slice(1).join(',').trim() || null;
	const found = (at: LngLat) =>
		chooser({
			nombre: name,
			destino: `${at[0]},${at[1]}`,
			...(address ? { direccion: address } : {})
		});
	if (place?.at) return found(place.at);
	if (search) {
		const { searchPlaces } = orsFor(k);
		const home = await familyPlace(k).catch(() => null);
		const near: LngLat | null = home ? [home.lon, home.lat] : null;
		for (const q of [search, address].filter((q): q is string => Boolean(q))) {
			const [hit] = await searchPlaces(q, near).catch(() => []);
			if (hit) return found(hit.at);
		}
	}
	return chooser({ nombre: name, buscar: search ?? place?.name ?? text });
}

const chooser = (params: Record<string, string>) =>
	`/compartido/sitio?${new URLSearchParams(params)}`;
