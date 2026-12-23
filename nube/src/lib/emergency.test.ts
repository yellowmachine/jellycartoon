import { describe, expect, test } from 'bun:test';
import { parseContact, PUBLIC_NUMBERS } from './emergency.ts';
import { isCallable } from './sim-number.ts';

const form = (fields: Record<string, string>) => {
	const f = new FormData();
	for (const [k, v] of Object.entries(fields)) f.set(k, v);
	return f;
};

describe('Emergencias (#794)', () => {
	test('a contact, trimmed; its note, optional', () => {
		expect(parseContact(form({ name: ' Centro  de salud ', phone: '968 000 000' }))).toEqual({
			name: 'Centro de salud',
			phone: '968 000 000',
			note: null
		});
	});
	test('without a name or a number: said', () => {
		expect(parseContact(form({ phone: '968000000' }))).toHaveProperty('problem');
		expect(parseContact(form({ name: 'Abuela', phone: 'casa' }))).toHaveProperty('problem');
	});
	test('the public ones can be called, each once', () => {
		expect(PUBLIC_NUMBERS.every((n) => isCallable(n.number))).toBe(true);
		expect(new Set(PUBLIC_NUMBERS.map((n) => n.number)).size).toBe(PUBLIC_NUMBERS.length);
	});
});
