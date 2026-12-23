import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { askedFiles } from 'comun/game-list.ts';
import { coversOf } from '#lib/server/game-pages.ts';
import { cloudPerson } from '#lib/server/media-api.ts';

/** The boxes of some of a console's games (`files`): those missing are fetched from libretro first. */
export const POST: RequestHandler = async ({ params, request }) => {
	await cloudPerson(request);
	return json(await coversOf(params.system, askedFiles(await request.json().catch(() => null))));
};
