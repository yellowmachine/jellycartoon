import { error } from '@sveltejs/kit';
import { stationBySlug } from 'comun/radio.ts';
import { stationHeadlines } from '#lib/server/radio-news.ts';
import { stationsInfo } from '#lib/server/radio.ts';
import type { PageServerLoad } from './$types';

/**
 * A station's own page (#691): `/radio/cope`, for a shortcut to it. Its logo as Radio Browser has
 * it, and its headlines (#387) if it has a feed, coming after the page: a slow feed does not hold it.
 */
export const load: PageServerLoad = async ({ params }) => {
	const station = stationBySlug(params.emisora);
	if (!station) error(404, 'No conocemos esa emisora');
	const info = await stationsInfo();
	return {
		station,
		info: info?.[station.uuid] ?? null,
		headlines: station.feed ? stationHeadlines(station.uuid).catch(() => null) : null
	};
};
