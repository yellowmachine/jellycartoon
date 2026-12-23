import { expect, test } from 'bun:test';
import { addMonths, carDues, dueNotice, isNear, stageToTell } from './due.ts';

const insurance = { carId: 1, name: 'El Seat', kind: 'insurance', until: '2027-03-14' } as const;

test('months, to the last day if there is no such one', () => {
	expect(addMonths('2027-03-14', -1)).toBe('2027-02-14');
	expect(addMonths('2027-03-31', -1)).toBe('2027-02-28');
	expect(addMonths('2027-01-10', -1)).toBe('2026-12-10');
	expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
	expect(addMonths('2027-12-05', 12)).toBe('2028-12-05');
});

test('told at 45 and 7 days (30 and 7, the ITV), each once', () => {
	const at = (today: string, told?: { until: string; stage: number }) =>
		stageToTell('insurance', insurance.until, told, today);
	expect(at('2027-01-27')).toBeNull();
	expect(at('2027-01-28')).toBe(45);
	const far = { until: insurance.until, stage: 45 };
	expect(at('2027-01-29', far)).toBeNull();
	expect(at('2027-03-07', far)).toBe(7);
	expect(at('2027-03-08', { ...far, stage: 7 })).toBeNull();
	// The server off that day: the next one. A new date starts again. Over, no more.
	expect(at('2027-02-02')).toBe(45);
	expect(at('2027-02-02', { until: '2026-03-14', stage: 7 })).toBe(45);
	expect(at('2027-03-14')).toBe(7);
	expect(at('2027-03-15')).toBeNull();
	expect(stageToTell('itv', '2027-03-14', undefined, '2027-02-11')).toBeNull();
	expect(stageToTell('itv', '2027-03-14', undefined, '2027-02-12')).toBe(30);
});

test('the insurance: until when it can be left, only while there is time', () => {
	expect(dueNotice(insurance, '2027-01-28')).toEqual({
		title: '🚗 Vence el seguro de El Seat en 45 días',
		body: 'El 14 de marzo de 2027. Si no lo quieres renovar, avisa por escrito a la compañía como tarde el 14 de febrero de 2027.'
	});
	expect(dueNotice(insurance, '2027-02-15').body).toContain('renovado y pagado');
	expect(dueNotice(insurance, '2027-03-13').title).toEndWith('mañana');
	expect(dueNotice({ ...insurance, kind: 'itv' }, '2027-03-14')).toEqual({
		title: '🚗 Vence la ITV de El Seat hoy',
		body: 'El 14 de marzo de 2027. Pide cita si no la tienes.'
	});
});

test('only the dates written, the nearest first; shown when near or over', () => {
	const cars = [
		{ id: 1, name: 'A', insurance: { insuredUntil: '2027-05-01', itvUntil: '2027-03-01' } },
		{ id: 2, name: 'B', insurance: { insuredUntil: null, itvUntil: null } }
	];
	expect(carDues(cars).map((d) => d.kind)).toEqual(['itv', 'insurance']);
	expect(isNear(insurance, '2027-01-27')).toBe(false);
	expect(isNear(insurance, '2027-01-28')).toBe(true);
	expect(isNear(insurance, '2028-01-01')).toBe(true);
});
