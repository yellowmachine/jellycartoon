import { fold } from 'comun/music.ts';
import type { Tool } from '#lib/server/openrouter.ts';
import type { VoiceNewsItem } from '#lib/server/greader.ts';

/**
 * The house's news for the voice (#702): what its news reader (Miniflux, FreshRSS…) has of the last
 * two days, the speaker's own or, without one, the family admin's. Before searching the web: free,
 * quick, and from the sources the family chose. Only titles and the start of each text go to the
 * AI, which answers from them in its own words.
 */

export const NEWS_TOOL = 'news';

export const newsTool: Tool = {
	type: 'function',
	function: {
		name: NEWS_TOOL,
		description:
			'Las noticias de las fuentes de la casa (su lector de noticias), de los dos últimos días: lo primero para la actualidad («¿qué hay de nuevo?», «¿qué ha pasado con…?»), antes que «web_search». Sin «query», los titulares más nuevos; con «query», las que hablan de eso.',
		parameters: {
			type: 'object',
			properties: {
				query: {
					type: 'string',
					description:
						'De qué, en pocas palabras clave como saldrían en un titular («DANA Valencia», «Real Madrid»); vacío para los titulares más nuevos.'
				}
			},
			required: ['query'],
			additionalProperties: false
		}
	}
};

/** Titles told when nothing in particular is asked: the newest, of different folders. */
export const HEADLINES = 3;
/** At most this many go to the AI about something asked. */
export const MATCHES = 12;

/** Words that say nothing of the subject. */
const EMPTY = new Set(
	'que qué con del las los una uno unos unas para por sobre como cómo hay ayer hoy noticias noticia pasado pasa ha han the and for with'
		.split(' ')
		.map(fold)
);

/** A query's words that matter: three letters or more, not the empty ones. */
export const queryWords = (query: string) =>
	[...new Set(fold(query).split(/[^\p{L}\p{N}]+/u))].filter((w) => w.length >= 3 && !EMPTY.has(w));

/** The newest of each folder in turn, so that one writing a lot does not hide the others. */
function headlines(items: VoiceNewsItem[], count: number) {
	const byGroup = new Map<string | null, VoiceNewsItem[]>();
	for (const i of items) byGroup.set(i.group, [...(byGroup.get(i.group) ?? []), i]);
	const lists = [...byGroup.values()];
	const picked: VoiceNewsItem[] = [];
	for (let round = 0; picked.length < count && lists.some((l) => l[round]); round++)
		for (const l of lists) if (l[round] && picked.length < count) picked.push(l[round]);
	return picked;
}

/**
 * The ones for this question, newest first (`items` come so): those with most of its words in their
 * title or text; without words, the headlines.
 */
export function pickNews(items: VoiceNewsItem[], query: string) {
	const words = queryWords(query);
	if (!words.length) return headlines(items, HEADLINES);
	const scored = items
		.map((i) => {
			const text = fold(`${i.title} ${i.text}`);
			return { i, hits: words.filter((w) => text.includes(w)).length };
		})
		.filter((s) => s.hits > 0);
	const best = Math.max(0, ...scored.map((s) => s.hits));
	// All its words if some have them; with many words, at least half.
	const enough = best === words.length ? best : Math.max(1, Math.ceil(words.length / 2));
	return scored
		.filter((s) => s.hits >= enough)
		.slice(0, MATCHES)
		.map((s) => s.i);
}

/** «hace 3 horas», «ayer»: for the AI to say how fresh it is. */
function ago(at: string | null, now: number) {
	if (!at) return 'sin fecha';
	const hours = Math.round((now - Date.parse(at)) / 3_600_000);
	return hours < 1 ? 'hace menos de una hora' : hours < 24 ? `hace ${hours} h` : 'ayer o antes';
}

/** What the tool answers, for the AI to tell in a sentence or two. */
export function newsAnswer(found: VoiceNewsItem[], query: string, now = Date.now()) {
	if (!found.length)
		return query.trim()
			? `No hay nada de «${query.trim()}» en las noticias de la casa de los dos últimos días.`
			: 'No hay noticias de los dos últimos días en el lector de la casa.';
	const lines = found.map(
		(i) =>
			`- ${i.title} (${i.source ?? 'sin fuente'}, ${ago(i.at, now)})${i.text ? `: ${i.text}` : ''}`
	);
	return [
		query.trim()
			? `Noticias de la casa sobre «${query.trim()}»; contesta solo con lo que dicen, nombrando la fuente:`
			: 'Titulares más nuevos de la casa; cuéntalos en una frase cada uno y pregunta si quiere más de alguno:',
		...lines
	].join('\n');
}
