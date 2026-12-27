/**
 * Dinero's calculator: a stack in reverse Polish notation, in whole cents (as comun/expenses.ts).
 * The oldest on top; at the bottom the last one (X), the one pasted in a field. Each operation takes
 * the last two (Y and X) and leaves its result in their place. All are euros: in ×, ÷ and %, X is
 * read as a number (6,00 € → 6), what is typed for «entre 6» or «el 21 %».
 */

import { euros } from 'comun/expenses.ts';

export type Item = {
	id: number;
	cents: number;
	/** Where it comes from: «Mercadona · 12 dic», «A mano», «Mercadona ÷ 6»… */
	label: string;
	/** Typed on the keypad: an operation names it by its amount. */
	typed?: boolean;
	/** An operation's result: in brackets inside another one. */
	composite?: boolean;
	/**
	 * The page's amounts it comes from (their highlighter marks, Calculator.svelte): a result keeps
	 * those of both; a mark lasts while something in the stack comes from it.
	 */
	marks?: number[];
};

const joinMarks = (...items: Item[]) => {
	const marks = [...new Set(items.flatMap((i) => i.marks ?? []))];
	return marks.length ? { marks } : {};
};

export type Calc = { stack: Item[]; entry: string };

export type Key =
	| '0'
	| '1'
	| '2'
	| '3'
	| '4'
	| '5'
	| '6'
	| '7'
	| '8'
	| '9'
	| ','
	| 'back'
	| 'sign'
	| 'enter'
	| '+'
	| '-'
	| '×'
	| '÷'
	| '%'
	| 'sum';

export const BINARY = ['+', '-', '×', '÷', '%'] as const;
type Binary = (typeof BINARY)[number];

/** Up to a thousand million euros: more is not a household's sum. */
export const MAX_CENTS = 100_000_000_000;
const MAX_WHOLE_DIGITS = 9;

export const TYPED_LABEL = 'A mano';

/** A new id for each line (the list's keys). */
let lastId = 0;
export const nextId = (stack: Item[] = []) => {
	lastId = Math.max(lastId, ...stack.map((i) => i.id)) + 1;
	return lastId;
};

/** «12,5» or «-3» (what is being typed) in cents; null while it is nothing yet. */
export function entryCents(entry: string): number | null {
	const m = entry.match(/^(-?)(\d*)(?:,(\d{0,2}))?$/);
	if (!m || (!m[2] && !m[3])) return null;
	const cents = Number(m[2] || '0') * 100 + Number((m[3] ?? '').padEnd(2, '0'));
	return m[1] ? -cents : cents;
}

/** What is being typed, as shown: «−12.345,5». Dots from five digits on, as euros() writes. */
export function entryText(entry: string): string {
	const m = entry.match(/^(-?)(\d*)(,\d{0,2})?$/);
	if (!m) return entry;
	const digits = m[2] || (m[3] !== undefined ? '0' : '');
	const whole = digits.length > 4 ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : digits;
	return `${m[1] ? '−' : ''}${whole}${m[3] ?? ''}`;
}

/** 600 → «6»; 2150 → «21,5»: X read as a number, in the labels of ×, ÷ and %. */
export function plainNumber(cents: number): string {
	return euros(cents)
		.replace(/\s?€$/, '')
		.replace(/,00$/, '')
		.replace(/(,\d)0$/, '$1');
}

/** n ÷ d to the nearest whole (a half, away from zero), without losing cents. */
function divRound(n: bigint, d: bigint): bigint {
	const neg = n < 0n !== d < 0n;
	const a = n < 0n ? -n : n;
	const b = d < 0n ? -d : d;
	const q = (2n * a + b) / (2n * b);
	return neg ? -q : q;
}

const name = (item: Item) =>
	item.typed ? euros(item.cents) : item.composite ? `(${item.label})` : item.label;

type Result = { ok: true; calc: Calc } | { ok: false; error: string };

/** What was typed, if anything, into the stack: before operating, as HP calculators do. */
function flush(calc: Calc): Calc {
	const cents = entryCents(calc.entry);
	if (cents === null) return { ...calc, entry: '' };
	return {
		stack: [...calc.stack, { id: nextId(calc.stack), cents, label: TYPED_LABEL, typed: true }],
		entry: ''
	};
}

function operate(y: Item, x: Item, op: Binary): { cents: number; label: string } | string {
	const Y = BigInt(y.cents);
	const X = BigInt(x.cents);
	let cents: bigint;
	let label: string;
	switch (op) {
		case '+':
			cents = Y + X;
			label = `${name(y)} + ${name(x)}`;
			break;
		case '-':
			cents = Y - X;
			label = `${name(y)} − ${name(x)}`;
			break;
		case '×':
			cents = divRound(Y * X, 100n);
			label = `${name(y)} × ${plainNumber(x.cents)}`;
			break;
		case '÷': {
			if (X === 0n) return 'No se puede dividir entre cero.';
			cents = divRound(Y * 100n, X);
			label = `${name(y)} ÷ ${plainNumber(x.cents)}`;
			// By a whole number (among 6): what is left over or short, shared out to the cent.
			if (X % 100n === 0n) {
				const left = Y - cents * (X / 100n);
				if (left !== 0n)
					label += ` (${left > 0n ? 'sobra' : 'falta'} ${euros(Number(left < 0n ? -left : left))})`;
			}
			break;
		}
		case '%':
			cents = divRound(Y * X, 10_000n);
			label = `${plainNumber(x.cents)} % de ${name(y)}`;
			break;
	}
	if (cents > BigInt(MAX_CENTS) || cents < -BigInt(MAX_CENTS))
		return 'El resultado es demasiado grande.';
	return { cents: Number(cents), label };
}

