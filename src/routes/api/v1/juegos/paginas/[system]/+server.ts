import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { consolePage } from '#lib/server/game-pages.ts';
import { cloudPerson } from '#lib/server/media-api.ts';

/** A console's games; their boxes, in `caratulas`, a few at a time. */
export const GET: RequestHandler = async ({ params, request }) => {
	await cloudPerson(request);
	return json(await consolePage(params.system));
};
