import { expect, test } from 'bun:test';
import {
	daysText,
	doseAt,
	dosesOn,
	groupDoses,
	markValue,
	parseMark,
	parseMedicationInput,
	sameDoseTime,
	takenOn,
	timesText
} from './medication.ts';

const pill = {
	id: 1,
	personId: '3',
	name: 'Sintrom',
	dose: '½ pastilla',
	times: ['20:00'],
	doses: [],
	days: [],
	startDay: '2026-10-01',
	endDay: null
};

test('taken from its first day to its last, on its weekdays', () => {
	expect(takenOn(pill, '2026-09-30')).toBe(false);
	expect(takenOn(pill, '2026-10-30')).toBe(true);
	const antibiotic = { ...pill, startDay: '2026-10-28', endDay: '2026-11-03' };
	expect(takenOn(antibiotic, '2026-11-03')).toBe(true);
	expect(takenOn(antibiotic, '2026-11-04')).toBe(false);
	// Mondays and Thursdays: Friday 30 no, Thursday 29 yes.
	const twice = { ...pill, days: [0, 3] };
	expect(takenOn(twice, '2026-10-30')).toBe(false);
	expect(takenOn(twice, '2026-10-29')).toBe(true);
});

test("the day's doses, by time", () => {
	const morning = { ...pill, id: 2, name: 'Omeprazol', times: ['08:00', '22:00'] };
	const doses = dosesOn([pill, morning], '2026-10-30');
	expect(doses.map((d) => `${d.time} ${d.medication.name}`)).toEqual([
		'08:00 Omeprazol',
		'20:00 Sintrom',
		'22:00 Omeprazol'
	]);
});

test('as the page sends it', () => {
	expect(
		parseMedicationInput({
			personId: '3',
			name: '  Dalsy ',
			dose: '',
			times: ['22:00', '08:00', '08:00', '25:00'],
			days: [0, 1, 2, 3, 4, 5, 6],
			startDay: '2026-10-30',
			endDay: '2026-10-01'
		})
	).toEqual({
		personId: '3',
		name: 'Dalsy',
		dose: null,
		times: ['08:00', '22:00'],
		doses: [],
		days: [],
		startDay: '2026-10-30',
		endDay: null
	});
	expect(parseMedicationInput({ ...pill, personId: '3', times: [] })).toBeNull();
	expect(parseMedicationInput({ ...pill, personId: '3', name: ' ' })).toBeNull();
});

test('each time with its own dose: sorted with it, or as the one for all', () => {
	const m = parseMedicationInput({
		...pill,
		dose: '1 pastilla',
		times: ['21:00', '09:00', '25:00', '21:00'],
		doses: [' 2 pastillas ', '', 'x', '3 pastillas']
	})!;
	expect(m.times).toEqual(['09:00', '21:00']);
	expect(m.doses).toEqual(['', '2 pastillas']);
	expect(doseAt(m, '09:00')).toBe('1 pastilla');
	expect(doseAt(m, '21:00')).toBe('2 pastillas');
	expect(timesText(m)).toBe('09:00, 21:00 (2 pastillas)');
	expect(dosesOn([{ ...m, id: 9 }], '2026-10-30').map((d) => d.dose)).toEqual([
		'1 pastilla',
		'2 pastillas'
	]);
});

test('its days, as said', () => {
	expect(daysText([])).toBe('Todos los días');
	expect(daysText([4, 0, 2])).toBe('L, X, V');
});

test("each person's at a time, on one line", () => {
	const dose = (medicationId: number, personId: string, time: string) => ({
		medicationId,
		personId,
		name: `m${medicationId}`,
		dose: null,
		day: '2026-10-30',
		time,
		takenAt: null,
		takenBy: null
	});
	const groups = groupDoses([
		dose(1, 'ana', '14:00'),
		dose(2, 'lucia', '14:00'),
		dose(3, 'ana', '14:00'),
		dose(4, 'ana', '22:00')
	]);
	expect(groups.map((g) => `${g.time} ${g.personId} ${g.doses.map((d) => d.name)}`)).toEqual([
		'14:00 ana m1,m3',
		'14:00 lucia m2',
		'22:00 ana m4'
	]);
});

test('what a button marks', () => {
	expect(parseMark(markValue([3, 4], true))).toEqual({ ids: [3, 4], taken: true });
	expect(parseMark('3:0')).toEqual({ ids: [3], taken: false });
	expect(parseMark('3,x:1')).toBeNull();
	expect(parseMark(':1')).toBeNull();
});

test("a dose's time and the one said: the same, or twelve hours apart", () => {
	expect(sameDoseTime('09:00', '09:00')).toBe(true);
	expect(sameDoseTime('09:00', '9:00')).toBe(true);
	expect(sameDoseTime('21:00', '09:00')).toBe(true);
	expect(sameDoseTime('21:30', '21:00')).toBe(false);
	expect(sameDoseTime('00:00', '12:00')).toBe(true);
	expect(sameDoseTime('09:00', 'por la mañana')).toBe(false);
});
