import type { ConsoleGame, GameVersion } from 'comun/games.ts';
import { nameOf, SYSTEMS } from 'comun/game-systems.ts';
import { fold } from 'comun/music.ts';

/**
 * The versions of a game: collections bring many of each (another copy, one without its protection
 * or with cheats, in French, a file per disk), told apart only by the marks after the title, of
 * TOSEC (https://www.tosecdev.org/tosec-naming-convention) or No-Intro. The list shows a game once,
 * with the version most likely to be the one wanted; the rest are on its page.
 */

const LANGUAGES: Record<string, string> = {
	es: 'Español',
	en: 'Inglés',
	fr: 'Francés',
	de: 'Alemán',
	it: 'Italiano',
	pt: 'Portugués',
	nl: 'Neerlandés',
	da: 'Danés',
	sv: 'Sueco',
	pl: 'Polaco',
	cz: 'Checo',
	ru: 'Ruso',
	ja: 'Japonés'
};

/** The marks of a name, as it has them: `(…)` and `[…]`. */
function marksOf(name: string) {
	const all = [...name.matchAll(/\(([^)]*)\)|\[([^\]]*)\]/g)];
	return {
		round: all.flatMap((m) => (m[1] === undefined ? [] : [m[1].trim()])),
		square: all.flatMap((m) => (m[2] === undefined ? [] : [m[2].trim()]))
	};
}

/** What a file's name says of its version. */
function readName(file: string) {
	const { round, square } = marksOf(nameOf(file));
	const at = round.findIndex((m) => /^(19|20)[\dx]{2}/.test(m));
	const year = at >= 0 && /^\d{4}/.test(round[at]!) ? round[at]!.slice(0, 4) : null;
	// TOSEC's «-», not known.
	const publisher = (at >= 0 && round[at + 1] !== '-' && round[at + 1]) || null;
	// TOSEC's languages, in small letters (in capitals, a country); No-Intro's, «En,Fr,Es».
	const languages = round
		.filter((m) => /^[a-z]{2}(-[a-z]{2})*$|^[A-Z][a-z](,[A-Z][a-z])*$/.test(m))
		.flatMap((m) => m.toLowerCase().split(/[-,]/))
		.filter((l) => l in LANGUAGES);
	const disk = /\bdis[kc] (\d+) of (\d+)/i.exec(round.join('|'));
	const side = /\bside ([ab12])\b/i.exec(round.join('|'));
	const flag = (mark: RegExp) => square.some((m) => mark.test(m));
	return {
		year,
		publisher,
		languages,
		disk: disk && { number: Number(disk[1]), of: Number(disk[2]) },
		side: side?.[1]!.toUpperCase() ?? null,
		bad: flag(/^b\d*\b/),
		cracked: flag(/^cr\b/),
		cheats: flag(/^t\d*\b/),
		copy: flag(/^a\d*$/),
		cpm: flag(/^cpm/i),
		changed: flag(/^[hm]\d*\b/) || round.some((m) => /\bhack\b/i.test(m)),
		early: round.some((m) => /\b(prototype|proto|beta|demo|preview|sample)\b/i.test(m)),
		region: round.filter((m) => /\b(World|Europe|Spain|USA|Japan|PAL|NTSC)\b/.test(m))
	};
}

type Version = ReturnType<typeof readName>;

/** The lower, the sooner it is the one of the list: whole, unchanged, and in Spanish if there is. */
function oddness(v: Version) {
	const foreign = v.languages.length && !v.languages.some((l) => l === 'es' || l === 'en');
	const region = v.region.join(' ');
	return (
		(v.bad ? 1000 : 0) +
		((v.disk && v.disk.number > 1) || v.side === 'B' || v.side === '2' ? 800 : 0) +
		(v.cpm ? 400 : 0) +
		(v.early || v.changed ? 300 : 0) +
		(foreign ? 200 : 0) +
		(v.disk ? 100 : 0) +
		(v.copy ? 40 : 0) +
		(v.cheats ? 30 : 0) +
		(v.cracked ? 20 : 0) +
		(/Japan/.test(region) && !/World|Europe|USA/.test(region) ? 60 : 0) +
		(v.languages.includes('es') || /Spain/.test(region) ? -10 : 0) +
		(/World|Europe/.test(region) ? -2 : 0)
	);
}

