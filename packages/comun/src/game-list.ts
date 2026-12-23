import type { ConsoleGame } from 'comun/games.ts';
import { fold } from 'comun/music.ts';

/**
 * A console's list of games, when it is long (an old computer's may have thousands): by its first
 * letter or by what is written, a page at a time.
 */

/** Shown at a time; a console with no more than these needs neither letters nor a search. */
export const PAGE = 60;

/** The boxes asked for at a time: they come as they are found, not all at the end. */
export const COVERS_AT_ONCE = 12;

/** The games that start with a digit or a sign. */
export const OTHERS = '#';

/** What of the list is looked at: a letter, what was written, or neither (all of it). */
export interface GameQuery {
	letter: string | null;
	search: string;
}

/** A title's letter, without accents (Ñ is N); before it, quotes and the like do not count. */
export function letterOf(title: string) {
	const first =
		fold(title)
			.match(/[\p{L}\p{N}]/u)?.[0]
			?.toUpperCase() ?? '';
	return /^[A-Z]$/.test(first) ? first : OTHERS;
}

/** The letters that some game starts with, in order, those of no letter first. */
export function lettersOf(games: ConsoleGame[]) {
	// «#» sorts before the letters.
	return [...new Set(games.map((g) => letterOf(g.title)))].sort();
}

/** The games of a letter, or those with every word written somewhere in their title. */
export function gamesFor(games: ConsoleGame[], { letter, search }: GameQuery) {
	const words = fold(search).split(/\s+/).filter(Boolean);
	if (words.length)
		return games.filter((g) => {
			const title = fold(`${g.title} ${g.detail ?? ''}`);
			return words.every((w) => title.includes(w));
		});
	return letter ? games.filter((g) => letterOf(g.title) === letter) : games;
}

/** From the page's address (`?letra=M`, `?buscar=manic`). */
export function queryOf(params: Pick<URLSearchParams, 'get'>): GameQuery {
	const letter = params.get('letra')?.toUpperCase() ?? '';
	return {
		letter: /^[A-Z#]$/.test(letter) ? letter : null,
		search: params.get('buscar') ?? ''
	};
}

/** The page's address for it: to come back to the same place from a game. */
export function withQuery(url: Pick<URL, 'href'>, { letter, search }: GameQuery) {
	const to = new URL(url.href);
	to.searchParams.delete('letra');
	to.searchParams.delete('buscar');
	if (search.trim()) to.searchParams.set('buscar', search.trim());
	else if (letter) to.searchParams.set('letra', letter);
	return to;
}

/** The boxes of the games asked for. */
export interface CoversAnswer {
	/** By file; null, libretro has none; not there, it could not be asked. */
	covers: Record<string, string | null>;
	/** GitHub asks to wait: in how many seconds to ask again for those not there; null, it does not. */
	retryAfter: number | null;
}

/** The answer to `files`: the wait only if some box is missing for it. */
export const coversAnswer = (
	files: string[],
	covers: CoversAnswer['covers'],
	wait: number | null
): CoversAnswer => ({
	covers,
	retryAfter: files.some((f) => covers[f] === undefined) ? wait : null
});

/** Whether it is one, and not the boxes alone, by file. */
export const isCoversAnswer = (
	answer: CoversAnswer | CoversAnswer['covers']
): answer is CoversAnswer => typeof answer.covers === 'object' && answer.covers !== null;

/** The files whose boxes are asked for, as they came in the body: no more than a page of them. */
export function askedFiles(body: unknown): string[] {
	const files = (body as { files?: unknown } | null)?.files;
	return Array.isArray(files)
		? files.filter((f): f is string => typeof f === 'string').slice(0, PAGE)
		: [];
}
