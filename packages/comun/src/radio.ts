/**
 * Radio stations from around the world, to listen to and to learn languages with. Chosen by hand
 * and kept as their Radio Browser ids (https://www.radio-browser.info): the stream itself is asked
 * for when one is played, so a station that changes its stream keeps working once the community
 * updates it there.
 */

export type RadioLanguage = 'en' | 'fr' | 'it' | 'es';

export interface RadioStation {
	/** `stationuuid` in Radio Browser. */
	uuid: string;
	name: string;
	language: RadioLanguage;
	/** ISO 3166-1 alpha-2. */
	country: string;
	/** Talk (news, culture) is the best for the ear; music, for a while. */
	kind: 'talk' | 'music';
	description: string;
	/**
	 * Its broadcaster's own news feed (RSS or Atom, #387), for its headlines while it plays: found on
	 * its site and checked by hand (2026-11-03). None, none shown.
	 */
	feed?: string;
}

/** A headline of a station's feed (#387): opened on the broadcaster's site. */
export interface Headline {
	title: string;
	link: string;
	/** When it was published, ISO; null if the feed does not say. */
	at: string | null;
}

/** When a headline came out: «hace 5 min», «hace 3 h», or the day. */
export function headlineAgo(at: string | null, now = Date.now()) {
	if (!at) return '';
	const minutes = Math.round((now - Date.parse(at)) / 60_000);
	if (minutes < 1) return 'ahora';
	if (minutes < 60) return `hace ${minutes} min`;
	if (minutes < 24 * 60) return `hace ${Math.round(minutes / 60)} h`;
	return new Date(at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

/** Spoken ones first in each language. */
export const STATIONS: RadioStation[] = [
	{
		uuid: '598c4d0e-6b06-43fb-bff4-717c591213a9',
		name: 'BBC World Service',
		language: 'en',
		country: 'GB',
		kind: 'talk',
		description: 'Noticias y reportajes de todo el mundo',
		feed: 'https://feeds.bbci.co.uk/news/world/rss.xml'
	},
	{
		uuid: '19621204-3051-48ea-ba58-1de4e02d034f',
		name: 'BBC Radio 4',
		language: 'en',
		country: 'GB',
		kind: 'talk',
		description: 'Noticias, documentales, teatro y humor',
		feed: 'https://feeds.bbci.co.uk/news/rss.xml'
	},
	{
		uuid: '7ba4c184-fc2b-11e9-bbf2-52543be04c81',
		name: 'NPR',
		language: 'en',
		country: 'US',
		kind: 'talk',
		description: 'La radio pública de Estados Unidos',
		feed: 'https://feeds.npr.org/1001/rss.xml'
	},
	{
		uuid: 'f34ae431-42cd-4ef1-8a24-f4eca8a70cc1',
		name: 'WNYC',
		language: 'en',
		country: 'US',
		kind: 'talk',
		description: 'Radio pública de Nueva York',
		// Its newsroom, New York Public Radio's: WNYC's site has no feed of its own.
		feed: 'https://gothamist.com/feed'
	},
	{
		uuid: '3606ef8c-cd58-4440-8c47-dbf1e0cacdac',
		name: 'BBC Radio 2',
		language: 'en',
		country: 'GB',
		kind: 'music',
		description: 'Pop, rock y clásicos'
	},
	{
		uuid: 'f760fce4-6d26-4203-9eb6-cf25e8799716',
		name: 'France Inter',
		language: 'fr',
		country: 'FR',
		kind: 'talk',
		description: 'Actualidad, entrevistas y magacines',
		feed: 'https://www.radiofrance.fr/franceinter/rss'
	},
	{
		uuid: '698ca170-093f-45aa-a7bb-4c809d04183d',
		name: 'France Culture',
		language: 'fr',
		country: 'FR',
		kind: 'talk',
		description: 'Cultura, historia, ciencia y debates',
		feed: 'https://www.radiofrance.fr/franceculture/rss'
	},
	{
		uuid: 'ab6a33e5-e8b5-4cf4-bfb7-ec0ae779cb7c',
		name: 'franceinfo',
		language: 'fr',
		country: 'FR',
		kind: 'talk',
		description: 'Noticias las 24 horas',
		feed: 'https://www.francetvinfo.fr/titres.rss'
	},
	{
		uuid: 'cbca0f46-ced9-4154-8157-c87039765207',
		name: 'RFI Monde',
		language: 'fr',
		country: 'FR',
		kind: 'talk',
		description: 'Radio France Internationale: noticias del mundo',
		feed: 'https://www.rfi.fr/fr/rss'
	},
	{
		uuid: '7b6aca3d-dfa3-47dd-9f57-820b04c3f339',
		name: 'FIP',
		language: 'fr',
		country: 'FR',
		kind: 'music',
		description: 'Música ecléctica, casi sin locución'
	},
	{
		uuid: '7bd0a378-7d60-4363-8699-764af50f30c7',
		name: 'Rai Radio 1',
		language: 'it',
		country: 'IT',
		kind: 'talk',
		description: 'Noticias, deporte y actualidad',
		feed: 'https://www.rainews.it/rss/tutti'
	},
	{
		uuid: '9608eb3e-0601-11e8-ae97-52543be04c81',
		name: 'Rai Radio 3',
		language: 'it',
		country: 'IT',
		kind: 'talk',
		description: 'Cultura y música clásica'
	},
	{
		uuid: 'b52b1a1d-17f4-4be0-ba8c-3160d8ea652c',
		name: 'Rai Radio 2',
		language: 'it',
		country: 'IT',
		kind: 'music',
		description: 'Entretenimiento y música'
	},
	{
		uuid: '4a629927-b026-4cea-a093-4cf44ec69af5',
		name: 'RNE Radio Nacional',
		language: 'es',
		country: 'ES',
		kind: 'talk',
		description: 'Actualidad, cultura y magacines'
	},
	{
		uuid: '5d6b5573-d661-477a-82fc-1d0d03799679',
		name: 'RNE Radio 5',
		language: 'es',
		country: 'ES',
		kind: 'talk',
		description: 'Noticias las 24 horas'
	},
	{
		// «SER» in Radio Browser: the national stream (CADENASER), not a local one.
		uuid: '78b543d6-bdee-444a-a846-c626642c41bb',
		name: 'Cadena SER',
		language: 'es',
		country: 'ES',
		kind: 'talk',
		description: 'Actualidad y tertulias',
		feed: 'https://cadenaser.com/arc/outboundfeeds/rss/?outputType=xml'
	},
	{
		// «Cope Madrid FM» in Radio Browser, but its stream is the national one (net1).
		uuid: '00526b4f-47a3-432d-baca-f914c1273f0b',
		name: 'COPE',
		language: 'es',
		country: 'ES',
		kind: 'talk',
		description: 'Actualidad, tertulias y deporte',
		feed: 'https://www.cope.es/api/es/news/rss.xml'
	},
	{
		// «Onda Cero Madrid» in Radio Browser: the national stream (atres-live …/ondacero), with a logo.
		uuid: 'f689bded-29d7-41f4-866d-55e0e18591db',
		name: 'Onda Cero',
		language: 'es',
		country: 'ES',
		kind: 'talk',
		description: 'Actualidad, tertulias y magacines',
		feed: 'https://www.ondacero.es/rss/8145.xml'
	},
	{
		// «esRadio Madrid» in Radio Browser: the national stream (ld-live1), https and with a logo.
		uuid: '08b873e3-b047-4239-9c21-f97827f87df7',
		name: 'esRadio',
		language: 'es',
		country: 'ES',
		kind: 'talk',
		description: 'Actualidad y tertulias',
		feed: 'https://esradio.libertaddigital.com/rss.xml'
	},
	{
		uuid: 'd8b6ba19-f431-471e-9598-94f42af0d3ac',
		name: 'RNE Radio 3',
		language: 'es',
		country: 'ES',
		kind: 'music',
		description: 'Música alternativa y nuevas propuestas'
	},
	{
		uuid: 'da69613a-bae9-4492-aab9-fb96b48249b5',
		name: 'Radio Clásica',
		language: 'es',
		country: 'ES',
		kind: 'music',
		description: 'Música clásica'
	}
];

/**
 * A station's own address in Seilide (#691): `/radio/cope`, `/radio/cadena-ser`, from its name, not
 * its uuid (which Radio Browser may change): a shortcut to it keeps working.
 */
export const stationSlug = (station: Pick<RadioStation, 'name'>) =>
	station.name
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');

export const stationBySlug = (slug: string) => STATIONS.find((s) => stationSlug(s) === slug);

export const LANGUAGES: { code: RadioLanguage; label: string }[] = [
	{ code: 'en', label: 'Inglés' },
	{ code: 'fr', label: 'Francés' },
	{ code: 'it', label: 'Italiano' },
	{ code: 'es', label: 'Español' }
];

export const COUNTRIES: Record<string, string> = {
	GB: 'Reino Unido',
	US: 'Estados Unidos',
	FR: 'Francia',
	IT: 'Italia',
	ES: 'España'
};

/** What Radio Browser says of a station now; missing when it could not be asked. */
export interface RadioStationInfo {
	favicon: string | null;
	/** It worked in Radio Browser's last check. */
	ok: boolean;
	/** Its stream is HLS (`.m3u8`): music apps need to know before they open it. */
	hls: boolean;
}

/** A station to play: where its stream is right now. */
export interface RadioStream {
	uuid: string;
	name: string;
	country: string;
	favicon: string | null;
	url: string;
	hls: boolean;
}
