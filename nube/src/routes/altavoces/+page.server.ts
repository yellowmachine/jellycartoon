import { fail } from '@sveltejs/kit';
import { SNAP_COMMANDS, type SnapCommand } from 'comun/snap-control.ts';
import type { Actions, PageServerLoad } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { hasHouse, HouseProblem } from '#lib/server/house.ts';
import { musicPass } from '#lib/server/music.ts';
import { controlSpeakers, isSpeakersOrder, speakersNow } from '#lib/server/speakers.ts';
import { orderSpeakers, satelliteSpeakers } from '#lib/server/speakers-satellite.ts';

/**
 * Altavoces: what the speakers play now, asked again every few seconds while it is open
 * (`altavoces:ahora`), and its buttons. At home the satellite rules (#751): what one watching the
 * snapserver says (speakers-satellite.ts), with the house's word for what is on (its title, and
 * its «Parar», as its pipe lets nothing be asked of it); without one, the house's alone
 * (speakers.ts). The pass, for the covers (music-pass.svelte.ts): only to this person, so the page
 * is drawn in the browser (+page.ts). Children do not open it (kids.ts).
 */
export const load: PageServerLoad = async ({ locals, depends }) => {
	depends('altavoces:ahora');
	const who = { id: locals.user!.id, email: locals.user!.email };
	const k = await kitchenOf(who.id);
	const [satellite, house] = await Promise.all([satelliteSpeakers(k.familyId), hasHouse(who.id)]);
	const [now, pass] = house
		? await Promise.all([
				speakersNow(who),
				musicPass(who).catch((err) => {
					if (err instanceof HouseProblem) return null;
					throw err;
				})
			])
		: [{ problem: 'Tu familia no tiene casa conectada' } as const, null];
	return {
		satellite: satellite && { status: satellite.status, at: satellite.at },
		now,
		pass
	};
};

const text = (form: FormData, name: string) => {
	const v = form.get(name);
	return typeof v === 'string' && v.length <= 200 ? v : null;
};

export const actions: Actions = {
	/** A button of the house's player: pause, go on, next or stop. */
	control: async ({ request, locals }) => {
		const what = (await request.formData()).get('what');
		if (!isSpeakersOrder(what)) return fail(400, { problem: 'Orden no válida' });
		const why = await controlSpeakers({ id: locals.user!.id, email: locals.user!.email }, what);
		if (why) return fail(503, { problem: why });
	},
	/**
	 * An order on the snapserver, by the satellite (#751): a group silent or back, a source's player,
	 * a speaker's volume.
	 */
	satelite: async ({ request, locals }) => {
		const form = await request.formData();
		const k = await kitchenOf(locals.user!.id);
		const kind = form.get('kind');
		let why: string | null;
		if (kind === 'silencio') {
			const groupId = text(form, 'group');
			if (!groupId) return fail(400, { problem: 'Orden no válida' });
			why = await orderSpeakers(k.familyId, {
				kind: 'silencio',
				groupId,
				muted: form.get('muted') === '1'
			});
		} else if (kind === 'control') {
			const streamId = text(form, 'stream');
			const command = form.get('command');
			if (!streamId || !SNAP_COMMANDS.includes(command as SnapCommand))
				return fail(400, { problem: 'Orden no válida' });
			why = await orderSpeakers(k.familyId, {
				kind: 'control',
				streamId,
				command: command as SnapCommand
			});
		} else if (kind === 'volumen') {
			// A speaker's volume (#762): also with nothing playing, as an alarm's music rises to it.
			const clientId = text(form, 'client');
			const percent = Number(form.get('percent'));
			if (!clientId || !Number.isInteger(percent) || percent < 0 || percent > 100)
				return fail(400, { problem: 'Orden no válida' });
			why = await orderSpeakers(k.familyId, { kind: 'volumen', clientId, percent });
		} else return fail(400, { problem: 'Orden no válida' });
		if (why) return fail(503, { problem: why });
	}
};
