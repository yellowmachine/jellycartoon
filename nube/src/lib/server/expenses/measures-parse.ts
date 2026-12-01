import { cleanKind, type Measure } from '#lib/measures.ts';

/**
 * Each product's measure, for the price by litre or kilo: what the AI is asked of a batch of
 * products by their receipts' texts, and its answer as kept. Only what the text says: a size
 * guessed would compare wrong. Every property required and no others (OpenRouter's strict schemas);
 * the enum alone on a string type (openrouter-schema-enum).
 */

/** A product to measure: its text as written, and a few of its lines, to tell a pack from one. */
export interface ProductToMeasure {
	key: string;
	text: string;
	/** Quantity (units or kg; null, not said) and amount in cents. */
	examples: { quantity: number | null; amount: number }[];
}

export const MEASURES_SCHEMA = {
	type: 'object',
	properties: {
		products: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					n: { type: 'integer' },
					byWeight: { type: 'boolean' },
					units: { type: 'integer' },
					size: { type: 'number' },
					unit: { type: 'string', enum: ['ml', 'g'] },
					kind: { type: 'string' }
				},
				required: ['n', 'byWeight', 'units', 'size', 'unit', 'kind'],
				additionalProperties: false
			}
		}
	},
	required: ['products'],
	additionalProperties: false
};

const euros = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
const amount = (q: number | null) => (q === null ? 'sin cantidad' : String(q).replace('.', ','));

export function measuresPrompt(products: ProductToMeasure[]) {
	const list = products
		.map(
			(p, n) =>
				`${n + 1}. ${p.text} — ${p.examples.map((e) => `${amount(e.quantity)} por ${euros(e.amount)} €`).join('; ')}`
		)
		.join('\n');
	return (
		'Son productos de tickets de compra españoles, con su texto tal cual (abreviado) y algunas ' +
		'de sus líneas: cantidad (unidades, o kg si se vende al peso) y lo que costó. Es para ' +
		'comparar su precio por litro o por kilo entre tiendas. Para cada uno, por su número n: ' +
		'byWeight, si se vende al peso y su cantidad son kg (fruta, verdura, carne o pescado al ' +
		'corte; las cantidades con decimales lo delatan); units, cuántas unidades trae cada una que ' +
		'se compra (un pack de 6 latas, 6; «PACK 6X33», 6; suelto, 1); size, lo que mide cada una ' +
		'de esas unidades, y unit, «ml» si es líquido o «g» si no: «33CL» son 330 ml, «1L» 1000 ml, ' +
		'«1,5L» 1500 ml, «500G» 500 g, «1KG» 1000 g, «6X33CL» units 6 y size 330. Solo lo que dice ' +
		'el texto: si no pone cuánto mide, size 0 (no lo adivines por el precio ni por lo habitual). ' +
		'Al peso, units 1 y size 0. Y kind, qué es, genérico, corto y en minúsculas, para comparar ' +
		'lo mismo entre tiendas: sin marca ni tamaño ni formato («CERVEZA MAHOU LATA 33CL» y «PACK ' +
		'6X33 HACENDADO», «cerveza»; «LECHE ENTERA PASCUAL 1L», «leche»; «ARROZ REDONDO SOS 1KG», ' +
		'«arroz»), separando solo lo que es otra cosa («leche sin lactosa», «cerveza sin alcohol», ' +
		'«aceite de oliva» y «aceite de girasol»). Nunca te saltes ninguno.\n\n' +
		list
	);
}

/** Within what a product can be: a misread answer is not kept as it came. */
const MAX_UNITS = 100;
const MAX_SIZE = 50_000;

/** The answer, each by its product's key; those it did not give, or gave wrong, missing. */
export function measuresFromAnswer(
	products: ProductToMeasure[],
	answer: unknown
): Map<string, Measure> {
	const out = new Map<string, Measure>();
	const items = (answer as { products?: unknown })?.products;
	if (!Array.isArray(items)) return out;
	for (const item of items) {
		const { n, byWeight, units, size, unit, kind } = (item ?? {}) as Record<string, unknown>;
		const product = typeof n === 'number' ? products[n - 1] : undefined;
		if (!product || typeof byWeight !== 'boolean') continue;
		const known =
			!byWeight &&
			typeof size === 'number' &&
			size > 0 &&
			size <= MAX_SIZE &&
			(unit === 'ml' || unit === 'g');
		out.set(product.key, {
			byWeight,
			units:
				!byWeight &&
				Number.isInteger(units) &&
				(units as number) >= 1 &&
				(units as number) <= MAX_UNITS
					? (units as number)
					: 1,
			size: known ? size : null,
			unit: known ? unit : null,
			// None said: the product alone, as its text.
			kind: cleanKind(kind) ?? cleanKind(product.key)
		});
	}
	return out;
}
