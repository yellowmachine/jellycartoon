import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { autoTagMissing, autoTagProblem, isAutoTagging } from '#lib/server/expenses/auto-tag.ts';
import {
	aiTagged,
	approveTags,
	deleteTag,
	lineTexts,
	ownTags,
	renameTag,
	tagLines,
	type TagChoice
} from '#lib/server/expenses/own-tags.ts';

/**
 * Dinero → Etiquetas (#459): the family's own tags, renamed or deleted, and every text of its
 * receipts' lines, to give many a tag at once. Opening it, the AI tags in the background the texts
 * it has not seen (phase 4), to be reviewed here; the page asks again while it does.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const k = await kitchenOf(locals.user!.id);
	void autoTagMissing(k.familyId);
	const [own, texts, byAi] = await Promise.all([ownTags(k), lineTexts(k), aiTagged(k)]);
	return {
		own,
		texts,
		byAi,
		tagging: isAutoTagging(k.familyId),
		problem: autoTagProblem(k.familyId)
	};
};

const kitchen = (locals: App.Locals) => kitchenOf(locals.user!.id);

export const actions: Actions = {
	/** The `text`s ticked: `tag` a tag's id, `nueva` with `name`, or empty for none. */
	tag: async ({ request, locals }) => {
		const form = await request.formData();
		const tag = String(form.get('tag') ?? '');
		const choice: TagChoice =
			tag === 'nueva'
				? { name: String(form.get('name') ?? '') }
				: tag
					? { tagId: Number(tag) }
					: null;
		if (choice && 'tagId' in choice && !Number.isInteger(choice.tagId))
			return fail(400, { message: 'Etiqueta no válida' });
		const texts = form.getAll('text').map(String);
		if (!texts.length) return fail(400, { message: 'No hay nada marcado' });
		if (!(await tagLines(await kitchen(locals), texts, choice)))
			return fail(400, {
				message: tag === 'nueva' ? 'Escribe el nombre de la etiqueta' : 'Esa etiqueta ya no está'
			});
		return { tagged: texts.length };
	},
	/** The `text`s ticked that the AI tagged, taken as right. */
	approve: async ({ request, locals }) => {
		const texts = (await request.formData()).getAll('text').map(String);
		return { approved: await approveTags(await kitchen(locals), texts) };
	},
	rename: async ({ request, locals }) => {
		const form = await request.formData();
		if (
			!(await renameTag(
				await kitchen(locals),
				Number(form.get('id')),
				String(form.get('name') ?? '')
			))
		)
			return fail(400, { message: 'Escribe el nombre nuevo' });
	},
	delete: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (Number.isInteger(id)) await deleteTag(await kitchen(locals), id);
	}
};
