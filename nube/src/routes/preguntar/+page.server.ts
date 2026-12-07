import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import {
	addFromCard,
	askChat,
	chatHistory,
	chatModelsSaid,
	ChatError,
	applyChangeFromCard,
	applyPauseFromCard,
	applySkipFromCard,
	makeTripFromChat,
	applyOrderFromCard,
	addSourceFromCard,
	trySourceFromCard,
	applyWishFromCard,
	clearChat,
	savePlanFromCard,
	saveRecipeFromCard
} from '#lib/server/chat.ts';
import { kitchenOf, toBuy } from '#lib/server/fridge.ts';
import { endProgress, progressOf, questionSignal } from '#lib/server/chat-progress.ts';
import { sectionOfPath } from '#lib/nav.ts';

/**
 * «Preguntar» (#470): this person's chat with the family's AI. Children never get here: kids.ts
 * does not let them in (neither the page nor its actions). The side panel (#504) posts here too,
 * from any page: each action answers what changed, so the panel updates without loading this page.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const k = await kitchenOf(locals.user!.id);
	const [messages, buying, models] = await Promise.all([
		chatHistory(k, locals.user!.id),
		toBuy(k),
		chatModelsSaid(k)
	]);
	return { messages, toBuy: buying, models };
};

const numberOf = (form: FormData, name: string) => {
	const n = Number(form.get(name));
	return Number.isInteger(n) && n >= 0 ? n : null;
};

export const actions: Actions = {
	ask: async ({ request, locals }) => {
		const form = await request.formData();
		const question = String(form.get('question') ?? '');
		// From the panel: the page it is beside, told to the AI by its section's name.
		const path = String(form.get('path') ?? '').slice(0, 300);
		const section = sectionOfPath(path.split('?')[0]!);
		const user = locals.user!;
		// What it is doing meanwhile, to its page (/api/preguntar/progreso).
		const progressId = String(form.get('progress') ?? '') || null;
		try {
			const k = await kitchenOf(user.id);
			const messages = await askChat(
				k,
				{ id: user.id, name: user.name },
				question,
				section && section.path !== '/preguntar' ? section.label : null,
				path,
				progressOf(user.id, progressId),
				questionSignal(user.id, progressId),
				// «Pensar más»: with the more able model.
				form.get('mas') === '1'
			);
			return { messages };
		} catch (err) {
			if (err instanceof ChatError) return fail(503, { question, message: err.message });
			throw err;
		} finally {
			endProgress(user.id, progressId);
		}
	},
	/** The ticked items of a shopping card, onto the family's list. */
	add: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const ticked = form.getAll('item').map(String);
		if (!ticked.length) return fail(400, { message: 'Marca algo para añadir' });
		const k = await kitchenOf(locals.user!.id);
		const added = await addFromCard(k, locals.user!.id, message, card, ticked);
		if (added === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		return { added };
	},
	/** A recipe card, into the family's recipe book. */
	save: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const k = await kitchenOf(locals.user!.id);
		const id = await saveRecipeFromCard(k, locals.user!.id, message, card);
		if (id === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		return { savedId: id };
	},
	/** The ticked lines of an errands card (#557): alarms in the Agenda, rules in Reglas. */
	plan: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const ticked = form
			.getAll('item')
			.map(Number)
			.filter((n) => Number.isInteger(n) && n >= 0);
		if (!ticked.length) return fail(400, { message: 'Marca algo para guardar' });
		const k = await kitchenOf(locals.user!.id);
		const saved = await savePlanFromCard(k, locals.user!.id, message, card, ticked);
		if (saved === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		return { plan: saved.card, problems: saved.problems };
	},
	/** An errand change card (#557, phase 3): moved or cancelled. */
	change: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const k = await kitchenOf(locals.user!.id);
		const done = await applyChangeFromCard(k, locals.user!.id, message, card);
		if (done === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		if ('problem' in done) return fail(400, { message: done.problem });
		return { change: done.card };
	},
	/** A plug pause card (#557): its pause put or taken off. */
	pause: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const k = await kitchenOf(locals.user!.id);
		const done = await applyPauseFromCard(k, locals.user!.id, message, card);
		if (done === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		if ('problem' in done) return fail(400, { message: done.problem });
		return { pause: done.card };
	},
	/** A trip card: the trip made in Viajes, with its way by car. */
	trip: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const k = await kitchenOf(locals.user!.id);
		const done = await makeTripFromChat(k, locals.user!.id, message, card);
		if (done === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		if ('problem' in done) return fail(400, { message: done.problem });
		return { trip: done.card };
	},
	/** A skip card (#557): a plug's schedules skipped for a while, or back. */
	skip: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const k = await kitchenOf(locals.user!.id);
		const done = await applySkipFromCard(k, locals.user!.id, message, card);
		if (done === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		if ('problem' in done) return fail(400, { message: done.problem });
		return { skip: done.card };
	},
	/** An order card (#711): «Hazlo todo», each of its effects done once. */
	/** «Añadir» on a suggested source (#711). */
	fuente: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const done = await addSourceFromCard(
			await kitchenOf(locals.user!.id),
			locals.user!.id,
			message,
			card
		);
		if (done === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		if ('problem' in done) return fail(400, { message: done.problem });
		return { fuente: done.card };
	},
	/** «Probar» on a suggested source, before adding it. */
	probarFuente: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const args = Object.fromEntries(
			[...form.entries()]
				.filter(([key]) => key.startsWith('p_'))
				.map(([key, value]) => [key.slice(2), String(value)])
		);
		const tried = await trySourceFromCard(
			await kitchenOf(locals.user!.id),
			locals.user!.id,
			message,
			card,
			args
		);
		if (tried === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		return { probada: tried };
	},
	orden: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const k = await kitchenOf(locals.user!.id);
		const done = await applyOrderFromCard(k, locals.user!.id, message, card);
		if (done === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		if ('problem' in done) return fail(400, { message: done.problem });
		return { orden: done.card };
	},
	/** A wish card (#586): the product into that person's list. */
	wish: async ({ request, locals }) => {
		const form = await request.formData();
		const message = numberOf(form, 'message');
		const card = numberOf(form, 'card');
		if (message === null || card === null) return fail(400, { message: 'Falta la tarjeta' });
		const k = await kitchenOf(locals.user!.id);
		const done = await applyWishFromCard(k, locals.user!.id, message, card);
		if (done === null) return fail(404, { message: 'Esa tarjeta ya no está' });
		if ('problem' in done) return fail(403, { message: done.problem });
		return { wish: done.card };
	},
	/** «Empezar de nuevo». */
	clear: async ({ locals }) => {
		await clearChat(await kitchenOf(locals.user!.id), locals.user!.id);
	}
};
