/**
 * The keys of the old computers' games (Amstrad CPC, ZX Spectrum), on the gamepad: each of its
 * buttons, and its cross, as one of the computer's keys, chosen per game for the whole family
 * (QAOP and space unless changed). The player (emulador.html) presses the key while the button is
 * held, as if typed, by its place on the keyboard (`KeyboardEvent.code`): the emulators read the
 * keyboard by place, not by letter, and so do the games.
 */

/** The gamepad's buttons that can be keys, by their number in the standard gamepad. */
export const KEY_BUTTONS = [
	{ id: 'up', label: 'Arriba', pad: 12 },
	{ id: 'down', label: 'Abajo', pad: 13 },
	{ id: 'left', label: 'Izquierda', pad: 14 },
	{ id: 'right', label: 'Derecha', pad: 15 },
	{ id: 'a', label: 'A', pad: 0 },
	{ id: 'b', label: 'B', pad: 1 },
	{ id: 'x', label: 'X', pad: 2 },
	{ id: 'y', label: 'Y', pad: 3 },
	{ id: 'lb', label: 'LB', pad: 4 },
	{ id: 'rb', label: 'RB', pad: 5 },
	{ id: 'lt', label: 'LT', pad: 6 },
	{ id: 'rt', label: 'RT', pad: 7 },
	{ id: 'select', label: 'Select', pad: 8 },
	{ id: 'start', label: 'Start', pad: 9 }
] as const;

export type KeyButton = (typeof KEY_BUTTONS)[number]['id'];

/** Each button that is a key, to its key's `code`; a button left out does what it did. */
export type GameKeys = Partial<Record<KeyButton, string>>;

/** One of the computer's keys: its place on the keyboard and what it says. */
export type ComputerKey = { code: string; label: string };

const letters = [...'QWERTYUIOPASDFGHJKLZXCVBNM'].map((l) => ({ code: `Key${l}`, label: l }));
const digits = [...'1234567890'].map((d) => ({ code: `Digit${d}`, label: d }));

/** The keys each computer's games are given, as its keyboard has them. */
export const KEYBOARDS: Record<'amstrad' | 'spectrum', ComputerKey[]> = {
	amstrad: [
		...digits,
		...letters,
		{ code: 'Space', label: 'Espacio' },
		{ code: 'Enter', label: 'Intro' },
		{ code: 'ShiftLeft', label: 'Shift' },
		{ code: 'ControlLeft', label: 'Control' },
		{ code: 'Escape', label: 'Esc' },
		{ code: 'ArrowUp', label: '↑' },
		{ code: 'ArrowDown', label: '↓' },
		{ code: 'ArrowLeft', label: '←' },
		{ code: 'ArrowRight', label: '→' }
	],
	spectrum: [
		...digits,
		...letters,
		{ code: 'Space', label: 'Space' },
		{ code: 'Enter', label: 'Enter' },
		{ code: 'ShiftLeft', label: 'Caps Shift' }
	]
};

export type Keyboard = keyof typeof KEYBOARDS;

/** What most games of the time used: Q up, A down, O left, P right and space to fire. */
export const DEFAULT_KEYS: GameKeys = {
	up: 'KeyQ',
	down: 'KeyA',
	left: 'KeyO',
	right: 'KeyP',
	a: 'Space'
};

/** A game's keys: its own, or the usual ones. */
export const keysOr = (own: GameKeys | null | undefined) => own ?? DEFAULT_KEYS;

/** What a key says on that computer, or its code if it has no such key. */
export const keyLabel = (keyboard: Keyboard, code: string) =>
	KEYBOARDS[keyboard].find((k) => k.code === code)?.label ?? code;

/** Whether these are keys of that computer, for the gamepad's buttons, as saved. */
export function isGameKeys(keyboard: Keyboard, value: unknown): value is GameKeys {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const buttons = new Set<string>(KEY_BUTTONS.map((b) => b.id));
	const codes = new Set(KEYBOARDS[keyboard].map((k) => k.code));
	return Object.entries(value).every(
		([button, code]) => buttons.has(button) && typeof code === 'string' && codes.has(code)
	);
}
