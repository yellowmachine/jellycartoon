/**
 * A shop's orders into Deseos (#756): which of the orders' products are wishes, and what each would
 * change. Nothing is changed until it is confirmed, and then only what was chosen, worked out again
 * here from the same orders.
 */
import { addDays } from 'comun/agenda.ts';
import {
	looksLike,
	type Delivered,
	type Order,
	type Proposal,
	type ProposedOrder,
	type ProposedWish
} from '#lib/shop-orders.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { wishesForOrders } from '#lib/server/wishes.ts';

/** A wish bought by them counts as this order's if bought this near its day; else it is another. */
const SAME_ORDER_DAYS = 14;

type Found = Awaited<ReturnType<typeof wishesForOrders>>[number];

const wishOf = (w: Found): ProposedWish => ({
	id: w.id,
	title: w.title,
	person: w.person,
	me: w.me,
	priceCents: w.priceCents,
	currency: w.currency,
	shippingCents: w.shippingCents,
	extraCents: w.extraCents,
	secret: w.secret
});

/** What a bought one was, if this shipment's news change it; null if nothing changes. */
function changeOf(was: NonNullable<Found['bought']>, s: Order['shipments'][number]) {
	const now: Delivered = {
		expected: s.delivery?.received ? was.expected : (s.delivery?.expected ?? was.expected),
		received: s.delivery?.received ?? was.received,
		tracking: s.tracking ?? was.tracking
	};
	return now.expected === was.expected &&
		now.received === was.received &&
		now.tracking === was.tracking
		? null
		: { expected: was.expected, received: was.received, tracking: was.tracking };
}

/**
 * What the orders would do, the newest first as the shops list them: a wish goes to one order only,
 * the first that has it. By its product's names (an ASIN, an ISBN); with none of them, wishes not
 * bought whose name looks like it are offered, not chosen.
 */
export async function proposeOrders(
	k: Kitchen,
	userId: string,
	orders: Order[]
): Promise<ProposedOrder[]> {
	const keys = [
		...new Set(orders.flatMap((o) => o.shipments.flatMap((s) => s.products.flatMap((p) => p.keys))))
	];
	const found = await wishesForOrders(k, userId, keys);
	const taken = new Set<number>();
	return orders.map((o) => ({
		...o,
		shipments: o.shipments.map((s, si) => ({
			...s,
			products: s.products.map((p, pi) => {
				const key = `${o.number}:${si}:${pi}`;
				const free = found.filter((w) => !taken.has(w.id));
				const theirs = free.filter((w) => w.key !== null && p.keys.includes(w.key));
				const near = (on: string) =>
					on >= addDays(o.day!, -SAME_ORDER_DAYS) && on <= addDays(o.day!, SAME_ORDER_DAYS);
				const bought = theirs.find((w) => w.bought && near(w.bought.on));
				const proposals: Proposal[] = [];
				if (bought) {
					taken.add(bought.id);
					const was = changeOf(bought.bought!, s);
					proposals.push(
						was
							? { kind: 'actualizar', key, wish: wishOf(bought), was }
							: { kind: 'al-dia', wish: wishOf(bought) }
					);
					return { ...p, proposals };
				}
				let toBuy = theirs.filter((w) => !w.bought);
				const guess = !toBuy.length;
				if (guess)
					toBuy = free.filter(
						(w) => !w.bought && !(w.key && p.keys.includes(w.key)) && looksLike(w.title, p.title)
					);
				toBuy.forEach((w, i) =>
					proposals.push({
						kind: 'comprar',
						key,
						wish: wishOf(w),
						chosen: !guess && i === 0,
						guess
					})
				);
				// Found by its name it may not be it: left for another product that is.
				if (!guess) for (const w of toBuy) taken.add(w.id);
				if (!s.delivery?.received && (guess || !toBuy.length))
					proposals.push({ kind: 'otra', key });
				return { ...p, proposals };
			})
		}))
	}));
}
