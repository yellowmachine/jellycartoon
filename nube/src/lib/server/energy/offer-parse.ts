/**
 * A light company's offer, read by the AI (Energía → Simulación): a screenshot of its web page, a
 * photo of a leaflet or its PDF. What OpenRouter's structured outputs are asked for (every property
 * required, no others) and what comes back, as the simulation form's fields: what it could read.
 */
export const OFFER_SCHEMA = {
	type: 'object',
	properties: {
		name: { type: 'string' },
		pricing: { type: 'string', enum: ['fijo', 'periodos'] },
		energyPrice: { type: 'number' },
		punta: { type: 'number' },
		llano: { type: 'number' },
		valle: { type: 'number' },
		powerPunta: { type: 'number' },
		powerValle: { type: 'number' },
		powerUnit: { type: 'string', enum: ['dia', 'mes', 'año'] },
		monthlyFee: { type: 'number' },
		promoPercent: { type: 'number' },
		promoMonths: { type: 'number' }
	},
	required: [
		'name',
		'pricing',
		'energyPrice',
		'punta',
		'llano',
		'valle',
		'powerPunta',
		'powerValle',
		'powerUnit',
		'monthlyFee',
		'promoPercent',
		'promoMonths'
	],
	additionalProperties: false
};

export const OFFER_PROMPT =
	'Es una oferta de luz de una comercializadora española para casas (tarifa 2.0TD): su web, un ' +
	'folleto o su PDF. Extrae, sin impuestos (sin IVA ni impuesto eléctrico), como los da la oferta: ' +
	'el nombre de la tarifa con la compañía, corto («Octopus Relax», «Iberdrola Plan Estable»); ' +
	'«pricing»: «fijo» si la energía tiene un solo precio a todas horas, «periodos» si tiene uno en ' +
	'punta, llano y valle; el precio de la energía en €/kWh (energyPrice si es uno; punta, llano y ' +
	'valle si son tres, y entonces energyPrice 0); el precio de la potencia en punta (P1) y en valle ' +
	'(P2), con su unidad: «dia» si es €/kW y día, «mes» si es €/kW y mes, «año» si es €/kW y año (si ' +
	'da uno solo para los dos, el mismo en los dos); una cuota fija al mes en € (de la tarifa o de un ' +
	'servicio que va con ella, como un mantenimiento), 0 si no hay; y una promoción sobre la ' +
	'energía: el porcentaje de descuento y cuántos meses dura (un «primer año» son 12), 0 y 0 si no ' +
	'hay. Si un precio viene en céntimos (12,5 c€/kWh), pásalo a euros (0,125). Los números usan coma ' +
	'decimal: 0,1234 es 0.1234. Sin inventar: lo que no ponga, 0 o vacío.';

const price = (value: unknown) =>
	typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1000
		? String(Number(value.toFixed(6))).replace('.', ',')
		: '';

/** What came back, as the form's fields under `prefix` (`a_`, `b_`): only what was read. */
export function offerFieldsFromAnswer(answer: unknown, prefix: string): Record<string, string> {
	const a = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>;
	const byPeriods = a.pricing === 'periodos' && price(a.punta) && price(a.valle);
	const fields: Record<string, string> = {
		nombre: typeof a.name === 'string' ? a.name.trim().slice(0, 40) : '',
		tipo: byPeriods ? 'periodos' : 'fijo',
		...(byPeriods
			? { p1: price(a.punta), p2: price(a.llano) || price(a.punta), p3: price(a.valle) }
			: { precio: price(a.energyPrice) }),
		pp1: price(a.powerPunta),
		pp2: price(a.powerValle) || price(a.powerPunta),
		unidad: a.powerUnit === 'mes' || a.powerUnit === 'año' ? a.powerUnit : 'dia',
		cuota: price(a.monthlyFee)
	};
	const percent = typeof a.promoPercent === 'number' ? Math.round(a.promoPercent) : 0;
	const months = typeof a.promoMonths === 'number' ? Math.round(a.promoMonths) : 0;
	if (percent > 0 && percent < 100 && months > 0 && months <= 24)
		Object.assign(fields, { promo: String(percent), meses: String(months) });
	return Object.fromEntries(
		Object.entries(fields)
			.filter(([, v]) => v !== '')
			.map(([k, v]) => [`${prefix}${k}`, v])
	);
}
