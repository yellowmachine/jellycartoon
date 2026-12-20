import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { familyPlace } from '#lib/server/family-settings.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { warningsAt } from '#lib/server/weather-warnings.ts';

/**
 * AEMET's orange and red warnings where the family lives (#780), for the banner on every page.
 * None without «Dónde vivís».
 */
export const GET: RequestHandler = async ({ locals }) => {
	const place = await familyPlace(await kitchenOf(locals.user!.id));
	return json(place ? await warningsAt(place.lat, place.lon) : []);
};
