import { expect, test } from 'bun:test';
import { ageText, parseHealth, toCopy } from './health.ts';

const today = '2026-12-23';
const parse = (fields: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(fields)) f.set(k, v);
	return parseHealth(f, today);
};

test('all optional, but not all empty; the weight with its day', () => {
	expect(parse({ allergies: '  ', weightDay: today })).toHaveProperty('problem');
	expect(parse({ allergies: ' Penicilina\nNueces ', weight: '18,46', blood: 'A+' })).toEqual({
		allergies: 'Penicilina\nNueces',
		conditions: null,
		born: null,
		weight: 18.5,
		weightDay: today,
		contactName: null,
		contactPhone: null,
		cardNumber: null,
		blood: 'A+'
	});
	expect(parse({ blood: '0−', weightDay: today })).toMatchObject({ weightDay: null });
});

test('what is not right, said', () => {
	const all: Record<string, string>[] = [
		{ born: '2027-01-01' },
		{ born: 'ayer' },
		{ weight: 'mucho' },
		{ weight: '0' },
		{ weight: '20', weightDay: '2026-12-24' },
		{ contactPhone: 'mi madre' },
		{ blood: 'Z' }
	];
	for (const wrong of all) expect(parse(wrong)).toHaveProperty('problem');
});

test('the age, in months while small', () => {
	expect(ageText('2026-12-01', today)).toBe('menos de un mes');
	expect(ageText('2026-05-24', today)).toBe('6 meses');
	expect(ageText('2018-12-23', today)).toBe('8 años');
	expect(ageText('2018-12-24', today)).toBe('7 años');
});

test('to the phone’s card: only what there is', () => {
	const card = parse({ allergies: 'Nueces', cardNumber: '123' });
	if ('problem' in card) throw new Error(card.problem);
	expect(toCopy(card, [])).toEqual([{ label: 'Alergias', text: 'Nueces' }]);
	expect(toCopy(card, ['Sintrom · 20:00', 'Hierro · 9:00'])[1]).toEqual({
		label: 'Medicación',
		text: 'Sintrom · 20:00\nHierro · 9:00'
	});
});
