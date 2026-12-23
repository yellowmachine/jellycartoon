import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { localDay } from 'comun/agenda.ts';
import { parseHealth } from '#lib/health.ts';
import { deleteHealth, healthCards, healthReady, saveHealth } from '#lib/server/health.ts';
import { kitchenOf } from '#lib/server/fridge.ts';

/** The «Fichas de salud» (#797); a child, only its own and only to look (kids.ts). Never kept. */
export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'no-store' });
	const today = localDay();
	if (!healthReady()) return { ready: false, today, people: [], others: [] };
	return { ready: true, today, ...(await healthCards(await kitchenOf(locals.user!.id))) };
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const form = await request.formData();
		const personId = Number(form.get('person'));
		if (!Number.isInteger(personId)) return fail(400, { problem: 'Persona no válida' });
		const card = parseHealth(form, localDay());
		if ('problem' in card) return fail(400, card);
		const problem = await saveHealth(await kitchenOf(locals.user!.id), personId, card, {
			shared: form.has('shared'),
			consent: form.has('consent')
		});
		if (problem) return fail(400, { problem });
	},
	delete: async ({ request, locals }) => {
		const personId = Number((await request.formData()).get('person'));
		if (!Number.isInteger(personId)) return fail(400, { problem: 'Persona no válida' });
		if (!(await deleteHealth(await kitchenOf(locals.user!.id), personId)))
			return fail(400, { problem: 'Esa ficha no la puedes borrar tú' });
	}
};
