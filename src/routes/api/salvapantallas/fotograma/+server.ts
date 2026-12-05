import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { screensaverFrame } from '#lib/server/screensaver/frames.ts';
import { shownSet } from '#lib/server/screensaver/sets.ts';

/**
 * A frame at random of the active set (#706), as a JPEG, and what it is in `x-pie` (URI-encoded):
 * «Dragon Ball Z · T2 E14». 404 with none, or nothing ready in it.
 */
export const GET: RequestHandler = async () => {
	const set = await shownSet();
	const found = set && (await screensaverFrame(set));
	if (!found) error(404, 'Sin fotogramas');
	return new Response(new Uint8Array(found.jpeg), {
		headers: {
			'content-type': 'image/jpeg',
			'cache-control': 'no-store',
			'x-pie': encodeURIComponent(found.caption)
		}
	});
};
