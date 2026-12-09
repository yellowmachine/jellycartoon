/**
 * Amazon's «Mis pedidos» into Deseos (#756): which of the orders' products are wishes, and what each
 * would change. Nothing is changed until it is confirmed, and then only what was chosen, worked out
 * again here from the same orders.
 */
import { addDays } from 'comun/agenda.ts';
import type {
	Delivered,
	Order,
	Proposal,
	ProposedOrder,
	ProposedWish
} from '#lib/amazon-orders.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { wishesOfProducts } from '#lib/server/wishes.ts';

/** A wish bought by them counts as this order's if bought this near its day; else it is another. */
const SAME_ORDER_DAYS = 14;

type Found = Awaited<ReturnType<typeof wishesOfProducts>>[number];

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

/** What a bought one would become with this shipment's news; null if nothing changes. */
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
 * What the orders would do, the newest first as Amazon lists them: a wish goes to one order only,
 * the first that has it.
 */
export async function proposeOrders(
	k: Kitchen,
	userId: string,
	orders: Order[]
): Promise<ProposedOrder[]> {
	const keys = [
		...new Set(
			orders.flatMap((o) => o.shipments.flatMap((s) => s.products.map((p) => `amazon:${p.asin}`)))
		)
	];
	const found = await wishesOfProducts(k, userId, keys);
	const taken = new Set<number>();
	return orders.map((o) => ({
		...o,
		shipments: o.shipments.map((s) => ({
			...s,
			products: s.products.map((p) => {
				const theirs = found.filter((w) => w.key === `amazon:${p.asin}` && !taken.has(w.id));
				const near = (on: string) =>
					on >= addDays(o.day!, -SAME_ORDER_DAYS) && on <= addDays(o.day!, SAME_ORDER_DAYS);
				const bought = theirs.find((w) => w.bought && near(w.bought.on));
				const proposals: Proposal[] = [];
				const key = `${o.number}:${p.asin}`;
				if (bought) {
					taken.add(bought.id);
					const was = changeOf(bought.bought!, s);
					proposals.push(
						was
							? { kind: 'actualizar', key, wish: wishOf(bought), was }
							: { kind: 'al-dia', wish: wishOf(bought) }
					);
				} else {
					const toBuy = theirs.filter((w) => !w.bought);
					toBuy.forEach((w, i) =>
						proposals.push({ kind: 'comprar', key, wish: wishOf(w), chosen: i === 0 })
					);
					for (const w of toBuy) taken.add(w.id);
					if (!toBuy.length && !s.delivery?.received) proposals.push({ kind: 'otra', key });
				}
				return { ...p, proposals };
			})
		}))
	}));
}
