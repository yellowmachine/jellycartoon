import { spawn, type ChildProcess } from 'node:child_process';
import { access, mkdir, mkdtemp, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { setPriority } from 'node:os';
import path from 'node:path';
import { and, asc, desc, eq, inArray, ne, notInArray, sql } from 'drizzle-orm';
import { fileToRun } from 'comun/amstrad-disk.ts';
import { onceEach } from 'comun/game-versions.ts';
import { getAppSetting, setAppSetting } from '#lib/server/app-settings.ts';
import { db } from '#lib/server/db/index.ts';
import { game, gameClip } from '#lib/server/db/schema.ts';
import { allGames, findGame, gamesOf, SYSTEMS } from '#lib/server/games.ts';
import { dataRoot, gamesRoot } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import type { Take } from '../../../scripts/game-clip.ts';

/**
 * A few seconds of video of each retro game (#817), for its card and its page. A first one made
 * here in batches, asked for in Juegos → Vídeos: scripts/game-clip.ts plays the game by itself,
 * without a screen, and the ten seconds that move the most are kept. And one of someone playing it
 * (GamePlayer.svelte), which takes its place.
 */

/** Seconds played, those left out of the start (logos), and the clip's. */
const SECONDS = 90;
const FROM = 20;
const LENGTH = 10;
/** With this much movement, pressing its buttons has got into the game: its demo is not looked at. */
const PLAYING = 0.5;
/** Less than this is a still screen: no clip, its box stays. */
const LEAST = 0.15;
/** A game that takes longer than this has hung. */
const TIMEOUT_MS = 5 * 60_000;

/**
 * libretro's cores, from their official builds (https://buildbot.libretro.com), as RetroArch gets
 * them: not in the image, as some are only for non-commercial use.
 */
const CORES: Record<string, string> = {
	nes: 'fceumm',
	snes: 'snes9x',
	gb: 'gambatte',
	gbc: 'gambatte',
	gba: 'mgba',
	mastersystem: 'genesis_plus_gx',
	megadrive: 'genesis_plus_gx',
	atari2600: 'stella',
	arcade: 'fbneo',
	amstrad: 'crocods',
	spectrum: 'fuse'
};
const MACHINE = { x64: 'x86_64', arm64: 'aarch64' }[process.arch as string];

export const clipFile = (gameId: number) =>
	path.join(dataRoot, 'juegos', String(gameId), 'clip.mp4');

const exists = (file: string) =>
	access(file).then(
		() => true,
		() => false
	);

/** A game's clip, its address changed with it; null, it has none. */
export const clipUrl = (gameId: number) =>
	stat(clipFile(gameId)).then(
		(info) => `/api/juegos/video/${gameId}?v=${Math.round(info.mtimeMs)}`,
		() => null
	);

/** The clip of a console's game by its file, for its card; null, it has none. */
export async function clipOf(system: string, file: string) {
	const [row] = await db
		.select({ id: game.id })
		.from(game)
		.where(and(eq(game.system, system), eq(game.file, file)));
	return row && (await exists(clipFile(row.id))) ? clipFile(row.id) : null;
}

/** Whether the game has one of someone playing it. */
export async function hasPlayedClip(gameId: number) {
	const [row] = await db
		.select({ played: gameClip.played })
		.from(gameClip)
		.where(and(eq(gameClip.gameId, gameId), eq(gameClip.state, 'ready')));
	return row?.played ?? false;
}

// --- The programs ---

const children = new Set<ChildProcess>();

/**
 * A program at the lowest priority, with nothing of the app's environment (its keys): the cores
 * open files that came from anywhere.
 */
function run(command: string, args: string[], cwd: string) {
	return new Promise<string>((resolve, reject) => {
		const child = spawn(command, args, {
			cwd,
			env: { PATH: process.env.PATH, HOME: cwd, TMPDIR: cwd },
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: TIMEOUT_MS,
			killSignal: 'SIGKILL'
		});
		children.add(child);
		if (child.pid !== undefined)
			try {
				setPriority(child.pid, 19);
			} catch {
				// It has ended already.
			}
		let stdout = '';
		let stderr = '';
		child.stdout
			.setEncoding('utf8')
			.on('data', (t: string) => (stdout = (stdout + t).slice(-8000)));
		child.stderr
			.setEncoding('utf8')
			.on('data', (t: string) => (stderr = (stderr + t).slice(-2000)));
		child.on('error', (problem) => {
			children.delete(child);
			reject(problem);
		});
		child.on('close', (code, signal) => {
			children.delete(child);
			if (code === 0) resolve(stdout);
			else reject(new Error(stderr.trim().split('\n').at(-1) || `${command}: ${signal ?? code}`));
		});
	});
}

/**
 * What is thrown away once the clip is made, some 50 MB a game: with the app's data, and not in
 * the container, whose disk may be the system's.
 */
const WORK = path.join(dataRoot, 'juegos', 'a-medias');
async function workFolder() {
	await mkdir(WORK, { recursive: true });
	return mkdtemp(path.join(WORK, 'juego-'));
}

const downloads = new Map<string, Promise<string>>();
/** A console's core, downloaded the first time. */
function coreOf(system: string) {
	const name = CORES[system];
	if (!name || !MACHINE) throw new Error('No hay emulador para esta consola en este equipo');
	let core = downloads.get(name);
	if (!core) {
		core = download(name).catch((problem) => {
			downloads.delete(name);
			throw problem;
		});
		downloads.set(name, core);
	}
	return core;
}
async function download(name: string) {
	const folder = path.join(dataRoot, 'juegos', 'emuladores');
	const file = path.join(folder, `${name}_libretro.so`);
	if (await exists(file)) return file;
	const url = `https://buildbot.libretro.com/nightly/linux/${MACHINE}/latest/${name}_libretro.so.zip`;
	const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
	if (!res.ok) throw new Error(`No se pudo bajar el emulador ${name}: ${res.status}`);
	await mkdir(folder, { recursive: true });
	const part = await mkdtemp(path.join(folder, 'part-'));
	try {
		await Bun.write(path.join(part, 'core.zip'), res);
		await run('bsdtar', ['-xf', 'core.zip'], part);
		await rename(path.join(part, `${name}_libretro.so`), file);
	} finally {
		await rm(part, { recursive: true, force: true });
	}
	log.info('juegos', `Emulador ${name} bajado de libretro para los vídeos de los juegos`);
	return file;
}

/** The game as its core opens it: out of its `.zip` or `.7z`, but an arcade's, which is the game. */
async function unpacked(system: string, file: string, folder: string) {
	if (system === 'arcade' || !/\.(zip|7z)$/i.test(file)) return file;
	const into = path.join(folder, 'juego');
	await mkdir(into);
	await run('bsdtar', ['-xf', file, '-C', into], folder);
	const found = await readdir(into, { recursive: true, withFileTypes: true });
	const files = await Promise.all(
		found
			.filter((f) => f.isFile())
			.map(async (f) => {
				const full = path.join(f.parentPath, f.name);
				return { full, size: (await stat(full)).size };
			})
	);
	const largest = files.sort((a, b) => b.size - a.size)[0];
	if (!largest) throw new Error('El fichero comprimido está vacío');
	return largest.full;
}

/** The ten seconds, 480 lines high, upright, without sound. */
const cutArgs = (input: string, take: Take, output: string) => {
	const turn = [null, 'transpose=2', 'hflip,vflip', 'transpose=1'][take.rotation];
	const width = Math.min(Math.round((480 * take.aspect) / 2) * 2, 960);
	const filters = [turn, `scale=${width}:480:flags=neighbor`, 'format=yuv420p'].filter(Boolean);
	return [
		...['-hide_banner', '-loglevel', 'error', '-y'],
		...['-ss', String(take.start), '-t', String(LENGTH), '-i', input],
		...['-vf', filters.join(','), '-an', ...ENCODE, output]
	];
};
/** Up to 1.5 MB. */
// prettier-ignore
const ENCODE = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '27', '-maxrate', '1200k', '-bufsize', '2400k',
	'-threads', '2', '-movflags', '+faststart'];

