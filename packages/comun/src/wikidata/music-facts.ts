import { fold, type MusicTrack } from '../music.ts';
import { getEntities, itemIds, searchItems, wikipediaSummary, type Entity } from './wikidata.ts';

/**
 * Modo DJ's anecdotes (#749): now and then, besides what has sounded and what comes, something of
 * the song, its album or its band, from Wikipedia. Never by the AI's memory, which makes things up:
 * the article's summary is given to it as one more fact, and only when Wikidata says it is that
 * band's (the song or album performed by it, P175), so that «Intro» or «Live» find nothing rather
 * than another's.
 */

/** One talk in this many, about: always would tire. */
export const ANECDOTE_ODDS = 1 / 3;
/** The same article is not told again for this long. */
const TOLD_FOR_MS = 6 * 3600_000;
/** Looked up again after this long (a summary seldom changes); not found too. */
const KEPT_MS = 7 * 24 * 3600_000;
const KEPT_MAX = 500;
/** All of the lookup: the talk is made while a song plays, and is skipped if late. */
const LOOKUP_MS = 8_000;
/** Enough for an anecdote, without sending the AI a whole article. */
const SUMMARY_CHARS = 1_200;

/** What Wikidata's description says of a band or a musician, a song, an album. */
const ARTIST =
	/banda|grupo|cantante|m[uú]sic|band|singer|rapper|rapero|compositor|composer|d[uú]o|tr[ií]o|orquesta|orchestra|\bdj\b|cantautor|songwriter|vocalist|pianist|guitarrist|guitarrista/i;
const SONG = /canci[oó]n|sencillo|single|\bsong\b|tema musical/i;
const ALBUM = /[aá]lbum|\bep\b|recopilatorio|compilation|banda sonora|soundtrack/i;

/** What an article is about, as the DJ would say it, and its summary. */
export interface Anecdote {
	about: string;
	text: string;
}

type Found = { kind: 'song' | 'album' | 'artist'; title: string; lang: 'es' | 'en' };

const kept = new Map<string, { at: number; found: Found[] }>();
const told = new Map<string, number>();

const same = (a: string, b: string) => fold(a).trim() === fold(b).trim();

/** The article of an item, in the DJ's language first. */
function articleOf(entity: Entity, lang: 'es' | 'en') {
	const order = lang === 'en' ? (['en', 'es'] as const) : (['es', 'en'] as const);
	for (const l of order) {
		const title = entity.sitelinks?.[`${l}wiki`]?.title;
		if (title) return { title, lang: l };
	}
	return null;
}

/** The band or musician of that name: its item. */
async function findArtist(name: string, lang: 'es' | 'en') {
	const found = await searchItems(name, lang);
	const hit = found.find((r) => same(r.matched, name) && ARTIST.test(r.description));
	return hit ? ((await getEntities([hit.id], 'sitelinks|claims'))[0] ?? null) : null;
}

/** The song or album of that title performed by `artistId`: its item. */
async function findWork(title: string, kind: RegExp, artistId: string, lang: 'es' | 'en') {
	const ids = (await searchItems(title, lang))
		.filter((r) => same(r.matched, title) && kind.test(r.description))
		.map((r) => r.id);
	if (!ids.length) return null;
	const items = await getEntities(ids, 'sitelinks|claims');
	return items.find((e) => itemIds(e, 'P175').includes(artistId)) ?? null;
}

/** The articles of the song, its album and its band, those found, in that order. */
async function articles(track: MusicTrack, lang: 'es' | 'en'): Promise<Found[]> {
	const artist = await findArtist(track.artist, lang);
	if (!artist) return [];
	const [song, album] = await Promise.all([
		findWork(track.title, SONG, artist.id, lang),
		// Without an album (albumId 0), `album` is its folder's name.
		track.albumId && track.album ? findWork(track.album, ALBUM, artist.id, lang) : null
	]);
	const found: Found[] = [];
	for (const [kind, entity] of [
		['song', song],
		['album', album],
		['artist', artist]
	] as const) {
		const article = entity && articleOf(entity, lang);
		if (article) found.push({ kind, ...article });
	}
	return found;
}

async function keptArticles(track: MusicTrack, lang: 'es' | 'en') {
	const key = [track.artist, track.title, track.album, lang].map(fold).join('|');
	const saved = kept.get(key);
	if (saved && Date.now() - saved.at < KEPT_MS) return saved.found;
	const found = await articles(track, lang);
	if (kept.size >= KEPT_MAX) kept.delete(kept.keys().next().value!);
	kept.set(key, { at: Date.now(), found });
	return found;
}

function aboutOf(found: Found, track: MusicTrack, lang: 'es' | 'en') {
	if (lang === 'en')
		return found.kind === 'song'
			? `the song «${track.title}», by ${track.artist}`
			: found.kind === 'album'
				? `the album «${track.album}», by ${track.artist}`
				: track.artist;
	return found.kind === 'song'
		? `la canción «${track.title}», de ${track.artist}`
		: found.kind === 'album'
			? `el álbum «${track.album}», de ${track.artist}`
			: track.artist;
}

/**
 * Something to tell of `track` (the song, else its album, else its band), from Wikipedia: one not
 * told in the last hours. Null if there is none, if it is late or if anything fails: the DJ then
 * says what it always says.
 */
export async function anecdoteOf(track: MusicTrack, lang: 'es' | 'en'): Promise<Anecdote | null> {
	// Late, nothing is marked as told: it was not.
	let late = false;
	const look = async () => {
		const now = Date.now();
		for (const [title, at] of told) if (now - at > TOLD_FOR_MS) told.delete(title);
		for (const found of await keptArticles(track, lang)) {
			const id = `${found.lang}:${found.title}`;
			if (told.has(id)) continue;
			const summary = await wikipediaSummary(found.lang, found.title);
			const text = summary?.extract?.trim();
			if (!text || late) continue;
			told.set(id, now);
			return { about: aboutOf(found, track, lang), text: text.slice(0, SUMMARY_CHARS) };
		}
		return null;
	};
	try {
		return await Promise.race([
			look(),
			new Promise<null>((resolve) =>
				setTimeout(() => {
					late = true;
					resolve(null);
				}, LOOKUP_MS)
			)
		]);
	} catch {
		return null;
	}
}

/**
 * The DJ's anecdote this time, by chance (ANECDOTE_ODDS): of the song that comes, or else of the
 * last one that sounded. What to add to the facts given to the AI, or nothing.
 */
export async function djAnecdote(
	played: MusicTrack[],
	next: MusicTrack | null,
	lang: 'es' | 'en',
	chance = Math.random()
): Promise<string> {
	const track = next ?? played.at(-1);
	if (!track || chance >= ANECDOTE_ODDS) return '';
	const anecdote = await anecdoteOf(track, lang);
	if (!anecdote) return '';
	return [
		`De Wikipedia, sobre ${anecdote.about}: «${anecdote.text}»`,
		'Esta vez, además, cuenta en una frase algo curioso de ese texto (solo lo que dice, sin añadir nada); puedes alargarte hasta unos 25 segundos. Si nada es curioso, no lo cuentes.'
	].join('\n');
}
