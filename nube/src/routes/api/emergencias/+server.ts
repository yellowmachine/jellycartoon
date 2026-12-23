import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { familyNumbers } from '#lib/server/emergency.ts';
import { kitchenOf } from '#lib/server/fridge.ts';

/** The family's numbers (#794), for its children too: to keep on the device (emergency-kept.ts). */
export const GET: RequestHandler = async ({ locals }) =>
	json(await familyNumbers(await kitchenOf(locals.user!.id)), {
		headers: { 'cache-control': 'no-store' }
	});
