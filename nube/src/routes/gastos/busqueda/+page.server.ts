import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { lineKey } from 'comun/expenses.ts';
import { cleanKind } from '#lib/measures.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { searchFromUrl } from '#lib/server/expenses/search-filters.ts';
import { plainText } from '#lib/server/expenses/plain.ts';
import {
	correctMeasure,
	isMeasuring,
	measureMissing,
	measureProblem,
	measuresOf,
	type KnownMeasure
} from '#lib/server/expenses/measures.ts';
import type { ProductToMeasure } from '#lib/server/expenses/measures-parse.ts';

/** At most, the lines of a product shown to the AI. */
const EXAMPLES = 3;

/**
 * Gastos → Búsqueda: by words, days and an own tag (search-filters.ts). No pages.
 * The lines that matter (those found by a tag or by line, else those with the words) with their
 * price by litre or kilo (`priced`, their positions; `measures`, by lineKey): the products still
 * without a measure, read by the AI in the background, and the page asks again while it does.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const k = await kitchenOf(locals.user!.id);
	const found = await searchFromUrl(k, url);
	const words = plainText(found.text);
	const priced: Record<number, number[]> = {};
	for (const e of found.expenses) {
		const at = found.hits
			? (found.hits[e.id] ?? [])
			: words
				? e.lines.flatMap((l, i) => (plainText(l.text).includes(words) ? [i] : []))
				: [];
		const bought = at.filter((i) => e.lines[i]!.amount > 0);
		if (bought.length) priced[e.id] = bought;
	}
	const products = new Map<string, ProductToMeasure>();
	for (const e of found.expenses)
		for (const i of priced[e.id] ?? []) {
			const l = e.lines[i]!;
			const key = lineKey(l.text);
			if (!key) continue;
			const p = products.get(key) ?? {
				key,
				text: l.text.replace(/\s+/g, ' ').trim(),
				examples: []
			};
			if (p.examples.length < EXAMPLES) p.examples.push({ quantity: l.quantity, amount: l.amount });
			products.set(key, p);
		}
	const known = await measuresOf(k, [...products.keys()]);
	// Without a kind: measured before kinds (#672), asked again for it.
	const missing = [...products.values()].filter((p) => !known.get(p.key)?.kind);
	void measureMissing(k.familyId, missing);
	return {
		...found,
		priced,
		measures: Object.fromEntries(known) as Record<string, KnownMeasure>,
		measuring: missing.length > 0 && isMeasuring(k.familyId),
		measureProblem: missing.length ? measureProblem(k.familyId) : null
	};
};

/** A number from the form, or null if it is not one > 0. */
function positive(form: FormData, name: string) {
	const value = Number(String(form.get(name) ?? '').replace(',', '.'));
	return Number.isFinite(value) && value > 0 ? value : null;
}

export const actions: Actions = {
	/** A product's measure, by hand: its size empty, «sin medida». */
	measure: async ({ request, locals }) => {
		const form = await request.formData();
		const byWeight = form.get('byWeight') === 'on';
		const units = positive(form, 'units') ?? 1;
		const size = positive(form, 'size');
		const unit = form.get('unit') === 'g' ? 'g' : 'ml';
		const kind = cleanKind(form.get('kind'));
		if (!Number.isInteger(units) || units > 100 || (size !== null && size > 50_000))
			return fail(400, { message: 'Unidades o tamaño no válidos' });
		const done = await correctMeasure(
			await kitchenOf(locals.user!.id),
			String(form.get('text') ?? ''),
			{
				byWeight,
				units,
				size,
				unit: size === null ? null : unit,
				kind
			}
		);
		if (!done) return fail(400, { message: 'Producto no válido' });
	}
};
