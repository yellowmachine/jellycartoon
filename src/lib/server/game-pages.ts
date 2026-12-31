import { error } from '@sveltejs/kit';
import { coversAnswer } from 'comun/game-list.ts';
import { onceEach, versionsOf } from 'comun/game-versions.ts';
import type { PlayerData } from 'comun/games.ts';
import { secondsToWait } from 'comun/libretro-pictures.ts';
import { clipUrl, hasPlayedClip } from '#lib/server/game-clips.ts';
import { controlsOf } from '#lib/server/game-controls.ts';
import { favoriteFiles, favoriteGames, isFavorite } from '#lib/server/game-favorites.ts';
import { gamepadFor } from '#lib/server/game-gamepads.ts';
import { shaderFor } from '#lib/server/game-shaders.ts';
import { savedFiles, savesOf } from '#lib/server/game-saves.ts';
import { gameTotals } from '#lib/server/game-sessions.ts';
import {
	allGames,
	fetchPictures,
	firstCovers,
	findGame,
	gameBackdropUrl,
	gamePictures,
	gameRow,
	gamesOf,
	lookUpGame,
	SYSTEMS,
	systemCovers,
	type GameRow
} from '#lib/server/games.ts';
import { gamesRoot } from '#lib/server/library/paths.ts';
import { log } from '#lib/server/log.ts';
import { retrodeckEnabled } from '#lib/server/retrodeck.ts';

/**
 * What the games' pages show (#176), in the TV view and in the browser (#405): the same games,
 * saved games and play time, each with its own way of showing them.
 */

/** Tiles in each console's mosaic: 3 × 2. */
const MOSAIC = 6;

/** One per console with games, with its games' boxes already fetched (when they were shown). */
export const consoleCards = async () =>
	Promise.all(
		(gamesRoot ? await allGames() : []).map(async (s) => ({
			id: s.id,
			name: s.name,
			count: onceEach(s.id, s.games).length,
			images: await firstCovers(s.id, s.games, MOSAIC)
		}))
	);

/** The person's favourites as one more card, before the consoles; none without favourites. */
export async function favoritesCard(userId: string) {
	const games = await favoriteGames(userId);
	if (!games.length) return [];
	const images = games.flatMap((g) => g.cover ?? []).slice(0, MOSAIC);
	return [{ id: 'favoritos', name: 'Favoritos', count: games.length, images }];
}

/** A console's games, each once whatever its versions; their boxes, as they are shown (coversOf). */
export async function consolePage(id: string) {
	const system = (await allGames()).find((s) => s.id === id);
	if (!system) error(404, 'No hay juegos de esa consola');
	return {
		name: SYSTEMS[system.id].name,
		games: onceEach(system.id, system.games)
	};
}

/** The same in the house's own pages, with the person's favourites: not for Seilide. */
export async function houseConsolePage(id: string, userId: string) {
	const [page, favorites] = await Promise.all([consolePage(id), favoriteFiles(userId, id)]);
	return { ...page, favorites };
}

/** The boxes of some of a console's games, by file: those missing, fetched from libretro first. */
export async function coversOf(id: string, files: string[]) {
	const asked = new Set(files);
	const games = (await gamesOf(id)).filter((g) => asked.has(g.file));
	const covers = await systemCovers(id, games);
	return coversAnswer(
		games.map((g) => g.file),
		covers,
		secondsToWait()
	);
}

/** Only what the page shows. */
const card = (row: GameRow) => ({
	status: row.status,
	year: row.year,
	developers: row.developers,
	publishers: row.publishers,
	genres: row.genres,
	modes: row.modes,
	composers: row.composers,
	synopsis: row.synopsis,
	candidates: row.candidates
});

export async function foundGame(params: { system: string; file: string }) {
	const game = await findGame(params.system, params.file);
	if (!game) error(404, 'Juego no encontrado');
	return { game, row: await gameRow(game.system, game.file) };
}

