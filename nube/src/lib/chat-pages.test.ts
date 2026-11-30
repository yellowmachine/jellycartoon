import { expect, test } from 'bun:test';
import { openPage, PAGES } from './chat-pages.ts';

/** The pages «Preguntar» opens (#504 phase 3): only these, with the filters their pages read. */

test('each page, with the filters its own page reads from the address', () => {
	expect(openPage('gastos_mes', { month: '2026-10' })).toEqual({
		href: '/gastos?mes=2026-10',
		label: 'Dinero, 2026-10'
	});
	expect(openPage('ingresos_mes', { month: '2026-09' })).toMatchObject({
		href: '/gastos/ingresos?mes=2026-09'
	});
	expect(openPage('analisis', {})).toMatchObject({ href: '/gastos/analisis' });
	expect(openPage('analisis', { months: 12, without_fixed: true })).toEqual({
		href: '/gastos/analisis?meses=12&fijos=no',
		label: 'Dinero → Análisis, 12 meses, sin fijos'
	});
	expect(
		openPage('busqueda', { words: ' Mercadona ', from_day: '2026-07-12', to_day: '2026-07-14' })
	).toEqual({
		href: '/gastos/busqueda?q=Mercadona&desde=2026-07-12&hasta=2026-07-14',
		label: 'Dinero → Búsqueda «Mercadona» del 2026-07-12 al 2026-07-14'
	});
	expect(openPage('facturas', { kind: 'Agua' })).toMatchObject({
		href: '/gastos/facturas?de=Agua'
	});
	expect(openPage('agenda', { day: '2026-11-16', month_view: true })).toMatchObject({
		href: '/agenda?dia=2026-11-16&vista=mes'
	});
	expect(openPage('notas', { words: 'coche' })).toMatchObject({ href: '/notas?q=coche' });
	expect(openPage('viajes', {})).toEqual({ href: '/viajes', label: 'Viajes' });
});

test('what is wrong, in words for the AI; never an address it wrote', () => {
	expect(openPage('gastos_mes', { month: 'octubre' })).toBe('Falta el mes, AAAA-MM.');
	expect(openPage('busqueda', {})).toBe('Falta qué buscar o entre qué días.');
	expect(openPage('https://malo.example', {})).toBe(
		'No hay ninguna página «https://malo.example».'
	);
	expect(openPage('__proto__', {})).toBe('No hay ninguna página «__proto__».');
	// Filters it does not know, or out of range, left out or by default.
	expect(openPage('analisis', { months: 7, href: '//malo' })).toMatchObject({
		href: '/gastos/analisis'
	});
	expect(openPage('facturas', { kind: 'Teléfono' })).toMatchObject({
		href: '/gastos/facturas?de=Luz'
	});
	expect(openPage('agenda', { day: '2026-13-01' })).toMatchObject({ href: '/agenda' });
	// Every page opens with no filters but those that need one.
	for (const name of Object.keys(PAGES))
		expect(typeof openPage(name, { month: '2026-10', words: 'x' })).toBe('object');
});

test('the wishes, of a shop if said', () => {
	expect(openPage('deseos', {})).toEqual({ href: '/deseos', label: 'Deseos' });
	expect(openPage('deseos', { shop: 'Amazon' })).toEqual({
		href: '/deseos?tienda=Amazon',
		label: 'Deseos de Amazon'
	});
});

test('Energía → Simulación: an offer as the page reads it, on top of what is open', () => {
	// One price: its fields, the unit and the power's valle as punta's.
	expect(
		openPage('simulacion', { offer_a: { name: 'Octopus', price: 0.12, power_punta: 0.08 } })
	).toEqual({
		href: '/enchufes/simulacion?a_nombre=Octopus&a_precio=0.12&a_pp1=0.08&a_pp2=0.08&a_tipo=fijo&a_unidad=dia',
		label: 'Energía → Simulación, con Octopus'
	});
	// By periods: llano missing, punta's; a stray single price, out.
	const periods = openPage('simulacion', {
		offer_b: { punta: 0.2, valle: 0.08, price: 0.15, power_punta: 3, power_unit: 'año' }
	});
	expect(periods).toMatchObject({ label: 'Energía → Simulación, con Oferta B' });
	const q = new URL((periods as { href: string }).href, 'http://x').searchParams;
	expect(Object.fromEntries(q)).toEqual({
		b_p1: '0.2',
		b_p3: '0.08',
		b_pp1: '3',
		b_p2: '0.2',
		b_pp2: '3',
		b_tipo: 'periodos',
		b_unidad: 'año'
	});
	// Without the energy's price or the power's, what is missing.
	expect(openPage('simulacion', { offer_a: { power_punta: 0.08 } })).toContain(
		'precio de la energía'
	);
	expect(openPage('simulacion', { offer_a: { price: 0.1 } })).toContain('potencia');

	// What is open stays: only what is asked changes; other pages' addresses are not kept.
	const current =
		'/enchufes/simulacion?a_tipo=fijo&a_precio=0.1&a_pp1=0.07&a_pp2=0.07&mover=20&aparato=x';
	const moved = openPage('simulacion', { valley_percent: 50, appliances: ['p1', 'p2'] }, current);
	expect(new URL((moved as { href: string }).href, 'http://x').search).toBe(
		'?a_tipo=fijo&a_precio=0.1&a_pp1=0.07&a_pp2=0.07&mover=50&aparato=p1&aparato=p2'
	);
	expect(openPage('simulacion', { valley_percent: 0, appliances: [] }, current)).toMatchObject({
		href: '/enchufes/simulacion?a_tipo=fijo&a_precio=0.1&a_pp1=0.07&a_pp2=0.07'
	});
	expect(openPage('simulacion', {}, '/gastos?mes=2026-10')).toEqual({
		href: '/enchufes/simulacion',
		label: 'Energía → Simulación'
	});
	expect(
		openPage(
			'simulacion',
			{ remove_offers: ['B'] },
			'/enchufes/simulacion?b_tipo=fijo&b_precio=1&mover=5'
		)
	).toMatchObject({ href: '/enchufes/simulacion?mover=5' });
	// Four of them (#669): C and D too; taken off, the one waiting goes in; which kept one, kept.
	expect(
		openPage(
			'simulacion',
			{ offer_d: { name: 'Luz D', price: 0.1, power_punta: 0.07 }, remove_offers: ['a'] },
			'/enchufes/simulacion?guardada=3&a_precio=1&a_pp1=1&a_pp2=1&n_nombre=Nueva&n_precio=0.2'
		)
	).toEqual({
		href: '/enchufes/simulacion?guardada=3&a_nombre=Nueva&a_precio=0.2&d_nombre=Luz+D&d_precio=0.1&d_pp1=0.07&d_pp2=0.07&d_tipo=fijo&d_unidad=dia',
		label: 'Energía → Simulación, con Nueva y Luz D'
	});
});
