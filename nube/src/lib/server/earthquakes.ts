import { XMLParser } from 'fast-xml-parser';
import { metresBetween } from 'comun/road-guide.ts';
import type { LngLat } from 'comun/road.ts';
import { likelyFelt, SHOWN_MS, type Earthquake } from '#lib/earthquakes.ts';

/**
 * Earthquakes near where a family lives (#795), from the IGN's public GeoRSS (no key): Spain and
 * around, the last ten days, those under about 2.7 left out. Asked once for every family and kept a
 * while; no one's home is ever sent. Its hours are UTC, though it does not say so: compared with
 * the EMSC's for the same ones (2026-12-23).
 */
const FEED_URL = 'https://www.ign.es/ign/RssTools/sismologia.xml';
/** As long as the IGN's own cache (s-maxage=120). */
const KEEP_MS = 2 * 60_000;
const TIMEOUT_MS = 10_000;
const USER_AGENT = 'Seilide/1.0 (+https://seilide.app)';

type Placed = Omit<Earthquake, 'km'> & { where: LngLat };

// Everything as text: the ids and coordinates are read here.
const parser = new XMLParser({ parseTagValue: false, isArray: (name) => name === 'item' });

const DIRECTIONS: Record<string, string> = {
	N: 'norte',
	S: 'sur',
	E: 'este',
	W: 'oeste',
	NE: 'nordeste',
	NW: 'noroeste',
	SE: 'sudeste',
	SW: 'sudoeste'
};
const SMALL = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y']);

/** The IGN's «S CACÍN.GR» → «al sur de Cacín»; «GOLFO DE CÁDIZ» → «Golfo de Cádiz». */
export function zoneText(raw: string) {
	const words = raw
		.trim()
		// Its province or country after the dot.
		.replace(/\.[A-Z]{1,3}$/, '')
		.split(/\s+/);
	const direction = words.length > 1 ? DIRECTIONS[words[0]!] : undefined;
	const name = (direction ? words.slice(1) : words)
		.map((w, i) => {
			const low = w.toLocaleLowerCase('es');
			if (i > 0 && SMALL.has(low)) return low;
			return low.replace(/(^|[-(/'])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('es'));
		})
		.join(' ');
	return direction ? `al ${direction} de ${name}` : name;
}

/** The feed's; one that cannot be read, left out. */
export function parseFeed(xml: string): Placed[] {
	const items = (parser.parse(xml)?.rss?.channel?.item ?? []) as Record<string, unknown>[];
	return items.flatMap((item) => {
		const link = String(item.link ?? '');
		const id = /[?&]evid=(\w+)/.exec(link)?.[1];
		const said =
			/magnitud (-?[\d.]+) en (.+?) en la fecha (\d+)\/(\d+)\/(\d+) (\d+):(\d+):(\d+)/.exec(
				String(item.description ?? '')
			);
		const where: LngLat = [Number(item['geo:long'] ?? NaN), Number(item['geo:lat'] ?? NaN)];
		if (!id || !said || !where.every(Number.isFinite)) return [];
		const [day, month, year, hour, minute, second] = said.slice(3).map(Number) as number[];
		const at = Date.UTC(year!, month! - 1, day!, hour!, minute!, second!);
		const magnitude = Number(said[1]);
		if (!Number.isFinite(at) || !Number.isFinite(magnitude)) return [];
		return [
			{
				id,
				magnitude,
				zone: zoneText(said[2]!),
				at,
				url: `https://www.ign.es/web/ign/portal/sis-catalogo-terremotos/-/catalogo-terremotos/detailTerremoto?evid=${id}`,
				where
			}
		];
	});
}

let feed: { at: number; all: Promise<Placed[]> } | null = null;

function recent(): Promise<Placed[]> {
	const now = Date.now();
	if (feed && now - feed.at < KEEP_MS) return feed.all;
	const before = feed;
	const all = fetch(FEED_URL, {
		headers: { 'user-agent': USER_AGENT },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	})
		.then(async (res) => {
			if (!res.ok) throw new Error(`${res.status} ${FEED_URL}`);
			return parseFeed(await res.text());
		})
		.catch((error) => {
			console.warn('[terremotos] Sin el canal del IGN', String(error));
			// The last ones known, rather than none.
			return before ? before.all : [];
		});
	feed = { at: now, all };
	return all;
}

/** Those of the last hours likely felt at `home`, the latest first. */
export async function earthquakesNear(home: LngLat, now = Date.now()): Promise<Earthquake[]> {
	return (await recent())
		.filter((q) => now - q.at < SHOWN_MS)
		.map(({ where, ...q }) => ({ ...q, km: Math.round(metresBetween(home, where) / 100) / 10 }))
		.filter((q) => likelyFelt(q.magnitude, q.km))
		.sort((a, b) => b.at - a.at);
}
