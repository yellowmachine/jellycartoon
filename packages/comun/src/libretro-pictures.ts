import { fold } from 'comun/music.ts';
import { LIBRETRO_PICTURES, SYSTEMS, type LibretroPicture } from 'comun/game-systems.ts';

/**
 * libretro's pictures of the games (https://docs.libretro.com/guides/roms-playlists-thumbnails/),
 * from where they are kept, a GitHub repository per console
 * (https://github.com/libretro-thumbnails): thumbnails.libretro.com, their copy for RetroArch, was
 * found empty on 2026-12-23, answering 404 to every game. Their names are read once a day, so
 * whether there is one is known without asking game by game, also under another version's name.
 */

/** The names there are of a console's pictures of a kind, whole and by their title. */
type Names = { whole: Set<string>; byTitle: Map<string, string[]> };

const DAY_MS = 24 * 60 * 60_000;
const repository = (system: string) => SYSTEMS[system].libretro.replaceAll(' ', '_');

/** libretro's name for a game: its full name, with these characters as `_`. */
const libretroName = (fullName: string) => fullName.replace(/[&*/:`<>?\\|"]/g, '_');

/** A title to compare: «Price of Magik, The» and «The Price of Magik» are the same. */
export function titleKey(name: string) {
	// Up to its marks: some have more after them («… (SA-206) ~»).
	const plain = fold(name.replace(/\s*[([].*$/, '') || name);
	const [, rest, article] = /^(.*), (the|a|an|el|la|los|las|le|les|l'|der|die|das)\b/.exec(
		plain
	) ?? [null, plain, ''];
	const inOrder = `${article} ${rest}${article ? plain.slice(rest!.length + 2 + article!.length) : ''}`;
	return inOrder
		.replace(/^\s*(the|a|an)\s/, '')
		.replace(/ (_|&|and) /g, ' ')
		.replace(/[^\p{L}\p{N}]/gu, '');
}

/** What a name says after its title: year, publisher, region, flags. */
const marksOf = (name: string) =>
	new Set(
		[...fold(name).matchAll(/[([]([^)\]]*)[)\]]/g)].flatMap((m) =>
			m[1]!.split(/,| - /).map((s) => s.trim())
		)
	);

export function namesOf(names: string[]): Names {
	const byTitle = new Map<string, string[]>();
	for (const name of names) {
		const key = titleKey(name);
		if (!key) continue;
		const same = byTitle.get(key);
		if (same) same.push(name);
		else byTitle.set(key, [name]);
	}
	return { whole: new Set(names), byTitle };
}

/**
 * The picture's name for a game: its own, or that of the version of the same title most alike (the
 * same publisher, year or region), the one that says least if several are; null if there is none.
 */
export function bestName({ whole, byTitle }: Names, fullName: string) {
	const own = libretroName(fullName);
	if (whole.has(own)) return own;
	const marks = marksOf(fullName);
	let best: { name: string; alike: number; other: number } | null = null;
	for (const name of byTitle.get(titleKey(fullName)) ?? []) {
		const its = marksOf(name);
		const alike = [...its].filter((m) => marks.has(m)).length;
		const other = its.size - alike;
		if (!best || alike > best.alike || (alike === best.alike && other < best.other))
			best = { name, alike, other };
	}
	return best?.name ?? null;
}

/**
 * GitHub asks to wait (its rate limit): until then nothing more is asked of that server, as asking
 * on makes it longer (https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api).
 */
export class GitHubWait extends Error {
	constructor(
		readonly until: number,
		/** GitHub's own answer; false, not even asked, as it had said so before. */
		readonly told: boolean
	) {
		super(`GitHub pide esperar hasta ${new Date(until).toISOString()}`);
	}
}

/** Without saying how long. */
const WAIT_MS = 5 * 60_000;
/** Whatever it says, asked again within this. */
const MOST_WAIT_MS = 2 * 60 * 60_000;

/** Until when each server asked to wait: the names' (api) and the pictures' (raw) have their own. */
const waits = new Map<string, number>();

/** Until when an answer says to wait; null if it is not about that. */
export function waitOf(res: Response, now = Date.now()) {
	const spent = res.headers.get('x-ratelimit-remaining') === '0';
	const after = res.headers.get('retry-after');
	if (res.status !== 429 && !(res.status === 403 && (spent || after))) return null;
	const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
	const said = after
		? /^\d+$/.test(after)
			? now + Number(after) * 1000
			: Date.parse(after)
		: spent && reset
			? reset
			: NaN;
	const until = Number.isNaN(said) ? now + WAIT_MS : said;
	return Math.min(Math.max(until, now + 1000), now + MOST_WAIT_MS);
}

/** How many seconds are left of the longest wait; null, none. */
export function secondsToWait() {
	const left = Math.max(0, ...waits.values()) - Date.now();
	return left > 0 ? Math.ceil(left / 1000) : null;
}

async function askGitHub(url: string, headers: Record<string, string> = {}) {
	const { host } = new URL(url);
	const waiting = waits.get(host) ?? 0;
	if (waiting > Date.now()) throw new GitHubWait(waiting, false);
	const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
	const until = waitOf(res);
	if (until) {
		// Several at once are all told: said (logged) once.
		const told = (waits.get(host) ?? 0) <= Date.now();
		waits.set(host, until);
		throw new GitHubWait(until, told);
	}
	return res;
}

type Tree = { truncated: boolean; tree: { path: string; sha: string }[] };

async function treeOf(system: string, sha: string): Promise<Tree> {
	const res = await askGitHub(
		`https://api.github.com/repos/libretro-thumbnails/${repository(system)}/git/trees/${sha}`,
		{ accept: 'application/vnd.github+json' }
	);
	if (!res.ok) throw new Error(`GitHub (libretro-thumbnails): ${res.status}`);
	return res.json() as Promise<Tree>;
}