/** Plays it, and keeps its best seconds; false, nothing moves in it. */
async function make(gameId: number, system: string, file: string) {
	const found = await findGame(system, file);
	if (!found) throw new Error('El fichero del juego ya no está');
	const core = await coreOf(system);
	const folder = await workFolder();
	try {
		const rom = await unpacked(system, found.path, folder);
		// Its list of files, answered; with several that may be it, the first.
		const place = /\.dsk$/i.test(rom) ? (fileToRun(await readFile(rom)) ?? 0) : null;
		const play = async (how: 'solo' | 'botones') => {
			const home = path.join(folder, how);
			await mkdir(home);
			const output = path.join(folder, `${how}.mkv`);
			const order = {
				...{ core, rom, output, folder: home, system, place, play: how },
				...{ seconds: SECONDS, from: FROM, length: LENGTH }
			};
			const said = await run(
				process.execPath,
				[path.resolve('scripts/game-clip.ts'), JSON.stringify(order)],
				home
			);
			const take: Take = JSON.parse(said.trim().split('\n').at(-1)!);
			return { ...take, output };
		};
		let best = await play('botones');
		if (best.score < PLAYING) {
			const demo = await play('solo');
			if (demo.score > best.score) best = demo;
		}
		if (best.score < LEAST) return false;
		const cut = path.join(folder, 'clip.mp4');
		await run('ffmpeg', cutArgs(best.output, best, cut), folder);
		// Not over someone's own, come meanwhile.
		const [row] = await db
			.select({ state: gameClip.state })
			.from(gameClip)
			.where(eq(gameClip.gameId, gameId));
		if (row?.state === 'processing') await keep(gameId, cut);
		return true;
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}

/** Whole or not at all: a card may be asking for it. */
async function keep(gameId: number, from: string) {
	const file = clipFile(gameId);
	await mkdir(path.dirname(file), { recursive: true });
	await rename(from, file);
}

// --- The queue ---

const AT_ONCE = [1, 2, 4] as const;
let started = false;
let paused = false;
let atOnce = 2;
/** The ones being made. */
const making = new Map<number, { title: string; system: string }>();
export const makingClips = () => making.size > 0;

/** From the server's start: those left half made, made again. */
export async function startGameClips() {
	if (started) return;
	started = true;
	paused = (await getAppSetting('game_clips_paused')) === '1';
	atOnce = Number(await getAppSetting('game_clips_at_once')) || 2;
	await db.update(gameClip).set({ state: 'pending' }).where(eq(gameClip.state, 'processing'));
	await rm(WORK, { recursive: true, force: true });
	fill();
}

let filling = false;
let again = false;
/** As many being made as there may be. */
function fill() {
	if (filling) {
		again = true;
		return;
	}
	filling = true;
	void (async () => {
		do {
			again = false;
			while (!paused && making.size < atOnce && (await next()));
		} while (again);
	})()
		.catch((error) => log.error('juegos', 'Al mirar los vídeos que faltan', { error }))
		.finally(() => (filling = false));
}

/** The next one waiting, begun; false if there is none. */
async function next() {
	const [row] = await db
		.select({ id: game.id, system: game.system, file: game.file })
		.from(gameClip)
		.innerJoin(game, eq(game.id, gameClip.gameId))
		.where(eq(gameClip.state, 'pending'))
		.orderBy(asc(gameClip.askedAt), asc(gameClip.gameId))
		.limit(1);
	if (!row) return false;
	await db.update(gameClip).set({ state: 'processing' }).where(eq(gameClip.gameId, row.id));
	making.set(row.id, { title: row.file, system: row.system });
	void one(row).finally(() => {
		making.delete(row.id);
		fill();
	});
	return true;
}

async function one({ id, system, file }: { id: number; system: string; file: string }) {
	let values: Partial<typeof gameClip.$inferInsert>;
	try {
		values = { state: (await make(id, system, file)) ? 'ready' : 'nothing', error: null };
	} catch (problem) {
		const error = problem instanceof Error ? problem.message : String(problem);
		log.warn('juegos', `No se pudo hacer el vídeo de «${file}»`, { gameId: id, error: problem });
		values = { state: 'error', error };
	}
	await db
		.update(gameClip)
		.set({ ...values, updatedAt: new Date() })
		// Someone's own may have come meanwhile.
		.where(and(eq(gameClip.gameId, id), eq(gameClip.state, 'processing')))
		.catch((error) => log.error('juegos', 'Al guardar un vídeo', { gameId: id, error }));
}

/** Nothing new is begun; those being made are finished: they take seconds. */
export async function pauseClips(value: boolean) {
	paused = value;
	await setAppSetting('game_clips_paused', value ? '1' : null);
	if (!value) fill();
}

export async function setClipsAtOnce(count: number) {
	if (!AT_ONCE.some((n) => n === count)) return;
	atOnce = count;
	await setAppSetting('game_clips_at_once', String(count));
	fill();
}

/** The next `count` games of a console without a clip, in its list's order; how many. */
export async function askForClips(system: string, count: number) {
	const games = onceEach(system, await gamesOf(system));
	const known = await db
		.select({ file: game.file })
		.from(gameClip)
		.innerJoin(game, eq(game.id, gameClip.gameId))
		.where(eq(game.system, system));
	const done = new Set(known.map((k) => k.file));
	const files = games.filter((g) => !done.has(g.file)).slice(0, count);
	// In the list's order within the batch, and after those that wait.
	const now = Date.now();
	// Not thousands of parameters in one query.
	for (let i = 0; i < files.length; i += 1000) {
		const some = files.slice(i, i + 1000).map((g) => g.file);
		await db
			.insert(game)
			.values(some.map((file) => ({ system, file })))
			.onConflictDoNothing();
		const rows = await db
			.select({ id: game.id, file: game.file })
			.from(game)
			.where(and(eq(game.system, system), inArray(game.file, some)));
		const place = new Map(some.map((file, n) => [file, n]));
		await db
			.insert(gameClip)
			.values(rows.map((r) => ({ gameId: r.id, askedAt: new Date(now + i + place.get(r.file)!) })))
			.onConflictDoNothing();
	}
	fill();
	return files.length;
}

/** Those waiting, not any more: as if never asked for, unless they had one. */
export async function cancelClips() {
	const waiting = await db
		.select({ id: gameClip.gameId })
		.from(gameClip)
		.where(eq(gameClip.state, 'pending'));
	await db.delete(gameClip).where(eq(gameClip.state, 'pending'));
	// One asked for again keeps the clip it had.
	const kept: number[] = [];
	for (const { id } of waiting) if (await exists(clipFile(id))) kept.push(id);
	if (kept.length)
		await db
			.insert(gameClip)
			.values(kept.map((gameId) => ({ gameId, state: 'ready' as const })))
			.onConflictDoNothing();
}

/** Those that failed, or one game's, made again. */
export async function remakeClips(gameId?: number) {
	await db
		.update(gameClip)
		.set({ state: 'pending', error: null, played: false, askedAt: new Date() })
		.where(
			gameId === undefined
				? eq(gameClip.state, 'error')
				: and(eq(gameClip.gameId, gameId), notInArray(gameClip.state, ['pending', 'processing']))
		);
	fill();
}

/** Without a clip, and no batch makes it again. */
export async function removeClip(gameId: number) {
	const gone = await db
		.update(gameClip)
		.set({ state: 'removed', played: false, updatedAt: new Date() })
		.where(and(eq(gameClip.gameId, gameId), ne(gameClip.state, 'processing')))
		.returning({ id: gameClip.gameId });
	if (gone.length) await rm(clipFile(gameId), { force: true });
}

/**
 * Of someone playing: the browser's recording of the emulator's canvas, which fills the screen with
 * the game in the middle, to `aspect`.
 */
export async function savePlayedClip(gameId: number, video: Uint8Array, aspect: number) {
	const folder = await workFolder();
	try {
		await Bun.write(path.join(folder, 'grabado'), video);
		const crop = `crop='min(iw,ih*${aspect})':'min(ih,iw/${aspect})'`;
		const width = Math.min(Math.round((480 * aspect) / 2) * 2, 960);
		await run(
			'ffmpeg',
			[
				...['-hide_banner', '-loglevel', 'error', '-y', '-i', 'grabado', '-t', String(LENGTH)],
				...['-map', '0:v:0', '-vf', `${crop},scale=${width}:480,fps=30,format=yuv420p`],
				...['-an', ...ENCODE, 'clip.mp4']
			],
			folder
		);
		await keep(gameId, path.join(folder, 'clip.mp4'));
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
	const values = { state: 'ready', played: true, error: null, updatedAt: new Date() } as const;
	await db
		.insert(gameClip)
		.values({ gameId, ...values })
		.onConflictDoUpdate({ target: gameClip.gameId, set: values });
}

/** The last ones made that are shown. */
const LAST = 48;

/** For Juegos → Vídeos: each console's, what is being made, and the last ones. */
export async function clipsOverview() {
	const [systems, counts, last, failed] = await Promise.all([
		gamesRoot ? allGames() : [],
		db
			.select({ system: game.system, state: gameClip.state, count: sql<number>`count(*)::int` })
			.from(gameClip)
			.innerJoin(game, eq(game.id, gameClip.gameId))
			.groupBy(game.system, gameClip.state),
		db
			.select({ id: game.id, system: game.system, file: game.file, played: gameClip.played })
			.from(gameClip)
			.innerJoin(game, eq(game.id, gameClip.gameId))
			.where(eq(gameClip.state, 'ready'))
			.orderBy(desc(gameClip.updatedAt))
			.limit(LAST),
		db
			.select({ id: game.id, system: game.system, file: game.file, error: gameClip.error })
			.from(gameClip)
			.innerJoin(game, eq(game.id, gameClip.gameId))
			.where(eq(gameClip.state, 'error'))
			.orderBy(desc(gameClip.updatedAt))
			.limit(LAST)
	]);
	const count = (system: string, ...states: string[]) =>
		counts
			.filter((c) => c.system === system && states.includes(c.state))
			.reduce((sum, c) => sum + c.count, 0);
	const titles = new Map(
		systems.flatMap((s) => s.games.map((g) => [`${s.id}/${g.file}`, g.title] as const))
	);
	const named = <T extends { system: string; file: string }>(g: T) => ({
		...g,
		title: titles.get(`${g.system}/${g.file}`) ?? g.file,
		console: SYSTEMS[g.system]?.name ?? g.system
	});
	return {
		/** False, a machine libretro has no cores for. */
		possible: Boolean(MACHINE),
		paused,
		atOnce,
		making: [...making.values()].map((m) => named({ system: m.system, file: m.title })),
		waiting: counts.filter((c) => c.state === 'pending').reduce((sum, c) => sum + c.count, 0),
		failures: counts.filter((c) => c.state === 'error').reduce((sum, c) => sum + c.count, 0),
		systems: systems.map((s) => {
			const total = onceEach(s.id, s.games).length;
			const known = count(
				s.id,
				...['pending', 'processing', 'ready', 'nothing', 'error', 'removed']
			);
			return {
				id: s.id,
				name: s.name,
				total,
				ready: count(s.id, 'ready'),
				nothing: count(s.id, 'nothing', 'removed'),
				waiting: count(s.id, 'pending', 'processing'),
				failed: count(s.id, 'error'),
				left: Math.max(0, total - known)
			};
		}),
		last: await Promise.all(last.map(async (g) => ({ ...named(g), url: await clipUrl(g.id) }))),
		failed: failed.map(named)
	};
}
