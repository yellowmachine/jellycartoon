import { isCategory, isDay, ownTagOf, parseEuros, type Expense } from 'comun/expenses.ts';
import { plainText } from '#lib/server/expenses/plain.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { SEARCH_LIMIT, searchExpenses } from '#lib/server/expenses/expenses.ts';
import { ownTags, taggedExpenseIds } from '#lib/server/expenses/own-tags.ts';

/**
 * Gastos → Búsqueda's filters, the same for the page and its spreadsheet: by words (`?q=`, in the
 * shop or a line), between two days (`?desde=`, `?hasta=`), by an own tag (`?etiqueta=`, #459) and
 * by category (`?categoria=`, from a report's expenses, #505) and by the total, between two
 * amounts in euros (`?minimo=`, `?maximo=`, both included; missing, 0 and no top), or with
 * `?porlinea=1`, a line's amount: some line between them (of the tag, if one; with the words, if
 * the shop has not them).
 * `hits`, by a tag or by line: each expense's lines that count (their positions), for their sum.
 * The page: without any, nothing yet; the newest SEARCH_LIMIT, or all of a tag so its sum is whole.
 * The sheet (`all`): every one, and without any filter, the whole history.
 */
export async function searchFromUrl(k: Kitchen, url: URL, { all = false } = {}) {
	const text = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const day = (name: string) => {
		const value = url.searchParams.get(name);
		return isDay(value) ? value : null;
	};
	const from = day('desde');
	const to = day('hasta');
	const own = await ownTags(k);
	const asked = Number(url.searchParams.get('etiqueta'));
	const tag = own.tags.find((t) => t.id === asked) ?? null;
	const asking = url.searchParams.get('categoria');
	const category = isCategory(asking) ? asking : null;
	const amount = (name: string) => {
		const cents = parseEuros(url.searchParams.get(name) ?? '');
		return cents !== null && cents >= 0 ? cents : null;
	};
	const min = amount('minimo');
	const max = amount('maximo');
	// The box, as ticked; it does something only with an amount.
	const byLine = url.searchParams.get('porlinea') === '1';
	const lineRange = byLine && (min !== null || max !== null);
	const searched = Boolean(text || from || to || tag || category || min !== null || max !== null);
	const limit = all || tag ? null : SEARCH_LIMIT;
	const found =
		searched || all
			? await searchExpenses(
					k,
					{ text, from, to },
					tag
						? {
								ids: await taggedExpenseIds(k, tag.id, { from, to }),
								limit,
								category,
								min,
								max,
								byLine: lineRange
							}
						: { limit, category, min, max, byLine: lineRange }
				)
			: [];
	const words = plainText(text);
	const counts = (e: Expense, l: Expense['lines'][number]) =>
		(!tag || ownTagOf(own, l.text)?.id === tag.id) &&
		(!lineRange ||
			((min === null || l.amount >= min) &&
				(max === null || l.amount <= max) &&
				(!words || plainText(e.store).includes(words) || plainText(l.text).includes(words))));
	const hits =
		tag || lineRange
			? new Map(found.map((e) => [e.id, e.lines.flatMap((l, i) => (counts(e, l) ? [i] : []))]))
			: null;
	// By line with a tag: the line in the range has to be the tag's (the query does not know tags).
	const expenses = hits && lineRange ? found.filter((e) => hits.get(e.id)!.length) : found;
	return {
		text,
		from,
		to,
		tag,
		category,
		min,
		max,
		byLine,
		own,
		asked: searched,
		expenses,
		hits: hits && Object.fromEntries(hits),
		limit
	};
}