/** Read once a day; while it fails, what was read before, or the failure if nothing was. */
function daily<T>(read: (key: string) => Promise<T>) {
	const kept = new Map<string, { at: number; value: Promise<T> }>();
	return (key: string) => {
		const before = kept.get(key);
		if (before && Date.now() - before.at < DAY_MS) return before.value;
		const value = read(key).catch((problem) => {
			if (before) return before.value;
			kept.delete(key);
			throw problem;
		});
		kept.set(key, { at: Date.now(), value });
		return value;
	};
}

const folders = daily((system) => treeOf(system, 'HEAD'));
const names = daily(async (key) => {
	const [system, kind] = key.split('/') as [string, LibretroPicture];
	const folder = (await folders(system)).tree.find((t) => t.path === LIBRETRO_PICTURES[kind]);
	if (!folder) return namesOf([]);
	const { tree } = await treeOf(system, folder.sha);
	return namesOf(
		tree.filter((t) => t.path.endsWith('.png')).map((t) => t.path.slice(0, -'.png'.length))
	);
});

/** libretro's name for that picture of the game; null if it has none. Throws if it cannot be known. */
export const pictureName = async (system: string, fullName: string, kind: LibretroPicture) =>
	bestName(await names(`${system}/${kind}`), fullName);

/** That picture, a PNG, by its name; a picture shared by several versions is a link to one. */
export async function libretroPng(
	system: string,
	kind: LibretroPicture,
	name: string,
	links = 1
): Promise<Uint8Array<ArrayBuffer>> {
	const res = await askGitHub(
		`https://raw.githubusercontent.com/libretro-thumbnails/${repository(system)}/HEAD/${LIBRETRO_PICTURES[kind]}/${encodeURIComponent(name)}.png`
	);
	if (!res.ok) throw new Error(`GitHub (libretro-thumbnails): ${res.status}, ${name}`);
	const bytes = new Uint8Array(await res.arrayBuffer());
	if (bytes[0] === 0x89 && bytes[1] === 0x50) return bytes;
	// A symbolic link, as GitHub gives them: the other's file name.
	const target = bytes.length < 500 ? new TextDecoder().decode(bytes).trim() : '';
	if (!links || !/^[^/]+\.png$/.test(target)) throw new Error(`No es una imagen: ${name}`);
	return libretroPng(system, kind, target.slice(0, -'.png'.length), links - 1);
}
