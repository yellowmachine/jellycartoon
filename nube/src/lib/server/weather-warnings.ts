import { XMLParser } from 'fast-xml-parser';

/**
 * AEMET's orange and red warnings (#780) where a family lives, for the banner on every page.
 * From AEMET's public Atom (no key): it lists every warning in force, each entry linking to its
 * CAP, which carries the zone's polygon. The entry's title already says the level («Aviso. Nivel
 * naranja. Costeros. …»), so only the orange and red CAPs are opened; each CAP's file is one
 * warning and never changes, so it is kept. The feed once for every family, kept a while.
 */

const FEED_URL =
	'https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/rss/CAP_AFAE_wah_ATOM.xml';
/** AEMET updates its warnings every few minutes; a warning lasts hours. */
const KEEP_MS = 15 * 60_000;
/** A failed feed, asked again after this. */
const FAILED_MS = 2 * 60_000;
const TIMEOUT_MS = 10_000;
const USER_AGENT = 'Seilide/1.0 (+https://seilide.app)';
/** The ones shown: yellow stays out of the banner (#780). */
const SHOWN = ['naranja', 'rojo'] as const;

export type WarningLevel = (typeof SHOWN)[number];

export interface WeatherWarning {
	/** Its zone, level and phenomenon: the same warning when AEMET updates it, another if it rises. */
	key: string;
	level: WarningLevel;
	/** «Lluvias», «Costeros», «Temperaturas máximas»… */
	phenomenon: string;
	/** «Campo de Cartagena y Mazarrón». */
	zone: string;
	/** From and until (ms). */
	onset: number;
	expires: number;
	headline: string;
	description: string;
	instruction: string;
}

interface Zoned extends WeatherWarning {
	/** [lat, lon] pairs, as CAP gives them. */
	polygons: [number, number][][];
}

const parser = new XMLParser({
	ignoreAttributes: false,
	attributeNamePrefix: '@_',
	isArray: (name) => ['entry', 'info', 'area', 'parameter', 'polygon', 'link'].includes(name)
});

function text(node: unknown): string {
	if (node === undefined || node === null) return '';
	if (typeof node === 'object') return text((node as Record<string, unknown>)['#text']);
	return String(node).trim();
}

/** The feed's orange and red entries: their CAP's address. */
export function shownEntries(xml: string): string[] {
	const entries = (parser.parse(xml)?.feed?.entry ?? []) as Record<string, unknown>[];
	const urls: string[] = [];
	for (const e of entries) {
		const level = /Nivel (\p{L}+)/u.exec(text(e.title))?.[1]?.toLowerCase();
		if (!SHOWN.includes(level as WarningLevel)) continue;
		const links = (e.link ?? []) as Record<string, unknown>[];
		const href = links.map((l) => text(l['@_href'])).find((h) => h.startsWith('https://'));
		if (href) urls.push(href);
	}
	return urls;
}

function parameter(info: Record<string, unknown>, name: string) {
	const p = ((info.parameter ?? []) as Record<string, unknown>[]).find(
		(p) => text(p.valueName) === name
	);
	return p ? text(p.value) : '';
}

/** A CAP's Spanish warning, if orange or red and with somewhere to be. */
export function parseCap(xml: string): Zoned | null {
	const infos = (parser.parse(xml)?.alert?.info ?? []) as Record<string, unknown>[];
	const info = infos.find((i) => text(i.language).startsWith('es')) ?? infos[0];
	if (!info) return null;
	const level = parameter(info, 'AEMET-Meteoalerta nivel').toLowerCase();
	if (!SHOWN.includes(level as WarningLevel)) return null;
	const areas = (info.area ?? []) as Record<string, unknown>[];
	const polygons = areas.flatMap((a) =>
		((a.polygon ?? []) as unknown[]).map((p) =>
			text(p)
				.split(/\s+/)
				.map((pair) => pair.split(',').map(Number) as [number, number])
				.filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon))
		)
	);
	const onset = Date.parse(text(info.onset) || text(info.effective));
	const expires = Date.parse(text(info.expires));
	if (!polygons.some((p) => p.length >= 3) || !Number.isFinite(expires)) return null;
	const code = text((info.eventCode as Record<string, unknown> | undefined)?.value);
	// «NE;Nevadas»: its name after the code.
	const phenomenon = code.split(';')[1] ?? code;
	const zoneCode = areas
		.map((a) => text((a.geocode as Record<string, unknown> | undefined)?.value))
		.join(',');
	const zone = areas.map((a) => text(a.areaDesc)).join(', ');
	return {
		key: `${zoneCode || zone}:${level}:${code.split(';')[0]}`,
		level: level as WarningLevel,
		phenomenon,
		zone,
		onset: Number.isFinite(onset) ? onset : expires,
		expires,
		headline: text(info.headline),
		description: text(info.description),
		instruction: text(info.instruction),
		polygons
	};
}

/** Ray casting: whether [lat, lon] falls inside the ring. */
export function inside(lat: number, lon: number, ring: [number, number][]) {
	let found = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [yi, xi] = ring[i];
		const [yj, xj] = ring[j];
		if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) found = !found;
	}
	return found;
}

async function get(url: string) {
	const res = await fetch(url, {
		headers: { 'user-agent': USER_AGENT },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (!res.ok) throw new Error(`${res.status} ${url}`);
	return res.text();
}

/** Each CAP by its address: one warning, never changed. Dropped once out of the feed. */
const caps = new Map<string, Promise<Zoned | null>>();
let feed: { at: number; ok: boolean; warnings: Promise<Zoned[]> } | null = null;

async function load(): Promise<Zoned[]> {
	const urls = shownEntries(await get(FEED_URL));
	for (const url of caps.keys()) if (!urls.includes(url)) caps.delete(url);
	const read = await Promise.all(
		urls.map((url) => {
			let cap = caps.get(url);
			if (!cap) {
				cap = get(url)
					.then(parseCap)
					.catch((error) => {
						console.warn('[avisos AEMET] Sin el CAP', String(error));
						caps.delete(url);
						return null;
					});
				caps.set(url, cap);
			}
			return cap;
		})
	);
	return read.filter((w): w is Zoned => w !== null);
}

function all(): Promise<Zoned[]> {
	const now = Date.now();
	if (feed && now - feed.at < (feed.ok ? KEEP_MS : FAILED_MS)) return feed.warnings;
	const kept = feed;
	const next = { at: now, ok: true, warnings: Promise.resolve<Zoned[]>([]) };
	next.warnings = load().catch(async (error) => {
		console.warn('[avisos AEMET] Sin el feed', String(error));
		next.ok = false;
		// The last ones known, rather than none while AEMET does not answer.
		return kept ? await kept.warnings : [];
	});
	feed = next;
	return next.warnings;
}

/** The orange and red warnings not over yet where [lat, lon] is, the worst and soonest first. */
export async function warningsAt(lat: number, lon: number): Promise<WeatherWarning[]> {
	const now = Date.now();
	const here = (await all()).filter(
		(w) => w.expires > now && w.polygons.some((ring) => inside(lat, lon, ring))
	);
	// Several of one zone and level (AEMET's periods): the soonest.
	const byKey = new Map<string, Zoned>();
	for (const w of here) {
		const seen = byKey.get(w.key);
		if (!seen || w.onset < seen.onset) byKey.set(w.key, w);
	}
	return [...byKey.values()]
		.sort((a, b) => (a.level === b.level ? a.onset - b.onset : a.level === 'rojo' ? -1 : 1))
		.map(({ polygons: _, ...w }) => w);
}
