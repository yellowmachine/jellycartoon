import { describe, expect, mock, test } from 'bun:test';
import { likelyFelt, strongest, type Earthquake } from '#lib/earthquakes.ts';
import { earthquakesNear, parseFeed, zoneText } from './earthquakes.ts';

// As the IGN writes them (2026-12-23).
const item = (evid: string, magnitude: string, zone: string, when: string, at: string) => `<item>
      <title>-Info.terremoto: ${when}</title>
      <link>http://www.ign.es/web/ign/portal/sis-catalogo-terremotos/-/catalogo-terremotos/detailTerremoto?evid=${evid}</link>
      <description>Se ha producido un terremoto de magnitud ${magnitude} en ${zone} en la fecha ${when} en la siguiente localización: ${at}</description>
      <geo:lat>${at.split(',')[0]}</geo:lat>
      <geo:long>${at.split(',')[1]}</geo:long>
    </item>`;
const feed = (...items: string[]) =>
	`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>GeoRSS</title>${items.join('')}</channel></rss>`;
const CACIN = item('es2026a', '4.6', 'S CACÍN.GR', '22/12/2026 16:32:36', '37.0326,-3.9206');

describe('Terremotos cerca (#795)', () => {
	test('the feed, its hours in UTC', () => {
		expect(parseFeed(feed(CACIN))).toEqual([
			{
				id: 'es2026a',
				magnitude: 4.6,
				zone: 'al sur de Cacín',
				at: Date.UTC(2026, 11, 22, 16, 32, 36),
				url: 'https://www.ign.es/web/ign/portal/sis-catalogo-terremotos/-/catalogo-terremotos/detailTerremoto?evid=es2026a',
				where: [-3.9206, 37.0326]
			}
		]);
		expect(parseFeed(feed())).toEqual([]);
		expect(parseFeed(feed('<item><title>Otra cosa</title></item>', CACIN))).toHaveLength(1);
	});

	test('its zones, for people', () => {
		expect(zoneText('GOLFO DE CÁDIZ')).toBe('Golfo de Cádiz');
		expect(zoneText('SW CABO DE SAN VICENTE')).toBe('al sudoeste de Cabo de San Vicente');
		expect(zoneText('AZORES-CABO DE SAN VICENTE')).toBe('Azores-Cabo de San Vicente');
		expect(zoneText('ALBORÁN SUR')).toBe('Alborán Sur');
	});

	test('the stronger, from further', () => {
		expect([likelyFelt(3, 20), likelyFelt(3.9, 60), likelyFelt(4, 60)]).toEqual([
			true,
			false,
			true
		]);
		expect([likelyFelt(2.9, 1), likelyFelt(5, 250), likelyFelt(6, 400)]).toEqual([
			false,
			true,
			false
		]);
	});

	test('several: the strongest is the one named', () => {
		const q = (id: string, magnitude: number, at: number) => ({ id, magnitude, at }) as Earthquake;
		expect(strongest([q('a', 3, 3), q('b', 4, 1), q('c', 4, 2)])?.id).toBe('c');
		expect(strongest([])).toBeNull();
	});

	test('near home and recent; the feed asked once; nothing of home sent', async () => {
		const real = globalThis.fetch;
		const asked: string[] = [];
		globalThis.fetch = mock(async (url: string | URL | Request) => {
			asked.push(String(url));
			return new Response(
				feed(
					CACIN,
					item('es2026b', '3.1', 'W GRANADA.GR', '22/12/2026 17:00:00', '37.18,-3.7'),
					item('es2026c', '4.6', 'S CACÍN.GR', '21/12/2026 16:00:00', '37.0326,-3.9206')
				)
			);
		}) as unknown as typeof fetch;
		try {
			const now = Date.UTC(2026, 11, 22, 18);
			const near = await earthquakesNear([-3.6, 37.18], now);
			expect(near.map((q) => q.id)).toEqual(['es2026b', 'es2026a']);
			expect(near[1]!.km).toBeGreaterThan(30);
			expect(near[1]!.km).toBeLessThan(35);
			// Madrid, too far; and 12 h later, over.
			expect(await earthquakesNear([-3.7, 40.4], now)).toEqual([]);
			expect(await earthquakesNear([-3.6, 37.18], now + 13 * 3600_000)).toEqual([]);
			expect(asked).toEqual(['https://www.ign.es/ign/RssTools/sismologia.xml']);
		} finally {
			globalThis.fetch = real;
		}
	});
});
