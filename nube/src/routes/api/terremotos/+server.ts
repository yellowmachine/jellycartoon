import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { earthquakesNear } from '#lib/server/earthquakes.ts';
import { familyPlace } from '#lib/server/family-settings.ts';
import { kitchenOf } from '#lib/server/fridge.ts';

/** Earthquakes near where the family lives (#795), for the banner. None without «Dónde vivís». */
export const GET: RequestHandler = async ({ locals }) => {
	const place = await familyPlace(await kitchenOf(locals.user!.id));
	return json(place ? await earthquakesNear([place.lon, place.lat]) : []);
};
