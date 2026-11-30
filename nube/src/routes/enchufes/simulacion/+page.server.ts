import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isPlugLoad } from '#lib/plug-load.ts';
import { setPlugLoad } from '#lib/server/energy/plug-loads.ts';
import { simulationOf } from '#lib/server/energy/simulation-view.ts';
import {
	cleanQuery,
	deleteSimulation,
	saveSimulation,
	simulationsOf
} from '#lib/server/energy/simulations.ts';
import { canReadReceipts } from '#lib/server/expenses/receipt.ts';
import { kitchenOf } from '#lib/server/fridge.ts';

/**
 * Energía → Simulación (#232, before Dinero → Facturas → ¿Y si…?): the light bills worked out with
 * the tariff they say and with up to two others typed in or read from the offer, `?a_…` and `?b_…`,
 * with a promotion if they have one; and, for all of them, the appliances moved to valle (`?aparato`)
 * and `?mover`: how much of the rest of punta (simulation-view.ts, which Preguntar reads too). A GET
 * form: nothing kept, the link can be shared.
 */

export const load: PageServerLoad = async ({ locals, url }) => {
	const k = await kitchenOf(locals.user!.id);
	return {
		...(await simulationOf(k, url.searchParams)),
		/** What was typed, to show it again in the form. */
		asked: Object.fromEntries(url.searchParams),
		canRead: await canReadReceipts(k),
		/** The family's kept ones; `current`, what is open now, as kept (to tell which one it is). */
		saved: await simulationsOf(k),
		current: cleanQuery(url.search)
	};
};

export const actions: Actions = {
	/** How a plug's use can be moved, as the family says; «por su tipo», back to its kind's. */
	load: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const load = form.get('load');
		if (!(await setPlugLoad(locals.user!.id, id, isPlugLoad(load) ? load : null)))
			return fail(404, { message: 'Ese enchufe ya no está' });
		return { loadSaved: id };
	},
	/** «Guardar esta simulación»: what is calculated now (the page's query), with a name. */
	save: async ({ request, locals }) => {
		const form = await request.formData();
		const done = await saveSimulation(
			locals.user!.id,
			String(form.get('nombre') ?? ''),
			String(form.get('query') ?? '')
		);
		if ('problem' in done) return fail(400, { saveProblem: done.problem });
		return { savedId: done.id };
	},
	forget: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (Number.isInteger(id)) await deleteSimulation(locals.user!.id, id);
		return { forgotten: true };
	}
};
