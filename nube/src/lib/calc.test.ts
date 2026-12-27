import { expect, test } from 'bun:test';
import {
	amountAt,
	amountsIn,
	cleanLabel,
	entryCents,
	entryText,
	move,
	press,
	toInput,
	type Calc,
	type Item,
	type Key
} from './calc.ts';
import { euros, parseEuros } from 'comun/expenses.ts';

const item = (cents: number, label: string, id = cents): Item => ({ id, cents, label });

/** Several keys in a row; fails if one cannot be. */
function keys(calc: Calc, ...list: Key[]): Calc {
	for (const k of list) {
		const r = press(calc, k);
		if (!r.ok) throw new Error(`${k}: ${r.error}`);
		calc = r.calc;
	}
	return calc;
}
const empty: Calc = { stack: [], entry: '' };

test('escribir un importe', () => {
	expect(entryCents('12')).toBe(1200);
	expect(entryCents('12,5')).toBe(1250);
	expect(entryCents('0,05')).toBe(5);
	expect(entryCents('-3,')).toBe(-300);
	expect(entryCents('')).toBeNull();
	expect(entryCents('-')).toBeNull();
	expect(entryText('-1234,5')).toBe('−1234,5');
	expect(entryText('12345')).toBe('12.345');
	expect(entryText(',5')).toBe('0,5');

	const c = keys(empty, '1', '2', ',', '5', 'enter');
	expect(c.stack.map((i) => [i.cents, i.label, i.typed])).toEqual([[1250, 'A mano', true]]);
	expect(c.entry).toBe('');
	// Down to the cents, and 9 digits at most.
	expect(press({ stack: [], entry: '1,25' }, '0').ok).toBe(false);
	expect(press({ stack: [], entry: '123456789' }, '0').ok).toBe(false);
	// A comma alone starts with «0,».
	expect(keys(empty, ',', '5').entry).toBe('0,5');
});

test('sumar y restar lo tocado en la página', () => {
	const c: Calc = { stack: [item(4730, 'Mercadona'), item(1520, 'Gasolinera')], entry: '' };
	const sum = keys(c, '+');
	expect(sum.stack).toHaveLength(1);
	expect(sum.stack[0]).toMatchObject({ cents: 6250, label: 'Mercadona + Gasolinera' });
	expect(keys(c, '-').stack[0]).toMatchObject({ cents: 3210, label: 'Mercadona − Gasolinera' });
	// What was typed goes in before operating.
	const plus = keys({ stack: [item(4730, 'Mercadona')], entry: '' }, '5', '+');
	expect(plus.stack[0]).toMatchObject({ cents: 5230, label: `Mercadona + ${euros(500)}` });
});

test('×, ÷ y %: X es un número', () => {
	const y = item(4730, 'Mercadona');
	expect(keys({ stack: [y], entry: '' }, '3', '×').stack[0]).toMatchObject({
		cents: 14190,
		label: 'Mercadona × 3'
	});
	// Shared among 6: to the cent, and what is left over.
	expect(keys({ stack: [y], entry: '' }, '6', '÷').stack[0]).toMatchObject({
		cents: 788,
		label: `Mercadona ÷ 6 (sobra ${euros(2)})`
	});
	expect(keys({ stack: [item(1000, 'X')], entry: '' }, '3', '÷').stack[0]).toMatchObject({
		cents: 333,
		label: `X ÷ 3 (sobra ${euros(1)})`
	});
	expect(keys({ stack: [item(1300, 'X')], entry: '' }, '6', '÷').stack[0]!.label).toBe(
		`X ÷ 6 (falta ${euros(2)})`
	);
	expect(keys({ stack: [item(1200, 'X')], entry: '' }, '6', '÷').stack[0]!.label).toBe('X ÷ 6');
	expect(press({ stack: [y, item(0, 'cero')], entry: '' }, '÷')).toEqual({
		ok: false,
		error: 'No se puede dividir entre cero.'
	});
	expect(keys({ stack: [item(10000, 'Base')], entry: '' }, '2', '1', '%').stack[0]).toMatchObject({
		cents: 2100,
		label: '21 % de Base'
	});
	expect(keys({ stack: [item(999, 'B')], entry: '' }, '2', ',', '5', '%').stack[0]!.cents).toBe(25);
	// A half rounds away from zero, negative too.
	expect(keys({ stack: [item(-5, 'N')], entry: '' }, '2', '÷').stack[0]!.cents).toBe(-3);
});

test('las operaciones anidadas, entre paréntesis', () => {
	const c = keys(
		{ stack: [item(4730, 'Mercadona'), item(1520, 'Gasolinera')], entry: '' },
		'+',
		'2',
		'÷'
	);
	expect(c.stack[0]).toMatchObject({ cents: 3125, label: '(Mercadona + Gasolinera) ÷ 2' });
});

