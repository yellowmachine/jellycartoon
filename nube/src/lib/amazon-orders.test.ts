import { describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';
import { choiceOf, deliveryOf, placedOn, readOrders, readSent } from './amazon-orders.ts';
import { bookmarklet } from './wishes.ts';

/** One order as Amazon's «Mis pedidos» draws it (2026-12-09), with invented data. */
const card = (o: {
	number: string;
	day: string;
	total: string;
	status: string;
	note?: string;
	products: [string, string][];
	tracking?: boolean;
}) => `
<div class="order-card js-order-card"><div class="a-box-group a-spacing-base">
 <div class="a-box a-color-offset-background order-header"><div class="a-box-inner"><h5 class="a-text-normal"><ul class="order-header__header-list">
  <li class="order-header__header-list-item"><div class="a-row a-size-mini"><span class="a-color-secondary a-text-caps">Pedido realizado</span></div><div class="a-row"><span class="a-size-base a-color-secondary aok-break-word">${o.day}</span></div></li>
  <li class="order-header__header-list-item"><div class="a-row a-size-mini"><span class="a-color-secondary a-text-caps">Total</span></div><div class="a-row"><span class="a-size-base a-color-secondary aok-break-word">${o.total}</span></div></li>
  <li class="order-header__header-list-item"><div class="yohtmlc-recipient"><div class="a-row a-size-mini"><span class="a-color-secondary a-text-caps">Enviar a</span></div><div class="a-row a-size-base"><a href="javascript:void(0)">Persona Inventada</a><div class="a-popover-preload"><div class="a-row">Calle Falsa 123<br>Pueblo 00000</div></div></div></div></li>
  <li class="order-header__header-list-item"><div class="yohtmlc-order-id"><span class="a-color-secondary a-text-caps">Pedido n.º</span><span class="a-color-secondary" dir="ltr">${o.number}</span></div></li>
  <li class="order-header__header-list-item yohtmlc-order-level-connections"><a class="a-link-normal" href="https://www.amazon.es/your-orders/order-details?orderID=${o.number}"> Ver los detalles del pedido </a></li>
 </ul></h5></div></div>
 <div class="a-box delivery-box"><div class="a-box-inner">
  <div class="yohtmlc-shipment-status-primaryText"><h3><span class="a-size-medium delivery-box__primary-text">${o.status}</span></h3></div>
  <div class="yohtmlc-shipment-status-secondaryText">${o.note ?? ''}</div>
  <ul>${o.products
		.map(
			([
				asin,
				title
			]) => `<li><div class="product-image"><a href="https://www.amazon.es/dp/${asin}?ref_=ppx_hzod"><img alt="${title}"></a></div>
   <div class="yohtmlc-product-title"><a class="a-link-normal" href="https://www.amazon.es/dp/${asin}?ref_=ppx_hzod_title"> ${title} </a></div>
   <a href="https://www.amazon.es/gp/buyagain?ats=x">Comprarlo de nuevo</a></li>`
		)
		.join('')}</ul>
  ${o.tracking ? `<ul class="yohtmlc-shipment-level-connections"><li><a href="https://www.amazon.es/progress-tracker/package?_encoding=UTF8&amp;orderId=${o.number}&amp;shipmentId=Abc&amp;packageIndex=0&amp;ref_=ppx_yo2ov_dt_b_track_package"> Seguimiento del envío </a></li></ul>` : ''}
 </div></div>
</div></div>`;

const PAGE = `<html><body><main>
<!-- Recommendations below the orders link to /dp/ too, with a session id shaped like an order number. -->
<a href="https://www.amazon.es/Shelly/dp/B0GHYRQ368/ref=pd_yo_rr/522-8307652-6079665">Comprarlo de nuevo</a>
${card({
	number: '404-1111111-2222222',
	day: '9 de diciembre de 2026',
	total: '25,58&nbsp;€',
	status: 'Llega mañana',
	products: [
		['B0023BYDHK', 'Interfaz de audio USB'],
		['B0CR1G833N', 'Cuerda de 10 m']
	],
	tracking: true
})}
${card({ number: '405-3333333-4444444', day: '5 de diciembre de 2026', total: '18,99&nbsp;€', status: 'Entregado el 7 de diciembre', note: 'El paquete se ha dejado en el buzón', products: [['8402425410', 'Un libro']], tracking: true })}
${card({ number: '406-5555555-6666666', day: '2 de diciembre de 2026', total: '38,35&nbsp;€', status: 'Llegada entre el 21 de diciembre y el 23 de diciembre', products: [['B0DKTSPG22', 'Algo de lejos']] })}
</main></body></html>`;

/** «📥 A Seilide» run on that page: what it opens. */
function runOn(html: string, hostname = 'www.amazon.es') {
	const { document } = parseHTML(html);
	let opened = '';
	new Function(
		'document',
		'location',
		'window',
		decodeURIComponent(bookmarklet('https://seilide.app').slice('javascript:'.length))
	)(
		document,
		{ hostname, href: `https://${hostname}/your-orders/orders` },
		{ open: (u: string) => (opened = u) }
	);
	return opened;
}

describe('Amazon’s «Mis pedidos» (#756)', () => {
	test('the bookmark reads its orders, never the address, and sends them after the #', () => {
		const opened = runOn(PAGE);
		const url = new URL(opened);
		expect(url.origin + url.pathname + url.search).toBe('https://seilide.app/deseos/pedidos');
		const json = decodeURIComponent(url.hash.slice('#pedidos='.length));
		expect(json).not.toContain('Calle Falsa');
		expect(json).not.toContain('Persona Inventada');
		const sent = JSON.parse(json);
		expect(sent.hoy).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		expect(sent.w).toBe('www.amazon.es');
		expect(sent.o).toHaveLength(3);
		expect(sent.o[0]).toEqual({
			n: '404-1111111-2222222',
			d: '9 de diciembre de 2026',
			t: '25,58 €',
			s: [
				{
					e: 'Llega mañana',
					e2: '',
					p: [
						{ a: 'B0023BYDHK', t: 'Interfaz de audio USB' },
						{ a: 'B0CR1G833N', t: 'Cuerda de 10 m' }
					],
					tr: 'https://www.amazon.es/progress-tracker/package?_encoding=UTF8&orderId=404-1111111-2222222&shipmentId=Abc&packageIndex=0&ref_=ppx_yo2ov_dt_b_track_package'
				}
			]
		});
		expect(sent.o[1].s[0].e2).toBe('El paquete se ha dejado en el buzón');
		expect(sent.o[2].s[0].tr).toBe('');
	});

	test('on any other page, or another site with order cards, it is the usual bookmark', () => {
		expect(new URL(runOn(PAGE, 'tienda.com')).pathname).toBe('/compartido/enlace');
		expect(new URL(runOn('<html><body><h1>x</h1></body></html>')).pathname).toBe(
			'/compartido/enlace'
		);
	});

	test('what it sent, read into days', () => {
		const sent = readSent(decodeURIComponent(new URL(runOn(PAGE)).hash.slice(9)));
		const orders = readOrders({ ...sent!, today: '2026-12-09' }, '2026-12-09');
		expect(orders.map((o) => [o.number, o.day, o.totalCents])).toEqual([
			['404-1111111-2222222', '2026-12-09', 2558],
			['405-3333333-4444444', '2026-12-05', 1899],
			['406-5555555-6666666', '2026-12-02', 3835]
		]);
		expect(orders.map((o) => o.shipments[0]!.delivery)).toEqual([
			{ expected: '2026-12-10', received: null },
			{ expected: null, received: '2026-12-07' },
			{ expected: '2026-12-23', received: null }
		]);
		expect(orders[0]!.shipments[0]!.tracking).toContain('/progress-tracker/package');
		expect(orders[2]!.shipments[0]!.tracking).toBeNull();
		expect(orders[1]!.shipments[0]!.products).toEqual([{ asin: '8402425410', title: 'Un libro' }]);
	});

	test('the browser’s day only when it is near the server’s', () => {
		const sent = readSent(
			JSON.stringify({
				hoy: '2020-01-01',
				o: [
					{
						n: '404-1111111-2222222',
						d: '9 de diciembre de 2026',
						t: '1,00 €',
						s: [{ e: 'Llega hoy', p: [{ a: 'B0023BYDHK', t: 'x' }] }]
					}
				]
			})
		);
		expect(readOrders(sent!, '2026-12-09')[0]!.shipments[0]!.delivery).toEqual({
			expected: '2026-12-09',
			received: null
		});
	});

	test('what is not well formed is left out', () => {
		expect(readSent('no')).toBeNull();
		expect(readSent(JSON.stringify({ hoy: 'ayer', o: [] }))).toBeNull();
		const sent = readSent(
			JSON.stringify({
				hoy: '2026-12-09',
				w: 'evil.com',
				o: [
					// The session id's shape is not taken for an order with no number.
					{
						n: '',
						d: '9 de diciembre de 2026',
						t: '1 €',
						s: [{ e: 'Llega hoy', p: [{ a: 'B0023BYDHK' }] }]
					},
					{
						n: '404-1111111-2222222',
						d: 'ayer',
						t: '1 €',
						s: [{ e: 'x', p: [{ a: 'B0023BYDHK' }] }]
					},
					{
						n: '404-1111111-3333333',
						d: '1 de diciembre de 2026',
						t: '1 €',
						s: [{ e: 'x', p: [{ a: 'nope' }] }]
					},
					5
				]
			})
		);
		expect(sent!.host).toBe('www.amazon.es');
		expect(readOrders(sent!, '2026-12-09')).toEqual([]);
	});

	test('the days its statuses say', () => {
		const t = '2026-12-09'; // A Wednesday.
		expect(deliveryOf('Llega hoy', t)).toEqual({ expected: t, received: null });
		expect(deliveryOf('Llega el 16 de diciembre', t)).toEqual({
			expected: '2026-12-16',
			received: null
		});
		expect(deliveryOf('Llega el viernes', t)).toEqual({ expected: '2026-12-11', received: null });
		expect(deliveryOf('Llega el miércoles', t)).toEqual({ expected: t, received: null });
		// Across the new year.
		expect(deliveryOf('Llega el 3 de enero', '2026-12-30')).toEqual({
			expected: '2027-01-03',
			received: null
		});
		expect(deliveryOf('Entregado el 28 de diciembre', '2027-01-02')).toEqual({
			expected: null,
			received: '2026-12-28'
		});
		expect(deliveryOf('Entregado ayer', t)).toEqual({ expected: null, received: '2026-12-08' });
		// Not known: left as it is.
		expect(deliveryOf('Enviado', t)).toBeNull();
		expect(deliveryOf('Devolución completada', t)).toBeNull();
		expect(placedOn('31 de diciembre de 2025', t)).toBe('2025-12-31');
		expect(placedOn('30 de febrero de 2026', t)).toBeNull();
	});

	test('a choice is named by what it does, its order and product', () => {
		const wish = {
			id: 7,
			title: 'x',
			person: 'Ana',
			me: false,
			priceCents: null,
			currency: null,
			shippingCents: null,
			extraCents: null,
			secret: false
		};
		expect(choiceOf({ kind: 'comprar', key: '404-1:B0', wish, chosen: true })).toBe(
			'comprar:404-1:B0:7'
		);
		expect(
			choiceOf({
				kind: 'actualizar',
				key: '404-1:B0',
				wish,
				was: { expected: null, received: null, tracking: null }
			})
		).toBe('actualizar:404-1:B0');
		expect(choiceOf({ kind: 'otra', key: '404-1:B0' })).toBe('otra:404-1:B0');
		expect(choiceOf({ kind: 'al-dia', wish })).toBeNull();
	});
});
