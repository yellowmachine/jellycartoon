import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { setOwnKeys } from '#lib/server/own-games.ts';

/**
 * An old computer's game of the family's bucket (#564): its keys on the gamepad, for the whole
 * family, as the house's (comun/game-keys.ts); null, the usual ones.
 */
export const PUT: RequestHandler = async ({ params, request, locals }) => {
	const { familyId } = await kitchenOf(locals.user!.id);
	const { keys } = await request.json().catch(() => ({}));
	await setOwnKeys(familyId, Number(params.gameId), keys);
	return json({ ok: true });
};
