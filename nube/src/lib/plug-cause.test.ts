import { describe, expect, test } from 'bun:test';
import { causeText, guessCause, scheduledNear, whenText, type SwitchCause } from './plug-cause.ts';

describe('qué lo encendió (plug-cause)', () => {
	const s = { days: [1, 2, 3, 4, 5], start: '23:00', end: '06:00' };

	test('a schedule near its time, its «off» the next day when it ends before it starts', () => {
		expect(scheduledNear([s], true, { weekday: 1, time: '23:01' })).toBe(true);
		expect(scheduledNear([s], true, { weekday: 1, time: '23:05' })).toBe(false);
		expect(scheduledNear([s], true, { weekday: 0, time: '23:00' })).toBe(false);
		// Friday night's off is on Saturday.
		expect(scheduledNear([s], false, { weekday: 6, time: '05:59' })).toBe(true);
		expect(scheduledNear([s], false, { weekday: 1, time: '06:00' })).toBe(false);
		// Across midnight: 23:59 on Sunday is two minutes before 00:01 on Monday.
		const midnight = { days: [1], start: '00:01', end: '02:00' };
		expect(scheduledNear([midnight], true, { weekday: 0, time: '23:59' })).toBe(true);
	});

	test('guessed: the end of its while, its schedule, or by hand', () => {
		const at = new Date('2026-11-28T08:00:30Z');
		const prev: SwitchCause = {
			on: true,
			at: '2026-11-28T07:30:00Z',
			by: 'regla',
			ruleId: 3,
			rule: 'Si va a helar, pon el termo',
			until: '2026-11-28T08:00:00Z'
		};
		expect(
			guessCause({ on: false, at, timerUntil: null, previous: prev, scheduled: false })
		).toMatchObject({ by: 'tiempo', after: 'regla', ruleId: 3 });
		expect(
			guessCause({ on: false, at, timerUntil: null, previous: null, scheduled: true })
		).toMatchObject({ by: 'horario' });
		expect(
			guessCause({ on: true, at, timerUntil: null, previous: prev, scheduled: false })
		).toMatchObject({ by: 'mano' });
		expect(
			guessCause({
				on: false,
				at,
				timerUntil: at.getTime() + 10_000,
				previous: null,
				scheduled: false
			})
		).toMatchObject({ by: 'tiempo' });
	});

	test('its line: only if it says how it is now; a rule with why it did it', () => {
		const now = new Date('2026-11-28T10:00:00Z');
		const c: SwitchCause = {
			on: true,
			at: '2026-11-28T05:02:00Z',
			by: 'regla',
			rule: 'Si va a helar, pon el termo',
			why: 'hiela esta noche'
		};
		expect(causeText(c, true, now)).toEqual({
			text: 'Encendido por «Si va a helar, pon el termo» · 6:02',
			why: 'hiela esta noche'
		});
		expect(causeText(c, false, now)).toBeNull();
		expect(causeText(null, true, now)).toBeNull();
		expect(causeText({ on: false, at: '2026-11-27T20:15:00Z', by: 'mano' }, false, now)!.text).toBe(
			'Apagado a mano o desde la app de Shelly · ayer 21:15'
		);
		expect(
			causeText(
				{
					on: true,
					at: '2026-11-28T09:30:00Z',
					by: 'app',
					who: 'Ana',
					until: '2026-11-28T11:00:00Z'
				},
				true,
				now
			)!.text
		).toBe('Encendido desde Seilide (Ana) · 10:30, hasta las 12:00');
		expect(
			causeText({ on: false, at: '2026-11-28T09:00:00Z', by: 'tiempo', after: 'voz' }, false, now)!
				.text
		).toBe('Apagado al acabar su rato puesto por voz · 10:00');
		expect(
			causeText(
				{
					on: true,
					at: '2026-11-28T06:00:00Z',
					by: 'regla',
					rule: 'A las 7, el termo',
					who: 'Dormitorio'
				},
				true,
				now
			)!.text
		).toBe('Encendido por «A las 7, el termo» (lo hizo «Dormitorio») · 7:00');
	});

	test('when: today, yesterday, or its day', () => {
		const now = new Date('2026-11-28T10:00:00Z');
		expect(whenText(new Date('2026-11-25T10:00:00Z'), now)).toMatch(/^25 nov\.? 11:00$/);
	});
});
