import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { fromCloud } from '#lib/server/media-api.ts';
import { soundingNow } from '#lib/server/sounding.ts';
import type { SoundingNow } from 'comun/sounding.ts';

/**
 * What sounds in the house now (#708), for Seilide's rules: «salvo que haya algo sonando». In the
 * family's name, with no person (a rule of the house's has none).
 */
export const GET: RequestHandler = async ({ request }) => {
	await fromCloud(request);
	return json({ sounding: await soundingNow() } satisfies SoundingNow);
};
