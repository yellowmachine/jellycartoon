import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { openRouterKey } from '#lib/server/family-settings.ts';
import { familyHasHouse, houseAsleep, tellHouse } from '#lib/server/house.ts';
import { satelliteRequest, snapclientIdOf, snapserverOf } from '#lib/server/satellites.ts';
import { warmVoice } from '#lib/server/voice/warm.ts';

/**
 * The living room lowered while someone speaks to a satellite of Seilide's (#296), the house's path
 * (its /api/salon/bajar): asked of the house (its /api/v1/salon/bajar), with its own snapclient as
 * its room's speaker if it plays the house's music. Without a house, nothing to lower.
 * Lowered (`on`) is also the wake word just heard: the voice's cache warmed meanwhile (warm.ts), with
 * or without a house, while the order is said.
 */
export const POST: RequestHandler = async ({ request }) => {
	const { k, satellite } = await satelliteRequest(request);
	const { on } = await request.json().catch(() => ({}));
	if (on === true)
		void openRouterKey(k)
			.then((key) => warmVoice(k, `satelite:${satellite.id}`, key))
			.catch(() => {});
	if (typeof on !== 'boolean' || !(await familyHasHouse(k.familyId))) return json({ ok: false });
	const speaker = (await snapserverOf(k, satellite.id)) ? snapclientIdOf(satellite.id) : null;
	await tellHouse(k.familyId, '/salon/bajar', { on, speaker }).catch((err) => {
		if (!houseAsleep(err))
			console.warn(`[voz] ${satellite.name}: la tele no se ha bajado`, String(err));
	});
	return json({ ok: true });
};