/** What the page says at once: which game, and the person's with it. */
export async function gameSummary(params: { system: string; file: string }, userId: string) {
	const { game, row } = await foundGame(params);
	return {
		title: game.title,
		system: SYSTEMS[game.system].name,
		/** The person's saved games of it, to go on from one. */
		saves: await savesOf(userId, row.id),
		/** How long the person has played it, and the last time. */
		played: await gameTotals(userId, row.id),
		...versionsOf(
			game.system,
			await gamesOf(game.system),
			game.file,
			await savedFiles(userId, game.system)
		)
	};
}

/** What may take a while the first time: its pictures, and what it is, each to be awaited. */
export async function gameDetails(params: { system: string; file: string }) {
	const { game, row } = await foundGame(params);
	// libretro's pictures the first time, while the page is already shown.
	const pictures = fetchPictures(row, game).catch((problem) =>
		log.warn('juegos', `No se pudo poner el fondo de «${game.title}»`, {
			gameId: row.id,
			error: problem
		})
	);
	return {
		backdrop: pictures.then(() => gameBackdropUrl(row.id)),
		pictures: pictures.then(() => gamePictures(row.id)),
		// Looked up the first time, while the page is already shown.
		info: row.status
			? card(row)
			: lookUpGame(row, game.title).then(card, (problem) => {
					log.warn('juegos', `No se pudo buscar la ficha de «${game.title}»`, {
						gameId: row.id,
						error: problem
					});
					return null;
				})
	};
}

/** A game's page: what it is, its background and «Jugar». */
export async function gamePage(params: { system: string; file: string }, userId: string) {
	const { game, row } = await foundGame(params);
	const [summary, details, clip, favorite] = await Promise.all([
		gameSummary(params, userId),
		gameDetails(params),
		clipUrl(row.id),
		isFavorite(userId, game)
	]);
	return {
		...summary,
		...details,
		/** Its few seconds of video (#817), if it has them. */
		clip,
		/** For «Favorito»: its row, and whether it is one of the person's. */
		gameId: row.id,
		favorite,
		/** Whether it can also be played in RetroDECK, on the PC with the screen. */
		retrodeck: await retrodeckEnabled()
	};
}

/** What the player needs (GamePlayer.svelte). */
export async function playerPage(
	params: { system: string; file: string },
	userId: string
): Promise<PlayerData> {
	const { game, row } = await foundGame(params);
	const keyboard = SYSTEMS[game.system].keyboard;
	return {
		title: game.title,
		core: SYSTEMS[game.system].core,
		rom: `/api/juegos/${encodeURIComponent(game.system)}/${encodeURIComponent(game.file)}`,
		/** The BIOS it needs (Neo Geo's), from the same folder. */
		bios:
			game.bios &&
			`/api/juegos/${encodeURIComponent(game.system)}/${encodeURIComponent(game.bios)}`,
		/** Its row, for the saved games of its menu. */
		gameId: row.id,
		/** Where a capture of the game goes, as the background of its page. */
		backdrop: `/api/fondo/juego/${row.id}`,
		/** The person's cartridge save of it, on the server. */
		cartridge: `/api/juegos/cartucho/${row.id}`,
		/** The person's buttons for its console. */
		controls: await controlsOf(userId, game.system),
		/** The house's shader for it (/juegos/shaders): its own, and the one it has without it. */
		shader: await shaderFor(game.system, row.id),
		/** An old computer's: the keys the house gave the gamepad for it. */
		...(keyboard ? { keys: { keyboard, own: row.keys ?? null } } : {})
	};
}

/**
 * The same in the house's own pages, with its main gamepad and its video (#817): not for Seilide,
 * which has neither.
 */
export async function housePlayerPage(
	params: { system: string; file: string },
	userId: string
): Promise<PlayerData> {
	const [player, gamepad] = await Promise.all([
		playerPage(params, userId),
		gamepadFor(params.system)
	]);
	const clip = {
		url: `/api/juegos/video/${player.gameId}`,
		played: await hasPlayedClip(player.gameId)
	};
	return { ...player, gamepad, clip };
}
