import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { askedFiles } from 'comun/game-list.ts';
import { coversOf } from '#lib/server/game-pages.ts';

/** The boxes of the games shown now (`files`), by file: those missing, fetched from libretro first. */
export const POST: RequestHandler = async ({ params, request }) =>
	json(await coversOf(params.system, askedFiles(await request.json().catch(() => null))));
