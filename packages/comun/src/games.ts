import type { GameKeys, Keyboard } from 'comun/game-keys.ts';
import type { Shader } from 'comun/game-shaders.ts';

/** What the games' pages get (#176, #405), from the house itself or, in Seilide, through it. */

export interface ConsoleCard {
	id: string;
	name: string;
	count: number;
	images: string[];
}

export interface ConsoleGame {
	/** Of its versions, the one it opens (game-versions.ts). */
	file: string;
	title: string;
	/** Its publisher, when another game has the same title. */
	detail?: string;
}

/** Another version of a game: another copy, language, disk… */
export interface GameVersion {
	file: string;
	/** What it is, in plain words. */
	label: string;
	/** Its file's name, which tells apart those with the same words. */
	name: string;
	/** The person has saved games of it. */
	saves: boolean;
}

export interface GameSave {
	id: number;
	createdAt: string;
	picture: string | null;
}

export interface GameInfo {
	status: string | null;
	year: number | null;
	developers: string[];
	genres: string[];
	modes: string[];
	composers: string[];
	synopsis: string | null;
}

export interface GameSummary {
	title: string;
	system: string;
	saves: GameSave[];
	played: { seconds: number; last: string | null };
	/** What this version is, if there are others; not there from a house before 2.255.0. */
	version?: string | null;
	versions?: GameVersion[];
}

/** What the player needs (GamePlayer.svelte). */
export interface PlayerData {
	title: string;
	core: string;
	rom: string;
	bios: string | null | undefined;
	gameId: number;
	backdrop: string;
	cartridge: string;
	controls: unknown;
	shader: { own: Shader | null; inherited: Shader };
	/**
	 * The house's main gamepad for its console (gamepadKey): player 1 once it presses anything. Only
	 * in the house's own pages: not there in Seilide.
	 */
	gamepad?: string | null;
	/**
	 * Where a few seconds of it being played go, as its video (#817), and whether it has them
	 * already. Only in the house's own pages: not there in Seilide.
	 */
	clip?: { url: string; played: boolean };
	/**
	 * An old computer's game (Amstrad, Spectrum): its keyboard, and the keys the family gave the
	 * gamepad's buttons for it (null, the usual ones). Not there for the consoles.
	 */
	keys?: { keyboard: Keyboard; own: GameKeys | null };
	/**
	 * Where its saved games, sessions and shader are asked for: `/api/juegos` (the house's) by
	 * default; Seilide's own games, from the family's bucket (#564), at `/api/juegos/propios`.
	 */
	api?: string;
}

/** What the player needs from the app's router, which a shared component cannot import. */
export interface PlayerNavigation {
	beforeNavigate(
		callback: (nav: {
			type: string;
			delta?: number;
			to: { url: URL } | null;
			cancel(): void;
		}) => void
	): void;
	goto(url: URL): Promise<void>;
	pushState(url: string, state: never): void;
}
