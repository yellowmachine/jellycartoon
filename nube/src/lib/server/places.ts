import { findPlaces, type Place } from 'comun/weather.ts';
import { findByName } from 'comun/saved-places.ts';
import { orsKey } from '#lib/server/family-settings.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { orsFor } from '#lib/server/road/ors.ts';

/**
 * A town or city by its name, for the weather: «Dónde vivís» (Ajustes) and the voice's. With the
 * family's openrouteservice key, its search, which understands the whole phrase («velez rubio
 * almeria», as the road mode); without it, or if it fails or finds nothing, Open-Meteo's, which
 * takes only the name. Either way, its point: the weather is always Open-Meteo's.
 */
export async function findPlacesFor(k: Kitchen, name: string, count = 5): Promise<Place[]> {
	if (await orsKey(k)) {
		const found = await orsFor(k)
			.searchTowns(name, count)
			.catch((error) => {
				console.warn(`[tiempo] openrouteservice no buscó «${name}»: se busca en Open-Meteo`, error);
				return [];
			});
		if (found.length) return found;
	}
	return findPlaces(name, count);
}

/**
 * The place of a weather asked by name (Preguntar, the voice): one of their places kept in Viajes
 * first, matched as the road mode does («la casa del pueblo», «el trabajo»), else a town or city by that name, one in Spain if
 * there is one («Toledo» is first in Ohio). Without anyone known (a satellite that did not tell who
 * spoke), only towns.
 */
export async function findWeatherPlace(k: Kitchen, said: string): Promise<Place | null> {
	// Loaded here: Viajes brings its maps' settings, which the weather's other users never need.
	const { listSavedPlaces } = await import('#lib/server/trips/places.ts');
	const saved = k.userId ? await listSavedPlaces(k).catch(() => []) : [];
	const mine = findByName(saved, said);
	if (mine) {
		// One more look at it: El tiempo shows it sooner (place-use.ts).
		const { lookedAtWeather } = await import('#lib/server/trips/place-use.ts');
		await lookedAtWeather(k, mine.id).catch((error) =>
			console.warn('[tiempo] No se apuntó el uso del sitio', String(error))
		);
		return {
			name: mine.name,
			region: null,
			country: null,
			lat: mine.at[1],
			lon: mine.at[0],
			exact: true
		};
	}
	const found = await findPlacesFor(k, said, 10).catch(() => []);
	return found.find((p) => p.country === 'España') ?? found[0] ?? null;
}
