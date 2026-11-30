import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isPlugLoad } from '#lib/plug-load.ts';
import { setPlugLoad } from '#lib/server/energy/plug-loads.ts';
import {
	MAX_OPEN,
	OPEN_COOKIE,
	OPEN_COOKIE_OPTIONS,
	simulationOf
} from '#lib/server/energy/simulation-view.ts';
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

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const k = await kitchenOf(locals.user!.id);
	// Opened bare (its tab, a link): the one this device had open, as it was (#669); «Nueva», empty.
	const last = cookies.get(OPEN_COOKIE);
	if (!url.search && last) redirect(303, `?${last}`);
	// What this device has open, for «📥 A Seilide» to add its offer to.
	const query = new URLSearchParams(url.search);
	query.delete('nueva');
	const open = query.toString();
	if (open.length <= MAX_OPEN) cookies.set(OPEN_COOKIE, open, OPEN_COOKIE_OPTIONS);
	const saved = await simulationsOf(k);
	const current = cleanQuery(url.search);
	// The kept one opened (`?guardada`, kept while it is changed and calculated again), or the one
	// this is exactly: its name, to save over it.
	const asked = Number(url.searchParams.get('guardada'));
	const opened =
		saved.find((s) => s.id === asked) ?? (current ? saved.find((s) => s.query === current) : null);
	return {
		...(await simulationOf(k, url.searchParams)),
		/** What was typed, to show it again in the form. */
		asked: Object.fromEntries(url.searchParams),
		canRead: await canReadReceipts(k),
		/** The family's kept ones; `current`, what is open now, as kept. */
		saved,
		current,
		opened: opened ? { id: opened.id, name: opened.name } : null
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
		return { savedId: done.id, replaced: done.replaced };
	},
	forget: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (Number.isInteger(id)) await deleteSimulation(locals.user!.id, id);
		return { forgotten: true };
	}
};
