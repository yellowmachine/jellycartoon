import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { ExpenseDraft } from 'comun/expenses.ts';
import { kitchenOf, type Kitchen } from '#lib/server/fridge.ts';
import { readReceipt, readReceipts } from '#lib/server/expenses/receipt.ts';
import { isFileHash, lookingSame, receiptHash } from '#lib/server/expenses/duplicates.ts';
import { mergeOfDraft } from '#lib/server/expenses/merge.ts';
import { fixedMatchOf } from '#lib/server/expenses/fixed-receipt.ts';

/** Already made smaller in the browser (to 2000 px); a phone's photo as is, still under this. */
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * A receipt's photo (#194), read: what it says, to check and save, and the one it looks the same as
 * (#440), if any, and the fixed one it may be the month's of (#501). Nothing is saved yet.
 *
 * With `varios`, the photo may have several: `tickets`, each one's, with the `fileHash` to save it
 * with. Without it (the road mode's fuel), one, as ever.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	const k = await kitchenOf(locals.user!.id);
	const form = await request.formData();
	const photo = form.get('foto');
	if (!(photo instanceof File) || !photo.size) error(400, 'Falta la foto del ticket');
	if (photo.size > MAX_BYTES) error(413, 'La foto es demasiado grande');
	const sent = form.get('huella');
	const hash = isFileHash(sent) ? sent : null;
	try {
		const image = Buffer.from(await photo.arrayBuffer());
		if (!form.has('varios')) return json(await checked(k, await readReceipt(k, image), hash));
		const drafts = await readReceipts(k, image);
		if (!drafts.length) throw new Error('No se ve ningún ticket en la foto');
		const tickets = await Promise.all(
			drafts.map(async (draft, i) => {
				const own = receiptHash(hash, i + 1, drafts.length);
				return { ...(await checked(k, draft, own)), fileHash: own };
			})
		);
		return json({ tickets });
	} catch (err) {
		error(502, err instanceof Error ? err.message : 'No se pudo leer el ticket');
	}
};

/** A receipt read, with what is asked about it before saving. */
async function checked(k: Kitchen, draft: ExpenseDraft, fileHash: string | null) {
	// Put in before (#440): said already while checking what was read.
	const repeated = await lookingSame(k, { id: null, ...draft, source: 'ticket', fileHash }).catch(
		() => null
	);
	// A fixed one's of that month or the one before, without its receipt yet (#501)? The one it
	// looks the same as first: the same day and amount, it is its receipt.
	const fixed = await fixedMatchOf(k, draft, repeated?.id ?? null).catch(() => null);
	// Expenses put in one by one that this gathers?
	const merge = await mergeOfDraft(k, draft).catch(() => null);
	return { ...draft, repeated, fixed, merge };
}