test('Σ suma toda la pila', () => {
	const c = keys(
		{ stack: [item(100, 'a', 1), item(200, 'b', 2), item(300, 'c', 3)], entry: '4' },
		'sum'
	);
	expect(c.stack).toEqual([expect.objectContaining({ cents: 1000, label: 'Suma de 4' })]);
	expect(press({ stack: [item(1, 'a')], entry: '' }, 'sum').ok).toBe(false);
});

test('meter sin escribir repite el último; ± cambia el signo', () => {
	const c = keys({ stack: [item(500, 'Cuota')], entry: '' }, 'enter');
	expect(c.stack.map((i) => i.cents)).toEqual([500, 500]);
	expect(new Set(c.stack.map((i) => i.id)).size).toBe(2);
	expect(press(empty, 'enter').ok).toBe(false);

	expect(keys(empty, '5', 'sign').entry).toBe('-5');
	expect(keys(empty, '5', 'sign', 'sign').entry).toBe('5');
	const neg = keys({ stack: [item(500, 'Cuota')], entry: '' }, 'sign');
	expect(neg.stack[0]).toMatchObject({ cents: -500, label: '−(Cuota)' });
	expect(keys(neg, 'sign').stack[0]).toMatchObject({ cents: 500, label: 'Cuota' });
});

test('faltan importes', () => {
	expect(press({ stack: [item(1, 'a')], entry: '' }, '+')).toEqual({
		ok: false,
		error: 'Hacen falta dos importes.'
	});
});

test('subir y bajar una línea', () => {
	const s = [item(1, 'a'), item(2, 'b'), item(3, 'c')];
	expect(move(s, 2, -1).map((i) => i.label)).toEqual(['a', 'c', 'b']);
	expect(move(s, 0, 1).map((i) => i.label)).toEqual(['b', 'a', 'c']);
	expect(move(s, 0, -1)).toBe(s);
	expect(move(s, 2, 1)).toBe(s);
});

test('encontrar los importes de un texto', () => {
	const text = `Pagados ${euros(1050)} de ${euros(1234567)}; quedan ${euros(-500)}`;
	expect(amountsIn(text).map((a) => a.cents)).toEqual([1050, 1234567, -500]);
	const second = text.indexOf('12.345');
	expect(amountAt(text, second + 3)?.cents).toBe(1234567);
	// Right after the «€», too.
	expect(amountAt(text, amountsIn(text)[0]!.end)?.cents).toBe(1050);
	expect(amountAt(text, 2)).toBeNull();
	// As the pages write them: without a dot up to 9999, with one from there on.
	expect(amountsIn('1234,56 € y 12.345,67 €').map((a) => a.cents)).toEqual([123456, 1234567]);
	expect(amountsIn('+7,00 €')[0]!.cents).toBe(700);
	// Another currency, or any other number, is not one.
	expect(amountsIn('25,00 US$ · 6 × 330 ml · 12,5 €')).toEqual([]);
});

test('la etiqueta, del texto de alrededor', () => {
	expect(cleanLabel(`Después de devolver lo que se debe a los socios: ${euros(100)}`)).toBe(
		'Después de devolver lo que se debe a los socios'
	);
	expect(cleanLabel(` ${euros(100)} `)).toBe('');
	expect(cleanLabel('Juan · 2 cuotas')).toBe('Juan · 2 cuotas');
	expect(cleanLabel('a'.repeat(80), 10)).toBe(`${'a'.repeat(9)}…`);
});

test('para pegar en un campo', () => {
	expect(toInput(123456)).toBe('1234,56');
	expect(toInput(123456, true)).toBe('1234.56');
	expect(toInput(-320)).toBe('-3,20');
	expect(parseEuros(toInput(-320))).toBe(-320);
});

test('un resultado se queda con las marcas de lo que suma', () => {
	const a = { ...item(100, 'a', 1), marks: [7] };
	const b = { ...item(200, 'b', 2), marks: [8, 7] };
	expect(keys({ stack: [a, b], entry: '' }, '+').stack[0]!.marks).toEqual([7, 8]);
	expect(keys({ stack: [a, b], entry: '3' }, 'sum').stack[0]!.marks).toEqual([7, 8]);
	// With what was typed, only the page's.
	expect(keys({ stack: [a], entry: '2' }, '÷').stack[0]!.marks).toEqual([7]);
	expect(keys({ stack: [item(1, 'x')], entry: '2' }, '+').stack[0]!.marks).toBeUndefined();
	// Repeated, both lines have it.
	expect(keys({ stack: [a], entry: '' }, 'enter').stack.map((i) => i.marks)).toEqual([[7], [7]]);
});
