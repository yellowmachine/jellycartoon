import { expect, test } from 'bun:test';
import { sunriseOf, sunsetOf } from './sun.ts';

/** Sunset for «al anochecer» (#666), within a couple of minutes of NOAA's formula. */

const MURCIA: [number, number] = [-1.13, 37.98];
const minutes = (d: Date | null) => (d ? d.getUTCHours() * 60 + d.getUTCMinutes() : null);

test('Murcia: 17:46 (16:46 UTC) on 30 November, 21:30 (19:30 UTC) on 21 June, as NOAA', () => {
	expect(Math.abs(minutes(sunsetOf(MURCIA, '2026-11-30'))! - (16 * 60 + 46))).toBeLessThanOrEqual(
		3
	);
	expect(Math.abs(minutes(sunsetOf(MURCIA, '2026-06-21'))! - (19 * 60 + 30))).toBeLessThanOrEqual(
		3
	);
});

test('where it does not set that day: null', () => {
	expect(sunsetOf([15.6, 78.2], '2026-06-21')).toBeNull();
	expect(sunsetOf([15.6, 78.2], '2026-12-21')).toBeNull();
});

test('sunrise in Murcia (#708): 8:01 (7:01 UTC) on 30 November, 6:42 (4:42 UTC) on 21 June', () => {
	expect(Math.abs(minutes(sunriseOf(MURCIA, '2026-11-30'))! - (7 * 60 + 1))).toBeLessThanOrEqual(3);
	expect(Math.abs(minutes(sunriseOf(MURCIA, '2026-06-21'))! - (4 * 60 + 42))).toBeLessThanOrEqual(
		3
	);
	expect(sunriseOf([15.6, 78.2], '2026-12-21')).toBeNull();
});
