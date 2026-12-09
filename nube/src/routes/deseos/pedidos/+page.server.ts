import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isCategory, MAX_CENTS, parseEuros, type ExpenseInput } from 'comun/expenses.ts';
import { choiceOf, readOrders, readSent, type ProposedWish } from '#lib/shop-orders.ts';
import { proposeOrders } from '#lib/server/shop-orders.ts';
import { lookingSame } from '#lib/server/expenses/duplicates.ts';
import { addExpense } from '#lib/server/expenses/expenses.ts';
import { kitchenOf, today } from '#lib/server/fridge.ts';
import { isKidAccount } from '#lib/server/kids.ts';
import {
	addDirectPurchase,
	buyWish,
	receivedWish,
	setWishDelivery,
	setWishExpense,
	unbuyWish
} from '#lib/server/wishes.ts';
import { togetherLines } from '#lib/wishes.ts';

/**
 * Amazon's «Mis pedidos», brought by «📥 A Seilide» (#756): the orders after the `#`, read by the
 * page and sent here; what they would do to the wishes, shown to be confirmed. The grown-ups'.
 */
export const load: PageServerLoad = async ({ locals }) => {
	if (await isKidAccount(locals.user!.id)) redirect(303, '/deseos');
	return { today: today() };
};

/** The orders sent, read, and what they would do: the same for showing and for doing. */
async function proposalOf(userId: string, form: FormData) {
	const sent = readSent(String(form.get('pedidos') ?? ''));
	if (!sent) return null;
	const k = await kitchenOf(userId);
	return { k, orders: await proposeOrders(k, userId, readOrders(sent, today())) };
}

const shortDay = (day: string) =>
	new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', {
		day: 'numeric',
		month: 'short',
		timeZone: 'UTC'
	});

