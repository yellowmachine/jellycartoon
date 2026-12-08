/**
 * A bought wish's tracking (Deseos): the carrier's page where an order's way is followed, pasted
 * from the shop's e-mail (its link, or only its number) or brought by «📥 A Seilide» from that page.
 * Only a link to open: nothing is asked of the carriers here.
 */

export const MAX_TRACKING = 2000;

/** Carriers known by their address, and how they are called. */
const CARRIERS: [RegExp, string][] = [
	[/(^|\.)correosexpress\.com$/, 'Correos Express'],
	[/(^|\.)correos\.(es|com)$/, 'Correos'],
	[/(^|\.)seur\.(com|es)$/, 'SEUR'],
	[/(^|\.)mrw\.(es|com)$/, 'MRW'],
	[/(^|\.)(gls-spain\.es|gls-group\.(com|eu)|gls-es\.com)$/, 'GLS'],
	[/(^|\.)ups\.com$/, 'UPS'],
	// Its own top-level domain too: mydhl.express.dhl.
	[/(^|\.)dhl(\.(com|es|de))?$/, 'DHL'],
	[/(^|\.)nacex\.(es|com)$/, 'Nacex'],
	[/(^|\.)cttexpress\.com$/, 'CTT Express'],
	[/(^|\.)ctt\.(pt|es)$/, 'CTT'],
	[/(^|\.)inpost\.(es|pl|it|eu|pt)$/, 'InPost'],
	[/(^|\.)dpd\.(com|es|de|fr|pt)$/, 'DPD'],
	[/(^|\.)fedex\.com$/, 'FedEx'],
	[/(^|\.)tnt\.com$/, 'TNT'],
	[/(^|\.)(tip-sa\.com|tipsa-dinapaq\.com)$/, 'TIPSA'],
	[/(^|\.)envialia\.com$/, 'Envialia'],
	[/(^|\.)zeleris\.com$/, 'Zeleris'],
	[/(^|\.)paack\.(co|com|app)$/, 'Paack'],
	[/(^|\.)packlink\.(es|com)$/, 'Packlink'],
	[/(^|\.)cainiao\.com$/, 'Cainiao'],
	[/(^|\.)17track\.net$/, '17TRACK'],
	[/(^|\.)aftership\.com$/, 'AfterShip'],
	[/(^|\.)parcelsapp\.com$/, 'Parcels'],
	// Amazon's own deliveries: its tracking pages only, not its shop.
	[/^track\.amazon\.[a-z.]+$/, 'Amazon']
];

const urlOf = (address: string) => {
	try {
		const url = new URL(address);
		return /^https?:$/.test(url.protocol) ? url : null;
	} catch {
		return null;
	}
};

/** One of the carriers known, by its page: «Correos»; null if it is not one. */
export function carrierOf(address: string) {
	const url = urlOf(address);
	if (!url) return null;
	const host = url.hostname.toLowerCase();
	if (/(^|\.)amazon\.[a-z.]+$/.test(host) && /^\/progress-tracker\//.test(url.pathname))
		return 'Amazon';
	return CARRIERS.find(([re]) => re.test(host))?.[1] ?? null;
}

/** Who carries it, as its button says: a known carrier, else its page's address without `www.`. */
export function trackingLabel(address: string) {
	return carrierOf(address) ?? urlOf(address)?.hostname.replace(/^www\./, '') ?? 'el transportista';
}

/**
 * A number with no link, to its carrier's page where it is known by its shape (UPS's `1Z…`;
 * Correos's, an international one ending in ES or a national `PQ…`); any other, to 17TRACK, which
 * tells the carrier by the number.
 */
function numberPage(number: string) {
	if (/^1Z[0-9A-Z]{16}$/.test(number))
		return `https://www.ups.com/track?loc=es_ES&tracknum=${number}`;
	if (/^[A-Z]{2}\d{9}ES$/.test(number) || /^PQ[0-9A-Z]{19,21}$/.test(number))
		return `https://www.correos.es/es/es/herramientas/localizador/envios/detalle?tracking-number=${number}`;
	return `https://t.17track.net/es#nums=${number}`;
}

/**
 * What was pasted, as a tracking page: the link in it (from the e-mail, with what came around it),
 * or a number alone made its carrier's page. Null if it is neither.
 */
export function trackingFrom(text: string | null | undefined) {
	const said = (text ?? '').trim();
	const link = said.match(/https?:\/\/\S+/)?.[0];
	if (link) return link.length <= MAX_TRACKING && urlOf(link) ? urlOf(link)!.href : null;
	const number = said.replace(/[\s-]/g, '').toUpperCase();
	return /^[0-9A-Z]{8,40}$/.test(number) && /\d/.test(number) ? numberPage(number) : null;
}

/** The names carriers give the number in their pages' addresses, lower-cased. */
const NUMBER_KEYS = new Set([
	'id',
	'tracking',
	'trackingid',
	'tracking-id',
	'tracking_id',
	'trackingnumber',
	'tracking-number',
	'tracking_number',
	'tracknum',
	'tracknumbers',
	'trknbr',
	'awb',
	'nums',
	'parcel',
	'parcelnumber',
	'shipmentnumber',
	'numero'
]);

/**
 * The tracking number in a carrier's page address, to copy when the page is opened: some lose it
 * on the way (DHL on a phone redirects to its search box, dropping `#/results?id=…`, 2026-12-08)
 * and it is pasted there. Looked for by its usual names, in the query and after `#` (DHL's, 17TRACK's
 * `#nums=`); the first of a list. Null if there is none that looks like one.
 */
export function trackingNumberOf(address: string) {
	const url = urlOf(address);
	if (!url) return null;
	const hash = url.hash.slice(1);
	for (const params of [
		url.searchParams,
		new URLSearchParams(hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : hash)
	])
		for (const [key, value] of params) {
			if (!NUMBER_KEYS.has(key.toLowerCase())) continue;
			const number = (value.split(',')[0] ?? '').replace(/\s/g, '').toUpperCase();
			if (/^[0-9A-Z-]{6,40}$/.test(number) && /\d/.test(number)) return number;
		}
	return null;
}

/** Countries said in Spanish: «DE» → «Alemania». */
const REGIONS = new Intl.DisplayNames(['es'], { type: 'region', fallback: 'code' });

/** An ISO country code we can name (two letters, a real one); null for anything else. */
export function countryCode(value: unknown) {
	const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
	if (!/^[A-Z]{2}$/.test(code)) return null;
	try {
		return REGIONS.of(code) !== code ? code : null;
	} catch {
		return null;
	}
}

/** «Alemania». */
export const countryName = (code: string) => REGIONS.of(code) ?? code;

/** Its flag: «🇩🇪». */
export const flagOf = (code: string) =>
	String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

/**
 * Where it was sent from, by its number alone: an international postal one (the UPU's S10,
 * `LX123456789CN`) ends in its country of origin. Found in a pasted number or in a tracking page's
 * address (17TRACK's, Correos's). Couriers (UPS, DHL, SEUR…) say nothing of it in theirs: null.
 */
export function originOfTracking(text: string | null | undefined) {
	let said = text ?? '';
	try {
		said = decodeURIComponent(said);
	} catch {
		// As it is.
	}
	for (const m of said
		.toUpperCase()
		.matchAll(/(?:^|[^A-Z0-9])[A-Z]{2}\d{9}([A-Z]{2})(?![A-Z0-9])/g)) {
		const code = countryCode(m[1]);
		if (code) return code;
	}
	return null;
}
