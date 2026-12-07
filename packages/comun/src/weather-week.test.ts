import { afterEach, expect, test } from 'bun:test';
import { frozenOf, weatherWeek } from './weather.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

test('the week (/tiempo): each day with its own hours, rounded, sunrise and sunset as HH:MM', async () => {
	let asked: URL | null = null;
	globalThis.fetch = (async (url: URL) => {
		asked = url;
		return Response.json({
			current: { temperature_2m: 12.6, apparent_temperature: 10.2, weather_code: 2 },
			daily: {
				time: ['2026-12-01', '2026-12-02'],
				weather_code: [2, 61],
				temperature_2m_max: [15.4, 13.5],
				temperature_2m_min: [6.6, 8.1],
				precipitation_probability_max: [10, null],
				precipitation_sum: [0, 4.26],
				wind_speed_10m_max: [12.3, 41.7],
				snowfall_sum: [0, 2.34],
				sunrise: ['2026-12-01T08:02', '2026-12-02T08:03'],
				sunset: ['2026-12-01T17:49', '2026-12-02T17:49']
			},
			hourly: {
				time: ['2026-12-01T13:00', '2026-12-01T14:00', '2026-12-02T09:00'],
				temperature_2m: [14.5, 15.2, 9],
				precipitation_probability: [0, 5, null],
				weather_code: [2, 3, 61],
				wind_speed_10m: [8.4, 10.6, 30],
				snowfall: [0, 0, 0.7],
				rain: [0, 0, 0.4],
				showers: [0, 0, 0]
			}
		});
	}) as typeof fetch;
	const week = await weatherWeek(38, -1.1);
	expect(week).toMatchObject({ temperature: 13, feels: 10, code: 2, sky: 'nubes y claros' });
	expect(week.days).toHaveLength(2);
	expect(week.days[0]).toMatchObject({ min: 7, max: 15, rain: 10, mm: 0, wind: 12 });
	expect(week.days[0]!.hours.map((h) => h.at)).toEqual(['2026-12-01T13:00', '2026-12-01T14:00']);
	expect(week.days[1]).toMatchObject({
		rain: 0,
		mm: 4.3,
		wind: 42,
		snow: 2.3,
		frozen: 'aguanieve',
		sunrise: '08:03',
		sunset: '17:49'
	});
	expect(week.days[1]!.hours).toEqual([
		{
			at: '2026-12-02T09:00',
			temperature: 9,
			code: 61,
			sky: expect.any(String),
			rain: 0,
			wind: 30,
			snow: 0.7,
			// Snow with rain in the same hour: sleet.
			frozen: 'aguanieve'
		}
	]);
	expect(asked!.searchParams.get('forecast_days')).toBe('7');
	expect(asked!.searchParams.get('timezone')).toBe('Europe/Madrid');
	// ECMWF, not Open-Meteo's own choice (#732).
	expect(asked!.searchParams.get('models')).toBe('ecmwf_ifs');
});

test('snow alone, or sleet: with rain, or freezing rain', () => {
	expect(frozenOf(1.2, 0, 73)).toBe('nieve');
	expect(frozenOf(0.5, 0.3, 68)).toBe('aguanieve');
	expect(frozenOf(0, 0.8, 66)).toBe('aguanieve');
	expect(frozenOf(0, 2, 61)).toBeNull();
});
