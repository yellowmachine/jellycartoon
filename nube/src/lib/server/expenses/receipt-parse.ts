import {
	EXPENSE_CATEGORIES,
	LINE_TAGS,
	isCategory,
	isCurrency,
	isDay,
	isTag,
	linesSum,
	MAX_LINES,
	type ExpenseInput
} from 'comun/expenses.ts';

/**
 * What the vision model is asked for, a receipt as read (#194): the same for Ollama's structured
 * outputs (https://docs.ollama.com/capabilities/structured-outputs) and OpenRouter's, which wants
 * every property required and no others.
 */
export const RECEIPT_SCHEMA = {
	type: 'object',
	properties: {
		store: { type: 'string' },
		date: { type: 'string' },
		total: { type: 'number' },
		currency: { type: 'string' },
		category: { type: 'string', enum: [...EXPENSE_CATEGORIES] },
		lines: {
			type: 'array',
			items: {
				type: 'object',
				properties: {
					text: { type: 'string' },
					quantity: { type: 'number' },
					amount: { type: 'number' },
					tag: { type: 'string', enum: [...LINE_TAGS] }
				},
				required: ['text', 'quantity', 'amount', 'tag'],
				additionalProperties: false
			}
		}
	},
	required: ['store', 'date', 'total', 'currency', 'category', 'lines'],
	additionalProperties: false
};

/** The same, of a photo with several: each one apart. */
export const RECEIPTS_SCHEMA = {
	type: 'object',
	properties: { tickets: { type: 'array', items: RECEIPT_SCHEMA } },
	required: ['tickets'],
	additionalProperties: false
};

/** At most, from one photo. */
export const MAX_RECEIPTS = 10;

const ONE = 'Es la foto de un ticket de compra, casi siempre español. Extrae: ';

const SEVERAL =
	'Es la foto de uno o varios tickets de compra, casi siempre españoles. Devuelve cada ticket ' +
	'aparte, en el orden en que aparecen (de izquierda a derecha y de arriba abajo), sin mezclar ' +
	'las líneas de uno con las de otro; si no se ve ninguno, la lista vacía. El recibo de la ' +
	'tarjeta de una compra que también está en la foto no es otro ticket. Un ticket puede estar ' +
	'girado o torcido: léelo en su orientación. De cada ticket extrae: ';

const WHAT =
	'la tienda (su nombre ' +
	'comercial, sin «S.A.» ni la dirección), la fecha (YYYY-MM-DD), el total pagado, la moneda ' +
	'del ticket (código ISO de tres letras: EUR, USD, GBP…; sin símbolo ni moneda escrita, EUR), la ' +
	`categoría que mejor le va de estas: ${EXPENSE_CATEGORIES.join(', ')} (Restaurantes es también ` +
	'bares y cafeterías); y cada línea de producto con su texto tal cual, la cantidad (unidades o ' +
	'kg), el importe de la línea y qué es, de estas: ' +
	`${LINE_TAGS.join(', ')}. Comida preparada son platos hechos, pizzas, y en un bar o restaurante ` +
	'los platos, menús, raciones y bocadillos. Alcohol es cerveza, vino y licores con alcohol; la ' +
	'cerveza sin alcohol o 0,0 y el café son Bebidas. Caprichos son dulces, snacks, helados y ' +
	'chucherías. Los descuentos, como líneas con importe negativo y Otros. No pongas como líneas el total, el subtotal, el ' +
	'IVA, la forma de pago ni el cambio. Los importes, tal cual en la moneda del ticket, sin ' +
	'convertirlos. Los números de un ticket español usan coma decimal (6,12 es 6.12); los de uno ' +
	'de EE. UU. o del Reino Unido, punto decimal y coma de miles (1,234.50 es 1234.50). Sin ' +
	'líneas que leer (una gasolinera, un restaurante), una sola con lo que fue y el total.';

/**
 * The prompt, with the shops already written down (as corrected): a name misread («Don Mario» for
 * «Don Market») comes out as the house wrote it, and the same shop is not written two ways.
 * `several`: the photo may have more than one (RECEIPTS_SCHEMA).
 */
export function receiptPrompt(knownStores: string[], several = false) {
	const prompt = (several ? SEVERAL : ONE) + WHAT;
	if (!knownStores.length) return prompt;
	return (
		`${prompt} Tiendas donde ya se ha comprado: ${knownStores.join(', ')}. Si el ticket ` +
		'es de una de ellas, escribe su nombre exactamente así; si es de otra, el que ponga el ticket.'
	);
}

/** The receipt's currency, as the model says it: none or nonsense, euros. */
export function currencyOf(answer: unknown) {
	const c = (answer as { currency?: unknown } | null)?.currency;
	const code = typeof c === 'string' ? c.trim().toUpperCase() : '';
	return isCurrency(code) ? code : 'EUR';
}

/** Euros as the model says them, to cents; nonsense, null. */
const toCents = (value: unknown) =>
	typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1_000_000
		? Math.round(value * 100)
		: null;

/**
 * The model's answer, to what the page shows to check: what it could not read is left empty or
 * guessed (today, «Otros», the lines' sum), for a person to correct.
 */
export function draftFromAnswer(answer: unknown, today: string): ExpenseInput {
	const a = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>;
	const lines = (Array.isArray(a.lines) ? a.lines : [])
		.slice(0, MAX_LINES)
		.flatMap((line: unknown) => {
			const l = (line && typeof line === 'object' ? line : {}) as Record<string, unknown>;
			const text = typeof l.text === 'string' ? l.text.trim().slice(0, 200) : '';
			const amount = toCents(l.amount);
			if (!text || amount === null) return [];
			const quantity =
				typeof l.quantity === 'number' && Number.isFinite(l.quantity) && l.quantity > 0
					? l.quantity
					: null;
			return [{ text, quantity, amount, tag: isTag(l.tag) ? l.tag : ('Otros' as const) }];
		});
	const store = typeof a.store === 'string' ? a.store.trim().slice(0, 120) : '';
	return {
		date: isDay(a.date) && a.date <= today ? a.date : today,
		store,
		category: isCategory(a.category) ? a.category : 'Otros',
		total: toCents(a.total) || linesSum(lines),
		lines
	};
}

/**
 * The receipts of a photo that may have several, each as `draftFromAnswer`, with its currency. One
 * with nothing read (no shop, no total, no lines) is not one.
 */
export function draftsFromAnswer(answer: unknown, today: string) {
	const list = (answer as { tickets?: unknown } | null)?.tickets;
	return (Array.isArray(list) ? list : [])
		.map((one: unknown) => ({ draft: draftFromAnswer(one, today), currency: currencyOf(one) }))
		.filter(({ draft }) => draft.store || draft.total || draft.lines.length)
		.slice(0, MAX_RECEIPTS);
}
