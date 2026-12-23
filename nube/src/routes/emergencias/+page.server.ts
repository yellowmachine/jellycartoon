import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { parseContact } from '#lib/emergency.ts';
import { deleteContact, saveContact } from '#lib/server/emergency.ts';
import { kitchenOf } from '#lib/server/fridge.ts';

/**
 * Only the actions, for the adults (kids.ts lets a child only look). No `load` on purpose: the page
 * must open with no network, so it takes the family's numbers from the device and asks for them
 * itself (emergency-kept.ts).
 */
export const actions: Actions = {
	save: async ({ request, locals }) => {
		const form = await request.formData();
		const raw = form.get('id');
		const id = raw ? Number(raw) : null;
		if (id !== null && !Number.isInteger(id)) return fail(400, { problem: 'Teléfono no válido' });
		const contact = parseContact(form);
		if ('problem' in contact) return fail(400, contact);
		const problem = await saveContact(await kitchenOf(locals.user!.id), id, contact);
		if (problem) return fail(400, { problem });
	},
	delete: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (!Number.isInteger(id)) return fail(400, { problem: 'Teléfono no válido' });
		await deleteContact(await kitchenOf(locals.user!.id), id);
		return { deleted: id };
	}
};