/** A version in plain words: «Español · Sin protección · Con trucos». */
function describe(v: Version) {
	const said = [
		v.languages.map((l) => LANGUAGES[l]).join(', '),
		v.disk && `Disco ${v.disk.number} de ${v.disk.of}`,
		v.side && `Cara ${v.side}`,
		v.cpm && 'Para CP/M',
		v.early && 'Sin terminar o de muestra',
		v.changed && 'Modificada',
		v.cracked && 'Sin protección',
		v.cheats && 'Con trucos',
		v.copy && 'Otra copia',
		v.bad && 'Copia defectuosa'
	].filter(Boolean);
	return said.length ? said.join(' · ') : 'Normal';
}

/** Who published it, the first if several: «Taskset - Amsoft» and «Taskset» are the same. */
const publisherOf = (file: string) => readName(file).publisher?.split(' - ')[0]!.trim() ?? '';

/**
 * Which game a file is, to put its versions together: by its title. On an old computer by its
 * publisher too, as there different games often share a title («Barbarian», Palace's and
 * Melbourne House's); a console's come again and again under other names.
 */
const gameKey = (system: string, { file, title }: ConsoleGame) =>
	`${fold(title)}|${SYSTEMS[system]?.keyboard ? fold(publisherOf(file)) : ''}`;

const names = new Intl.Collator('es', { numeric: true });

/** The versions of a game, the one of the list first. */
const inOrder = <G extends ConsoleGame>(versions: G[]) =>
	versions
		.map((game) => ({ game, odd: oddness(readName(game.file)) }))
		.sort((a, b) => a.odd - b.odd || names.compare(a.game.file, b.game.file))
		.map((v) => v.game);

/** The versions of each game that has one of these files: all of them, the one of the list first. */
export const versionsWith = <G extends ConsoleGame>(
	system: string,
	games: G[],
	files: ReadonlySet<string>
): G[][] =>
	files.size
		? [...Map.groupBy(games, (g) => gameKey(system, g)).values()]
				.filter((versions) => versions.some((g) => files.has(g.file)))
				.map(inOrder)
		: [];

/** Each game once, in the order they came; those with the same title, told apart (`detail`). */
export function onceEach(system: string, games: ConsoleGame[]): ConsoleGame[] {
	const together = Map.groupBy(games, (g) => gameKey(system, g));
	const titles = new Map<string, number>();
	const shown = [...together.values()].map((versions) => {
		const { file, title } = versions.length > 1 ? inOrder(versions)[0]! : versions[0]!;
		titles.set(fold(title), (titles.get(fold(title)) ?? 0) + 1);
		return { file, title };
	});
	return shown.map((g) => {
		const detail = titles.get(fold(g.title))! > 1 ? publisherOf(g.file) : '';
		return detail ? { ...g, detail } : g;
	});
}

/** The other versions of a game, the one of the list first; what this one is, if there are some. */
export function versionsOf(
	system: string,
	games: ConsoleGame[],
	file: string,
	/** The files the person has saved games of. */
	saved: ReadonlySet<string> = new Set()
): { version: string | null; versions: GameVersion[] } {
	const own = games.find((g) => g.file === file);
	const key = own && gameKey(system, own);
	const same = key ? games.filter((g) => gameKey(system, g) === key) : [];
	if (same.length < 2) return { version: null, versions: [] };
	return {
		version: describe(readName(file)),
		versions: inOrder(same)
			.filter((g) => g.file !== file)
			.map((g) => ({
				file: g.file,
				label: describe(readName(g.file)),
				name: nameOf(g.file),
				saves: saved.has(g.file)
			}))
	};
}
