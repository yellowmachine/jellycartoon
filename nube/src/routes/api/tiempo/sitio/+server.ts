import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { lookedAtWeather } from '#lib/server/trips/place-use.ts';

/**
 * One of their places' chips tapped in El tiempo (`?id=`): one more look at it, for the order of
 * the chips (place-use.ts). Sent by the tap, not by loading the page: hovering a chip preloads it.
 */
export const POST: RequestHandler = async ({ url, locals }) => {
	const id = Number(url.searchParams.get('id') || NaN);
	if (!Number.isInteger(id)) error(400, 'Petición no válida');
	await lookedAtWeather(await kitchenOf(locals.user!.id), id);
	return new Response(null, { status: 204 });
};
