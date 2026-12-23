import { describe, expect, test } from 'bun:test';
import {
	agoText,
	coordsText,
	isMoving,
	latestPlace,
	parseInsurance,
	walkTo,
	withAssistance,
	type CarPlace,
	type CarView
} from './cars.ts';

const place = (when: string, trip: boolean): CarPlace => ({
	at: [-3.7, 40.4],
	when: new Date(when),
	by: 'Ana',
	note: trip ? null : 'Planta -2',
	trip
});

describe('latestPlace', () => {
	test('the later one wins, either way', () => {
		const marked = place('2026-10-30T10:00:00', false);
		const trip = place('2026-10-30T09:50:00', true);
		expect(latestPlace(marked, trip)).toBe(marked);
		const later = place('2026-10-30T11:00:00', true);
		expect(latestPlace(marked, later)).toBe(later);
	});

	test('one or none', () => {
		const trip = place('2026-10-30T09:50:00', true);
		expect(latestPlace(null, trip)).toBe(trip);
		expect(latestPlace(null, null)).toBeNull();
	});
});

describe('agoText', () => {
	const now = new Date('2026-10-30T18:00:00');
	test('minutes, hours, today, yesterday, a day', () => {
		expect(agoText(new Date('2026-10-30T17:59:40'), now)).toBe('ahora mismo');
		expect(agoText(new Date('2026-10-30T17:35:00'), now)).toBe('hace 25 min');
		expect(agoText(new Date('2026-10-30T15:00:00'), now)).toBe('hace 3 h');
		expect(agoText(new Date('2026-10-30T09:15:00'), now)).toMatch(/^hoy a las 9:15/);
		expect(agoText(new Date('2026-10-29T18:40:00'), now)).toMatch(/^ayer a las 18:40/);
		expect(agoText(new Date('2026-10-24T09:15:00'), now)).toMatch(/^el .+ a las 9:15/);
	});
});

test('isMoving: only a trip, only recent', () => {
	const now = new Date('2026-10-30T18:00:00');
	expect(isMoving(place('2026-10-30T17:59:30', true), now)).toBe(true);
	expect(isMoving(place('2026-10-30T17:50:00', true), now)).toBe(false);
	expect(isMoving(place('2026-10-30T17:59:30', false), now)).toBe(false);
});

test('walkTo: latitude first, on foot', () => {
	expect(walkTo([-3.7, 40.4])).toBe(
		'https://www.google.com/maps/dir/?api=1&destination=40.4,-3.7&travelmode=walking'
	);
});

describe('the insurance (#794)', () => {
	const form = (fields: Record<string, string>) => {
		const f = new FormData();
		for (const [k, v] of Object.entries(fields)) f.set(k, v);
		return f;
	};
	const empty = {
		plate: null,
		insurer: null,
		assistancePhone: null,
		policyNumber: null,
		insuredUntil: null,
		itvUntil: null
	};

	test('all optional, and trimmed', () => {
		expect(parseInsurance(form({ assistancePhone: ' ', plate: '' }))).toEqual(empty);
		expect(
			parseInsurance(
				form({ plate: ' 1234  bcd ', assistancePhone: '900 123 456', insuredUntil: '2027-03-14' })
			)
		).toEqual({
			...empty,
			plate: '1234 BCD',
			assistancePhone: '900 123 456',
			insuredUntil: '2027-03-14'
		});
	});

	test('not a number, or not a day: said', () => {
		expect(parseInsurance(form({ assistancePhone: 'la grúa' }))).toHaveProperty('problem');
		expect(parseInsurance(form({ insuredUntil: 'marzo' }))).toHaveProperty('problem');
		expect(parseInsurance(form({ itvUntil: '2027-02-30' }))).toHaveProperty('problem');
	});

	test('only those with someone to call, theirs first', () => {
		const car = (id: number, assistancePhone: string | null): CarView => ({
			id,
			name: `Coche ${id}`,
			place: null,
			insurance: { ...empty, assistancePhone }
		});
		const cars = [car(1, '900111111'), car(2, null), car(3, '900333333')];
		expect(withAssistance(cars, 3).map((c) => c.id)).toEqual([3, 1]);
	});

	test('the coordinates, latitude first', () => {
		expect(coordsText([-3.7038, 40.4168])).toBe('40.41680, -3.70380');
	});
});
