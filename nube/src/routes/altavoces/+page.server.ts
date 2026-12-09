import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { HouseProblem } from '#lib/server/house.ts';
import { musicPass } from '#lib/server/music.ts';
import { controlSpeakers, isSpeakersOrder, speakersNow } from '#lib/server/speakers.ts';

/**
 * Altavoces: what the house's speakers play now (speakers.ts), asked again every few seconds while
 * it is open (`altavoces:ahora`), and its buttons. The pass, for the covers (music-pass.svelte.ts):
 * only to this person, so the page is drawn in the browser (+page.ts). Children do not open it
 * (kids.ts).
 */
export const load: PageServerLoad = async ({ locals, depends }) => {
	depends('altavoces:ahora');
	const who = { id: locals.user!.id, email: locals.user!.email };
	const [now, pass] = await Promise.all([
		speakersNow(who),
		musicPass(who).catch((err) => {
			if (err instanceof HouseProblem) return null;
			throw err;
		})
	]);
	return { now, pass };
};

export const actions: Actions = {
	/** A button: pause, go on, next or stop. */
	control: async ({ request, locals }) => {
		const what = (await request.formData()).get('what');
		if (!isSpeakersOrder(what)) return fail(400, { problem: 'Orden no válida' });
		const why = await controlSpeakers({ id: locals.user!.id, email: locals.user!.email }, what);
		if (why) return fail(503, { problem: why });
	}
};