/** A key. If it cannot be (a number missing, by zero…), says why and changes nothing. */
export function press(calc: Calc, key: Key): Result {
	const ok = (next: Calc): Result => ({ ok: true, calc: next });

	// The digits; only the five operations are left for the `default` below.
	if (/^\d$/.test(key)) {
		const next = calc.entry === '0' ? key : calc.entry === '-0' ? `-${key}` : calc.entry + key;
		const m = next.match(/^-?(\d*)(?:,(\d*))?$/)!;
		if ((m[2]?.length ?? 0) > 2) return { ok: false, error: 'Solo hasta los céntimos.' };
		if (m[1]!.length > MAX_WHOLE_DIGITS) return { ok: false, error: 'Demasiadas cifras.' };
		return ok({ ...calc, entry: next });
	}
	switch (key) {
		case ',':
			if (calc.entry.includes(',')) return ok(calc);
			return ok({
				...calc,
				entry: calc.entry === '' || calc.entry === '-' ? `${calc.entry}0,` : `${calc.entry},`
			});
		case 'back':
			return ok({ ...calc, entry: calc.entry.slice(0, -1) });
		case 'sign': {
			if (calc.entry)
				return ok({
					...calc,
					entry: calc.entry.startsWith('-') ? calc.entry.slice(1) : `-${calc.entry}`
				});
			const x = calc.stack.at(-1);
			if (!x) return { ok: false, error: 'No hay ningún importe al que cambiar el signo.' };
			const label =
				x.label.startsWith('−(') && x.label.endsWith(')') ? x.label.slice(2, -1) : `−(${x.label})`;
			return ok({
				...calc,
				stack: [
					...calc.stack.slice(0, -1),
					{ ...x, id: nextId(calc.stack), cents: -x.cents, label: x.typed ? x.label : label }
				]
			});
		}
		case 'enter': {
			if (entryCents(calc.entry) !== null) return ok(flush(calc));
			// Nothing typed: the last one again (to add it twice).
			const x = calc.stack.at(-1);
			if (!x) return { ok: false, error: 'Escribe un importe o toca uno de la página.' };
			return ok({ entry: '', stack: [...calc.stack, { ...x, id: nextId(calc.stack) }] });
		}
		case 'sum': {
			const flushed = flush(calc);
			if (flushed.stack.length < 2)
				return { ok: false, error: 'Hacen falta dos importes para sumar.' };
			const cents = flushed.stack.reduce((s, i) => s + i.cents, 0);
			if (Math.abs(cents) > MAX_CENTS)
				return { ok: false, error: 'El resultado es demasiado grande.' };
			return ok({
				entry: '',
				stack: [
					{
						id: nextId(flushed.stack),
						cents,
						label: `Suma de ${flushed.stack.length}`,
						...joinMarks(...flushed.stack)
					}
				]
			});
		}
		default: {
			const flushed = flush(calc);
			if (flushed.stack.length < 2) return { ok: false, error: 'Hacen falta dos importes.' };
			const y = flushed.stack.at(-2)!;
			const x = flushed.stack.at(-1)!;
			const result = operate(y, x, key as Binary);
			if (typeof result === 'string') return { ok: false, error: result };
			return ok({
				entry: '',
				stack: [
					...flushed.stack.slice(0, -2),
					{ id: nextId(flushed.stack), ...result, composite: true, ...joinMarks(y, x) }
				]
			});
		}
	}
}

/** A line, one place up (-1) or down (1). */
export function move(stack: Item[], index: number, dir: -1 | 1): Item[] {
	const to = index + dir;
	if (index < 0 || index >= stack.length || to < 0 || to >= stack.length) return stack;
	const next = [...stack];
	[next[index], next[to]] = [next[to]!, next[index]!];
	return next;
}

/**
 * The amounts in a text as euros() writes them («1234,56 €», «12.345,67 €», with their sign): where
 * each starts and ends, and its cents.
 */
const AMOUNT = /(?<![\d.,])([−+-]?)(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})[ \u00a0]€/g;
export function amountsIn(text: string): { start: number; end: number; cents: number }[] {
	return [...text.matchAll(AMOUNT)].map((m) => {
		const cents = Number(m[2]!.replace(/\./g, '')) * 100 + Number(m[3]);
		return {
			start: m.index,
			end: m.index + m[0].length,
			cents: m[1] === '−' || m[1] === '-' ? -cents : cents
		};
	});
}

/** A text's amount at a position (the finger's), if any: right at its end too. */
export function amountAt(text: string, offset: number) {
	return amountsIn(text).find((a) => offset >= a.start && offset <= a.end) ?? null;
}

/**
 * Where an amount comes from, by the text around it: without the amounts, spare spaces or the last
 * «:» or «·»; cut if long. Empty if it says nothing (only digits and signs).
 */
export function cleanLabel(text: string, max = 60): string {
	const s = text
		.replace(AMOUNT, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^[·:;,()+−-]+\s*|\s*[·:;,(+−-]+$/g, '')
		.trim();
	if (!/\p{L}/u.test(s)) return '';
	return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** For an amount's field, «1234,56» as the pages fill them; a `type="number"` one wants its dot. */
export const toInput = (cents: number, number = false) => {
	const text = (cents / 100).toFixed(2);
	return number ? text : text.replace('.', ',');
};
