import { describe, expect, test } from 'bun:test';
import { parseHTML } from 'linkedom';
import {
	choiceOf,
	deliveryOf,
	estimatedDelivery,
	isbn10Of,
	isbnOf,
	looksLike,
	looksLikeOrders,
	placedOn,
	productKeys,
	readOrders,
	readSent,
	sentFromAnswer,
	withoutAddresses
} from './shop-orders.ts';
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
		expect(orders[0]!.shop).toBe('Amazon');
		// A book's ASIN is its ISBN-10: found by its ISBN too, wished in another shop.
		expect(orders[1]!.shipments[0]!.products).toEqual([
			{
				title: 'Un libro',
				keys: ['amazon:8402425410', 'isbn:9788402425416'],
				priceCents: null,
				asin: '8402425410'
			}
		]);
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
		expect(choiceOf({ kind: 'comprar', key: '404-1:B0', wish, chosen: true, guess: false })).toBe(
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

	describe('IberLibro’s «Mis pedidos»', () => {
		/** One order as IberLibro draws it (2026-12-09), with invented data. */
		const book = (b: { title: string; isbn?: string; price: string; status?: string }) => `
<div class="item-detail"><div class="row"><div class="col-sm-4"><span><b>${b.title}</b></span><br><span>Autor Inventado</span></div>
 <div class="col-sm-4 col-xs-margin-top"><span>Estado: <b>${b.status ?? 'Enviado'}</b></span><p> Este artículo ha sido enviado. </p></div>
 <div class="col-sm-3 col-sm-offset-1 col-xs-margin-top"><span>Precio: <span class="price ">${b.price}</span></span></div></div>
 <div class="row"><div class="col-sm-11"><details class="disclosure"><summary> Descripción </summary><ul>${b.isbn ? `<li><b>ISBN:</b> ${b.isbn}</li>` : ''}<li><b>Editorial:</b> Penguin</li></ul></details></div></div></div>`;
		const order = (o: {
			number: string;
			day: string;
			total: string;
			parts: { estimated: string; books: string }[];
		}) => `
<div class="panel panel-default "><div class="panel-heading"><div class="row"><div class="col-sm-9"><h2 class="large">N° de pedido ${o.number}</h2> Pedido realizado el ${o.day} <div> ¿Necesita ayuda con su pedido? <a href="https://www.iberlibro.com/atencion-al-cliente">Visite el servicio de asistencia</a></div></div><div class="col-sm-3"><span>Importe total: <span class="price">${o.total}</span></span></div></div></div>
<div class="panel-body">${o.parts
			.map(
				(
					p,
					i
				) => `<div class="purchase-order" id="purchase-order-${i}"><div class="bookseller-heading">Librería: <a href="https://www.iberlibro.com/Libreria/1/sf">Librería</a><span>, Madrid</span></div>
 ${p.books}
 <div class="payment-shipping-detail"><div class="row"><div class="col-sm-4"><span><b>Fecha estimada de entrega:</b><br>${p.estimated}</span></div><div class="col-sm-4"> Tiempo de envío: 7-12 días laborales </div><div class="col-sm-3"><div>Gastos de envío: <span class="price">EUR 3,00</span></div></div></div>
 <details class="disclosure"><summary> Detalles de pago y de envío </summary><div class="row"><div class="col-sm-8"> Dirección de envío:<br> Persona Inventada<br> Calle Falsa 123<br> Pueblo 00000<br> Spain </div></div></details></div></div>`
			)
			.join('')}</div></div>`;
		const BOOKS = `<html><body>${order({
			number: '779651680',
			day: '25 de noviembre de 2026',
			total: 'EUR 41,27',
			parts: [
				{
					estimated: 'El 12 de diciembre de 2026',
					books:
						book({ title: 'Minds, Brains and Science', isbn: '9780140228670', price: 'EUR 5,23' }) +
						book({ title: 'Un libro sin ISBN', price: 'EUR 12,27' })
				}
			]
		})}${order({
			number: '757663887',
			day: '2 de julio de 2026',
			total: 'EUR 9,90',
			parts: [
				{
					estimated: 'El 10 de julio de 2026',
					books: book({ title: 'Viejo', isbn: '0140228675', price: 'EUR 6,90' })
				},
				{
					estimated: 'El 12 de julio de 2026',
					books: book({ title: 'Anulado', price: 'EUR 3,00', status: 'Cancelado' })
				}
			]
		})}</body></html>`;

		test('the bookmark reads its orders and books, never the address', () => {
			const url = new URL(runOn(BOOKS, 'www.iberlibro.com'));
			expect(url.pathname).toBe('/deseos/pedidos');
			const json = decodeURIComponent(url.hash.slice('#pedidos='.length));
			expect(json).not.toContain('Calle Falsa');
			expect(json).not.toContain('Persona Inventada');
			const sent = JSON.parse(json);
			expect(sent.k).toBe('iberlibro');
			expect(sent.o[0]).toEqual({
				n: '779651680',
				d: 'Pedido realizado el 25 de noviembre de 2026',
				t: 'EUR 41,27',
				s: [
					{
						e: '',
						e2: '',
						f: 'Fecha estimada de entrega:El 12 de diciembre de 2026',
						p: [
							{
								a: '',
								i: '9780140228670',
								t: 'Minds, Brains and Science',
								pr: 'EUR 5,23',
								e: 'Enviado'
							},
							{ a: '', i: '', t: 'Un libro sin ISBN', pr: 'EUR 12,27', e: 'Enviado' }
						],
						tr: ''
					}
				]
			});
		});

		test('read: its prices, its ISBN, the estimate as the delivery; cancelled ones left out', () => {
			const sent = readSent(
				decodeURIComponent(new URL(runOn(BOOKS, 'www.iberlibro.com')).hash.slice(9))
			);
			const [recent, old] = readOrders({ ...sent!, today: '2026-12-09' }, '2026-12-09');
			expect(recent).toMatchObject({
				number: '779651680',
				day: '2026-11-25',
				totalCents: 4127,
				shop: 'IberLibro'
			});
			expect(recent!.shipments[0]!.delivery).toEqual({ expected: '2026-12-12', received: null });
			expect(recent!.shipments[0]!.products).toEqual([
				{
					title: 'Minds, Brains and Science',
					keys: ['isbn:9780140228670', 'amazon:0140228675'],
					priceCents: 523,
					asin: '0140228675'
				},
				{ title: 'Un libro sin ISBN', keys: [], priceCents: 1227, asin: null }
			]);
			// Its estimate long past: come. The cancelled bookshop's part, out.
			expect(old!.shipments).toHaveLength(1);
			expect(old!.shipments[0]!.delivery).toEqual({ expected: null, received: '2026-07-10' });
			expect(old!.shipments[0]!.products[0]!.keys).toEqual([
				'isbn:9780140228670',
				'amazon:0140228675'
			]);
		});
	});

	test('ISBNs: checked, an ISBN-10 made 13, and back', () => {
		expect(isbnOf('978-0-14-022867-0')).toBe('9780140228670');
		expect(isbnOf('0140228675')).toBe('9780140228670');
		expect(isbnOf('9780140228671')).toBeNull();
		expect(isbnOf('B0023BYDHK')).toBeNull();
		expect(isbnOf('080442957X')).toBe('9780804429573');
		expect(isbn10Of('9780804429573')).toBe('080442957X');
		expect(isbn10Of('9791032305690')).toBeNull();
		expect(productKeys({ asin: 'B0023BYDHK' })).toEqual(['amazon:B0023BYDHK']);
		expect(productKeys({ isbn: '9791032305690' })).toEqual(['isbn:9791032305690']);
	});

	test('the estimate of a delivery, and names that look like the same product', () => {
		expect(estimatedDelivery('El 12 de diciembre de 2026', '2026-12-09')).toEqual({
			expected: '2026-12-12',
			received: null
		});
		// A week past: come, that day.
		expect(estimatedDelivery('El 3 de diciembre de 2026', '2026-12-09')).toEqual({
			expected: '2026-12-03',
			received: null
		});
		expect(estimatedDelivery('El 1 de diciembre de 2026', '2026-12-09')).toEqual({
			expected: null,
			received: '2026-12-01'
		});
		expect(estimatedDelivery('sin fecha', '2026-12-09')).toBeNull();
		expect(
			looksLike('Minds, Brains and Science (Pelican)', 'Minds, Brains and Science - Searle')
		).toBe(true);
		expect(looksLike('El Quijote', 'El Quijote de la Mancha, edición ilustrada')).toBe(false);
		expect(
			looksLike('Auriculares Sony WH-1000XM5', 'Sony WH-1000XM5 auriculares inalámbricos')
		).toBe(true);
		expect(looksLike('Cuerda de 10 m', 'Interfaz de audio USB')).toBe(false);
	});

	test('any other shop: the page’s text without addresses, and what the AI says in the same shape', () => {
		const page = [
			'Mis pedidos',
			'Pedido nº 12345',
			'Pedido el 3 de diciembre de 2026',
			'Dirección de envío:',
			'Persona Inventada',
			'Calle Falsa 123',
			'',
			'Llega el 12 de diciembre',
			'Facturado a Otra Persona, 04820 Pueblo',
			'Pueblo Inventado 04820',
			'Total: 23,50 €'
		].join('\n');
		expect(looksLikeOrders(page)).toBe(true);
		expect(looksLikeOrders('Una receta del 3 de diciembre')).toBe(false);
		const clean = withoutAddresses(page);
		expect(clean).not.toContain('Calle Falsa');
		expect(clean).not.toContain('Persona Inventada');
		expect(clean).not.toContain('04820');
		expect(clean).toContain('Pedido nº 12345');
		expect(clean).toContain('Total: 23,50 €');

		const sent = readSent(
			JSON.stringify(
				sentFromAnswer(
					{
						orders: [
							{
								number: '12345',
								placed: '2026-12-03',
								total: '23,50 €',
								items: [
									{
										title: 'Taza',
										isbn: '',
										price: '8,50 €',
										status: 'Enviado',
										expected: '2026-12-12',
										received: ''
									},
									{
										title: 'Libro',
										isbn: '9780140228670',
										price: '15 €',
										status: 'Entregado',
										expected: '',
										received: '2026-12-05'
									},
									{
										title: 'Futuro',
										isbn: '',
										price: '',
										status: '',
										expected: '',
										received: '2027-01-01'
									}
								]
							},
							{ number: 'con espacios raros!', placed: 'ayer', total: '', items: [] }
						]
					},
					'tienda.com',
					'2026-12-09'
				)
			)
		);
		expect(sent).toMatchObject({ reader: 'ia', host: 'tienda.com' });
		const [o] = readOrders(sent!, '2026-12-09');
		expect(o).toMatchObject({
			number: '12345',
			day: '2026-12-03',
			totalCents: 2350,
			shop: 'tienda.com'
		});
		expect(o!.shipments.map((s) => s.delivery)).toEqual([
			{ expected: '2026-12-12', received: null },
			{ expected: null, received: '2026-12-05' },
			// «Come» in the future is no day.
			null
		]);
		expect(o!.shipments[1]!.products[0]!.keys).toEqual(['isbn:9780140228670', 'amazon:0140228675']);
		expect(readOrders(sent!, '2026-12-09')).toHaveLength(1);
	});
});
