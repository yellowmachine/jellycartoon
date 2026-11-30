import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { kitchenOf } from '#lib/server/fridge.ts';
import { kindOf, MAX_DOCUMENT_BYTES } from '#lib/server/expenses/income.ts';
import { readTariffOffer } from '#lib/server/expenses/receipt.ts';
import { offerFieldsFromAnswer } from '#lib/server/energy/offer-parse.ts';

/**
 * A light company's offer (Energía → Simulación), read by the AI: a screenshot, a photo or its PDF.
 * What it says, as the form's fields under `oferta` (A or B), to calculate and check. Nothing kept.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	const k = await kitchenOf(locals.user!.id);
	const form = await request.formData();
	const file = form.get('fichero');
	const prefix = form.get('oferta') === 'b_' ? 'b_' : 'a_';
	if (!(file instanceof File) || !file.size) error(400, 'Falta la oferta');
	if (file.size > MAX_DOCUMENT_BYTES) error(413, 'La oferta pasa de 10 MB');
	const bytes = Buffer.from(await file.arrayBuffer());
	const mime = kindOf(bytes);
	if (!mime) error(400, 'La oferta tiene que ser un PDF o una foto (JPG, PNG o WebP)');
	try {
		return json(offerFieldsFromAnswer(await readTariffOffer(k, bytes, mime), prefix));
	} catch (err) {
		error(502, err instanceof Error ? err.message : 'No se pudo leer la oferta');
	}
};