export const actions: Actions = {
	/** What the orders would do. */
	read: async ({ request, locals }) => {
		const userId = locals.user!.id;
		if (await isKidAccount(userId)) return fail(403, { message: 'Esto es de los mayores' });
		const read = await proposalOf(userId, await request.formData());
		if (!read)
			return fail(400, { message: 'No han llegado los pedidos: vuelve a pulsar el marcador' });
		return { orders: read.orders };
	},
	/**
	 * What was chosen (`elegido`), worked out again from the same orders: bought, with what was paid
	 * for each order into Dinero (`precio-<order>`, unless `dinero` is not on); brought up to date;
	 * followed as «Otra compra». Put in Dinero twice (#440), asked first, unless `igual`.
	 */
	apply: async ({ request, locals }) => {
		const userId = locals.user!.id;
		if (await isKidAccount(userId)) return fail(403, { message: 'Esto es de los mayores' });
		const form = await request.formData();
		const read = await proposalOf(userId, form);
		if (!read)
			return fail(400, { message: 'No han llegado los pedidos: vuelve a pulsar el marcador' });
		const { k, orders } = read;
		const chosen = new Set(form.getAll('elegido').map(String));
		const toDinero = form.get('dinero') === '1';
		const category = form.get('categoria');
		if (toDinero && !isCategory(category)) return fail(400, { message: 'Falta la categoría' });

		// First what is asked of each order, all checked before anything is done.
		const work = orders.map((o) => {
			const items = o.shipments.flatMap((s) =>
				s.products.flatMap((p) =>
					p.proposals
						.filter((x) => {
							const c = choiceOf(x);
							return c !== null && chosen.has(c);
						})
						.map((x) => ({ x, s, p }))
						// Marked as one of the wishes: not also followed as another purchase.
						.filter(
							({ x }, _, all) => x.kind !== 'otra' || !all.some((y) => y.x.kind === 'comprar')
						)
				)
			);
			const buys = items.flatMap(({ x, p }) =>
				x.kind === 'comprar'
					? [
							{
								...x.wish,
								// Its price on the page, when the shop says it (IberLibro): what was paid.
								...(p.priceCents !== null
									? {
											priceCents: p.priceCents,
											currency: 'EUR',
											shippingCents: null,
											extraCents: null
										}
									: {})
							}
						]
					: []
			);
			return { o, items, buys };
		});
		const seen = new Set<number>();
		for (const { buys } of work)
			for (const wish of buys) {
				if (seen.has(wish.id)) return fail(400, { message: `«${wish.title}» está dos veces` });
				seen.add(wish.id);
			}
		const expenses: { at: number; input: ExpenseInput }[] = [];
		if (toDinero && isCategory(category))
			for (const [at, { o, buys }] of work.entries()) {
				if (!buys.length) continue;
				const total = parseEuros(String(form.get(`precio-${o.number}`) ?? ''));
				if (total === null || total <= 0 || total > MAX_CENTS)
					return fail(400, {
						message: `Falta lo pagado en el pedido del ${shortDay(o.day!)}, en euros: 12,30`
					});
				const wishes: ProposedWish[] = buys;
				expenses.push({
					at,
					input: {
						date: o.day!,
						store: o.shop,
						category,
						total,
						// With another adult's gift among them: without names, as they see Dinero too.
						lines: wishes.some((w) => w.secret)
							? []
							: (wishes.length === 1
									? [{ text: wishes[0]!.title, amount: total }]
									: togetherLines(wishes, total)
								).map((l) => ({
									text: l.text.slice(0, 200),
									quantity: null,
									amount: l.amount,
									tag: 'Otros' as const
								}))
					}
				});
			}
		if (form.get('igual') !== '1')
			for (const { input } of expenses) {
				const repeated = await lookingSame(k, {
					id: null,
					...input,
					source: 'mano',
					fileHash: null,
					bill: null
				});
				if (repeated) return fail(409, { message: 'Parece repetido', repeated });
			}

		let problems = 0;
		for (const [at, { o, items }] of work.entries()) {
			const bought: number[] = [];
			for (const { x, s, p } of items) {
				const coming = s.delivery?.received ? null : (s.delivery?.expected ?? null);
				if (x.kind === 'comprar') {
					// First, so two pages at once mark it once.
					if (!(await buyWish(k, userId, false, x.wish.id, o.day!))) {
						problems++;
						continue;
					}
					bought.push(x.wish.id);
					if (s.tracking || coming)
						await setWishDelivery(k, userId, x.wish.id, { url: s.tracking, expected: coming });
					if (s.delivery?.received) await receivedWish(k, userId, x.wish.id, s.delivery.received);
				} else if (x.kind === 'actualizar') {
					const url = s.tracking ?? x.was.tracking;
					const done = s.delivery?.received
						? (url === x.was.tracking ||
								(await setWishDelivery(k, userId, x.wish.id, {
									url,
									expected: x.was.expected
								}))) &&
							(await receivedWish(k, userId, x.wish.id, s.delivery.received))
						: await setWishDelivery(k, userId, x.wish.id, {
								url,
								expected: coming ?? x.was.expected
							});
					if (!done) problems++;
				} else if (x.kind === 'otra') {
					const made = await addDirectPurchase(k, userId, {
						title: p.title,
						shop: o.shop,
						tracking: s.tracking,
						expected: coming,
						// Its page on Amazon; a book elsewhere, by its ISBN: found again the next time.
						...(o.shop === 'Amazon' && p.asin
							? { url: `https://${o.host}/dp/${p.asin}` }
							: { productKey: p.keys[0] ?? null }),
						on: o.day!
					});
					if (!made) return fail(403, { message: 'No tienes lista de deseos en la familia' });
				}
			}
			const paid = expenses.find((e) => e.at === at);
			if (paid && bought.length) {
				let expense: number;
				try {
					expense = await addExpense(k, paid.input, 'mano');
				} catch (err) {
					for (const id of bought) await unbuyWish(k, userId, id);
					throw err;
				}
				for (const id of bought) await setWishExpense(k, userId, id, expense);
			}
		}
		if (problems)
			return fail(409, {
				message: `${problems === 1 ? 'Uno ha cambiado' : `${problems} han cambiado`} mientras tanto (ya lo ha comprado otro o ya no está); el resto, guardado`,
				saved: true
			});
		redirect(303, '/deseos#en-camino');
	}
};
