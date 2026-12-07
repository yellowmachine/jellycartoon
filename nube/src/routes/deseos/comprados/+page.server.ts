import type { Actions, PageServerLoad } from './$types';
import { kitchenOf, today } from '#lib/server/fridge.ts';
import { isKidAccount } from '#lib/server/kids.ts';
import { boughtDayOf, boughtMonths, expenseTotals, listWishes } from '#lib/server/wishes.ts';
import { actions as wishActions } from '../+page.server.ts';
import { isPeriod, monthEnd } from '../period.ts';

/** Shown at once in a year or a search; «Ver más», as many again. */
const BOUGHT_PAGE = 50;

/**
 * Comprados (#631), its own page beside Deseos: `?comprados=` a month (this one, by default) or a
 * year, or `?buscar=` words in any year; `?ya=` one bought, its month; `?persona=`, one person's.
 * What was spent, in each: of the period, not of a page (so «Ver más», not numbered pages).
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const userId = locals.user!.id;
	const kid = await isKidAccount(userId);
	const k = await kitchenOf(userId);
	const search = (url.searchParams.get('buscar') ?? '').trim().slice(0, 100) || null;
	const asked = url.searchParams.get('comprados');
	const ya = Number(url.searchParams.get('ya'));
	const yaDay =
		!search && !asked && Number.isInteger(ya) && ya > 0
			? await boughtDayOf(k, userId, kid, ya)
			: null;
	const period = isPeriod(asked) ? asked : (yaDay ?? today()).slice(0, 7);
	const [from, to] = search
		? [null, null]
		: period.length === 4
			? [`${period}-01-01`, `${period}-12-31`]
			: [`${period}-01`, monthEnd(period)];
	const [{ people, wishes }, months] = await Promise.all([
		listWishes(k, userId, kid, { from, to, text: search }),
		boughtMonths(k, userId, kid)
	]);
	const person = url.searchParams.get('persona');
	const bought = wishes
		.filter((w) => w.bought && (!person || w.personId === person))
		// «Otra compra» once it has come: only to a search.
		.filter((w) => search || !(w.direct && w.bought?.received))
		.sort((a, b) => b.bought!.on.localeCompare(a.bought!.on) || b.id - a.id);
	// What was spent, of all of the period: not for a child, who has no Dinero.
	const totals = kid
		? {}
		: await expenseTotals(k, [
				...new Set(bought.flatMap((w) => (w.bought?.expenseId ? [w.bought.expenseId] : [])))
			]);
	// The one looked for is always among those shown.
	const asking = Number(url.searchParams.get('ver')) || BOUGHT_PAGE;
	const at = yaDay ? bought.findIndex((w) => w.id === ya) + 1 : 0;
	const shown = Math.max(asking, at, BOUGHT_PAGE);
	return {
		kid,
		people,
		today: today(),
		period: search ? null : period,
		search,
		months,
		totals,
		/** Every one of the period, for what was spent; shown, the first `shown`. */
		all: bought,
		shown
	};
};

/** Its rows' buttons: the same as in Deseos. */
export const actions = {
	unbuy: wishActions.unbuy!,
	delete: wishActions.delete!,
	tracking: wishActions.tracking!,
	received: wishActions.received!
} as unknown as Actions;
