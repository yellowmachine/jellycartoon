import { copyFile, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { game } from '#lib/server/db/schema.ts';
import { dataRoot, gamesRoot } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { lookUpGameInfo } from 'comun/wikidata/game-lookup.ts';
import { gameDetails } from 'comun/wikidata/wikidata.ts';
import { GitHubWait, libretroPng, pictureName } from 'comun/libretro-pictures.ts';
import { arcadeGames, biosOf, type ArcadeGame } from '#lib/server/fbneo.ts';
import { mayBeGame, nameOf, SYSTEMS, titleOf, type LibretroPicture } from 'comun/game-systems.ts';

/**
 * The folders of GAMES_DIR that are played (#176): one per console of SYSTEMS (comun, shared with
 * Seilide's games in the family's bucket, #564).
 */
export { SYSTEMS };

export type Game = {
	system: string;
	file: string;
	title: string;
	/** Its full name, as libretro's pictures are named: No-Intro's, or FBNeo's for arcade games. */
	fullName: string;
	/** The BIOS's file it needs (`neogeo.zip`), when it is in the folder too. */
	bios: string | null;
};

/** FBNeo's list, or none if it cannot be had now: the short names then. */
const arcadeList = () =>
	arcadeGames().catch((problem): Record<string, ArcadeGame> => {
		log.warn('juegos', 'No se pudo leer la lista de recreativas de FBNeo', { error: problem });
		return {};
	});

/** One for all: with thousands of games, localeCompare makes its own each time. */
const byTitle = new Intl.Collator('es');

/** The games of a system's folder, by title; none if there is no folder. Read each time. */
async function gamesIn(system: string): Promise<Game[]> {
	const entries = await readdir(path.join(gamesRoot!, system), { withFileTypes: true }).catch(
		() => []
	);
	const files = entries.filter((e) => e.isFile() && mayBeGame(e.name, system)).map((e) => e.name);
	const arcade = system === 'arcade' && files.length ? await arcadeList() : null;
	return files
		.flatMap((file): Game[] => {
			const name = nameOf(file);
			if (!arcade) return [{ system, file, title: titleOf(name), fullName: name, bios: null }];
			const known = arcade[name];
			// A BIOS is not a game: it goes with the games that need it.
			if (known?.isBios) return [];
			const bios = biosOf(arcade, name);
			return [
				{
					system,
					file,
					title: known ? titleOf(known.description) : name,
					fullName: known?.description ?? name,
					bios: bios && files.includes(`${bios}.zip`) ? `${bios}.zip` : null
				}
			];
		})
		.sort((a, b) => byTitle.compare(a.title, b.title));
}

/** The games of one system; none if it is not one. */
export const gamesOf = async (system: string) =>
	gamesRoot && Object.hasOwn(SYSTEMS, system) ? gamesIn(system) : [];

/** Every system with games, in SYSTEMS' order. */
export async function allGames() {
	const systems = await Promise.all(
		Object.entries(SYSTEMS).map(async ([id, { name }]) => ({ id, name, games: await gamesIn(id) }))
	);
	return systems.filter((s) => s.games.length > 0);
}

/**
 * A game by its folder and file name, as the URL has them: only a file that is there, so nothing
 * outside GAMES_DIR can be asked for.
 */
export async function findGame(system: string, file: string) {
	if (!gamesRoot || !Object.hasOwn(SYSTEMS, system)) return null;
	const found = (await gamesIn(system)).find((g) => g.file === file);
	return found && { ...found, path: path.join(gamesRoot, system, found.file) };
}

/** A game's file, or a BIOS one of the folder's games needs: what the emulator may ask for. */
export async function romFile(system: string, file: string) {
	if (!gamesRoot || !Object.hasOwn(SYSTEMS, system)) return null;
	const games = await gamesIn(system);
	return games.some((g) => g.file === file || g.bios === file)
		? path.join(gamesRoot, system, file)
		: null;
}

export type GameRow = typeof game.$inferSelect;

/** The game's row, made the first time its page is opened. */
export async function gameRow(system: string, file: string): Promise<GameRow> {
	await db.insert(game).values({ system, file }).onConflictDoNothing();
	const [row] = await db
		.select()
		.from(game)
		.where(and(eq(game.system, system), eq(game.file, file)));
	return row;
}

/** Lookups in progress, so opening the page twice does not look the game up twice. */
const running = new Map<number, Promise<GameRow>>();

/** Looks the game up in Wikidata by its title, unless that is already being done. */
export function lookUpGame(row: GameRow, title: string) {
	let lookup = running.get(row.id);
	if (!lookup) {
		lookup = identifyGame(row, title).finally(() => running.delete(row.id));
		running.set(row.id, lookup);
	}
	return lookup;
}

/** By its title, among the games of its console (comun's lookUpGameInfo). */
async function identifyGame(row: GameRow, title: string): Promise<GameRow> {
	const found = await lookUpGameInfo(title, SYSTEMS[row.system].wikidata);
	log.info(
		'juegos',
		`Ficha del juego «${title}»: ${found.status === 'found' ? `${found.details.title} (${found.details.year})` : found.candidates.length ? `${found.candidates.length} candidatos` : 'no encontrado'}`,
		{
			gameId: row.id,
			candidates: found.status === 'found' ? [] : found.candidates.map((c) => c.id)
		}
	);
	if (found.status === 'found')
		return save(row.id, { status: 'found', ...found.details, candidates: [] });
	return save(row.id, { status: found.status, candidates: found.candidates });
}

/** The game is this Wikidata item: its details, saved. */
export async function chooseGame(gameId: number, wikidataId: string): Promise<GameRow> {
	const details = await gameDetails(wikidataId);
	return save(gameId, { status: 'found', ...details, candidates: [] });
}

async function save(gameId: number, values: Partial<typeof game.$inferInsert>) {
	const [saved] = await db
		.update(game)
		// Every column, so a new lookup does not keep anything from the previous one.
		.set({
			wikidataId: null,
			title: null,
			year: null,
			developers: [],
			publishers: [],
			genres: [],
			modes: [],
			composers: [],
			synopsis: null,
			wikipediaUrl: null,
			candidates: [],
			...values,
			updatedAt: new Date()
		})
		.where(eq(game.id, gameId))
		.returning();
	return saved;
}

/**
 * The pictures of a game, in DATA_DIR/juegos/<id>: libretro's title screen, screenshot and box
 * (https://docs.libretro.com/guides/roms-playlists-thumbnails/), and the one taken while playing
 * (the remote's Play/Pause).
 */
export const PICTURES = ['titulo', 'captura', 'caratula', 'mia'] as const;
export type Picture = (typeof PICTURES)[number];

const gameDir = (gameId: number) => path.join(dataRoot, 'juegos', String(gameId));
export const pictureFile = (gameId: number, kind: Picture) =>
	path.join(gameDir(gameId), `${kind}.png`);
const exists = (file: string) =>
	stat(file).then(
		() => true,
		() => false
	);

/** Whole or not at all: the page may be asking for it at the same time. */
async function writeWhole(file: string, write: (part: string) => Promise<void>) {
	await mkdir(path.dirname(file), { recursive: true });
	await write(`${file}.part`);
	await rename(`${file}.part`, file);
}

/** A game with its row, to fetch its pictures. */
type Target = { id: number; system: string; fullName: string; title: string };

/**
 * One of libretro's pictures of the game, unless it is here already; whether it is here now, or
 * libretro has none. Its names are read once a day (libretro-pictures.ts): asked again each time.
 */
async function fetchPicture(row: Target, kind: LibretroPicture) {
	const file = pictureFile(row.id, kind);
	if (await exists(file)) return true;
	const name = await pictureName(row.system, row.fullName, kind);
	if (!name) return false;
	const png = await libretroPng(row.system, kind, name);
	await writeWhole(file, (part) => writeFile(part, png));
	return true;
}

/** Without stopping at a failure (null): logged, and asked again next time. */
const tryFetch = (row: Target, kind: LibretroPicture) =>
	fetchPicture(row, kind).catch((problem) => {
		// Once, when GitHub says it; not for every game until then.
		if (problem instanceof GitHubWait && !problem.told) return null;
		log.warn('juegos', `No se pudo bajar de libretro una imagen de «${row.title}»`, {
			gameId: row.id,
			kind,
			error: problem
		});
		return null;
	});

/**
 * The game's page: libretro's pictures the first time, and one as its background while it has
 * none (the one taken while playing, else the title screen, else the screenshot).
 */
export async function fetchPictures(row: GameRow, found: Game) {
	const target = { ...found, id: row.id };
	await Promise.all((['titulo', 'captura', 'caratula'] as const).map((k) => tryFetch(target, k)));
	if (await exists(gameBackdropFile(row.id))) return;
	for (const kind of ['mia', 'titulo', 'captura'] as const)
		if (await exists(pictureFile(row.id, kind))) return chooseGameBackdrop(row.id, kind);
}

/** The pictures there are of the game, and which one is its background. */
export async function gamePictures(gameId: number) {
	const shown = await readFile(gameBackdropFile(gameId)).catch(() => null);
	const pictures = await Promise.all(
		PICTURES.map(async (kind) => {
			const file = pictureFile(gameId, kind);
			const [data, info] = await Promise.all([
				readFile(file).catch(() => null),
				stat(file).catch(() => null)
			]);
			return data && info
				? {
						kind,
						url: `/api/juegos/imagen/${gameId}/${kind}?v=${Math.round(info.mtimeMs)}`,
						chosen: Boolean(shown?.equals(data))
					}
				: null;
		})
	);
	return pictures.filter((p) => p !== null);
}

/**
 * The image behind the top of its page: a copy of one of its pictures, so choosing another is
 * copying it here. Shown without smoothing: big pixels, as on the console.
 */
export const gameBackdropFile = (gameId: number) =>
	path.join(dataRoot, 'fondo', `juego-${gameId}.png`);

/** Its address, changed when another is chosen; null if there is none. */
export const gameBackdropUrl = (gameId: number) =>
	stat(gameBackdropFile(gameId)).then(
		(info) => `/api/fondo/juego/${gameId}?v=${Math.round(info.mtimeMs)}`,
		() => null
	);

/** That picture as its background; false if there is no such picture. */
export async function chooseGameBackdrop(gameId: number, kind: Picture) {
	const source = pictureFile(gameId, kind);
	if (!(await exists(source))) return false;
	await writeWhole(gameBackdropFile(gameId), (part) => copyFile(source, part));
	return true;
}

/** Taken while playing: its own picture, and its background from now on. */
export async function saveGameBackdrop(gameId: number, png: Uint8Array) {
	await writeWhole(pictureFile(gameId, 'mia'), (part) => writeFile(part, png));
	await chooseGameBackdrop(gameId, 'mia');
}

/** How many games' boxes are asked libretro for at a time. */
const AT_ONCE = 4;

/** A picture's address, changed with the picture; null if it is not here. */
const coverUrl = (gameId: number) =>
	stat(pictureFile(gameId, 'caratula')).then(
		(info) => `/api/juegos/imagen/${gameId}/caratula?v=${Math.round(info.mtimeMs)}`,
		() => null
	);

/** The first boxes there are of a console's games, up to `most`, without asking libretro. */
export async function firstCovers(system: string, games: Game[], most: number) {
	const rows = await db
		.select({ id: game.id, file: game.file })
		.from(game)
		.where(eq(game.system, system));
	const ids = new Map(rows.map((r) => [r.file, r.id]));
	const found: string[] = [];
	for (const g of games) {
		const id = ids.get(g.file);
		const url = id === undefined ? null : await coverUrl(id);
		if (url) found.push(url);
		if (found.length === most) break;
	}
	return found;
}

/**
 * The boxes of some of a console's games (those of a page, not thousands), by file name, for their
 * tiles: those missing are fetched from libretro first, unless `fetch` is false. Null, libretro has
 * none; not there, it could not be asked.
 */
export async function systemCovers(system: string, games: Game[], fetch = true) {
	const files = games.map((g) => g.file);
	if (!files.length) return {};
	if (fetch)
		await db
			.insert(game)
			.values(files.map((file) => ({ system, file })))
			.onConflictDoNothing();
	const rows = await db
		.select({ id: game.id, file: game.file })
		.from(game)
		.where(and(eq(game.system, system), inArray(game.file, files)));
	const byFile = new Map(games.map((g) => [g.file, g]));
	const wanted = rows.flatMap((r) => {
		const found = byFile.get(r.file);
		return found ? [{ ...found, id: r.id }] : [];
	});
	const covers: Record<string, string | null> = {};
	if (fetch)
		for (let i = 0; i < wanted.length; i += AT_ONCE)
			await Promise.all(
				wanted.slice(i, i + AT_ONCE).map(async (r) => {
					if ((await tryFetch(r, 'caratula')) === false) covers[r.file] = null;
				})
			);
	await Promise.all(
		wanted.map(async (r) => {
			const url = await coverUrl(r.id);
			if (url) covers[r.file] = url;
		})
	);
	return covers;
}
