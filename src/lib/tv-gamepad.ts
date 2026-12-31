import { firstGamepad, stickDirections } from 'comun/gamepad.ts';

/**
 * The gamepad as the remote in the TV view (#176): its cross or left stick move between what can
 * be chosen, A is OK, B is Back, Start is Home and Select the microphone. Chromium's spatial
 * navigation only follows real arrow keys, so moving is done here, the same way: to the nearest
 * thing in that direction.
 */

export type Direction = 'up' | 'down' | 'left' | 'right';
export type Press = Direction | 'ok' | 'back' | 'home' | 'mic';

const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** What can get the focus and is on the screen. */
function candidates() {
	return [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
		if (el.closest('[inert], [aria-hidden="true"]')) return false;
		const r = el.getBoundingClientRect();
		return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
	});
}

/**
 * The focus to the nearest thing in that direction: ahead of the current one, and as little to its
 * side as possible (counted three times what is ahead, so a row or column is kept). To its side is
 * how far apart they are, none if they share a row or column, or the small bin in the corner under
 * a saved game's picture would lose to the next row's picture. With nothing focused, the page's
 * first.
 */
export function moveFocus(direction: Direction) {
	const all = candidates();
	const current = document.activeElement as HTMLElement | null;
	if (!current || current === document.body || !all.includes(current)) {
		(document.querySelector<HTMLElement>('[data-focus]') ?? all[0])?.focus();
		return;
	}
	const from = current.getBoundingClientRect();
	const cx = from.left + from.width / 2;
	const cy = from.top + from.height / 2;
	let best: HTMLElement | null = null;
	let bestScore = Infinity;
	for (const el of all) {
		if (el === current || el.contains(current) || current.contains(el)) continue;
		const r = el.getBoundingClientRect();
		const across = direction === 'left' || direction === 'right';
		const ahead =
			direction === 'right'
				? r.left - from.right
				: direction === 'left'
					? from.left - r.right
					: direction === 'down'
						? r.top - from.bottom
						: from.top - r.bottom;
		// Overlapping a little still counts as ahead; behind does not.
		if (ahead < -4) continue;
		const aside = across
			? Math.max(r.top - from.bottom, from.top - r.bottom, 0)
			: Math.max(r.left - from.right, from.left - r.right, 0);
		// Between those sharing a row or column, and as far ahead, the one most in line.
		const offCentre = across
			? Math.abs(r.top + r.height / 2 - cy)
			: Math.abs(r.left + r.width / 2 - cx);
		const score = Math.max(ahead, 0) + aside * 3 + offCentre * 0.01;
		if (score < bestScore) {
			bestScore = score;
			best = el;
		}
	}
	best?.focus();
}

/** Up or down held this long goes through a long list faster, */
export const FAST_AFTER_MS = 3000;
/** these rows at each step. */
const FAST_ROWS = 3;

/**
 * The place `rows` below (above, if negative) `index` in a grid of `count`, in its column or the
 * nearest there is; stopping at the first and last rows. Null when already there.
 */
export function rowsAway(index: number, count: number, columns: number, rows: number) {
	const row = Math.floor(index / columns);
	const last = Math.floor((count - 1) / columns);
	const to = Math.min(Math.max(row + rows, 0), last);
	return to === row ? null : Math.min(to * columns + (index % columns), count - 1);
}

/**
 * The focus several rows up or down, in a grid marked with `data-tv-fast` whose children are its
 * cards. False if it is not in one or there are no more rows: then it moves as always.
 */
export function jumpRows(direction: 'up' | 'down') {
	const current = document.activeElement;
	const grid = current?.closest('[data-tv-fast]');
	if (!current || !grid) return false;
	const cards = [...grid.children] as HTMLElement[];
	const index = cards.indexOf(current as HTMLElement);
	if (index < 0) return false;
	const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
	const to = rowsAway(index, cards.length, columns, direction === 'up' ? -FAST_ROWS : FAST_ROWS);
	if (to === null) return false;
	cards[to].focus({ preventScroll: true });
	return true;
}

/** The standard mapping's buttons (https://w3c.github.io/gamepad/#remapping). */
const BUTTONS: [number, Press][] = [
	[12, 'up'],
	[13, 'down'],
	[14, 'left'],
	[15, 'right'],
	[0, 'ok'],
	[1, 'back'],
	[9, 'home'],
	[8, 'mic']
];
/** The left stick past this far is a direction too. */
const STICK = 0.6;
/** Held, a direction repeats: after this long, and then this often. */
const FIRST_REPEAT_MS = 400;
const REPEAT_MS = 130;

/**
 * Watches the first gamepad and calls `press` for each press, repeating held directions, with how
 * long it has been held. The browser shows a gamepad only after one of its buttons is pressed.
 * Returns how to stop.
 */
export function watchGamepad(press: (what: Press, heldMs: number) => void) {
	// What was held at the last look: the start counts as held, so a button still down from the
	// game just left does not press anything here.
	let held: Set<Press> | null = null;
	const next = new Map<Press, number>();
	const start = new Map<Press, number>();
	const stick = stickDirections(STICK);
	let frame = requestAnimationFrame(function poll(now) {
		// Chromium gives the gamepad to a page that is only behind another window too: with Steam's
		// Big Picture in front, its cross moved this page as well. Only with the focus, then, and
		// on getting it back what is held does not press anything, as at the start.
		if (!document.hasFocus()) {
			held = null;
			frame = requestAnimationFrame(poll);
			return;
		}
		const pad = firstGamepad();
		const down = new Set<Press>();
		if (pad) {
			for (const [i, what] of BUTTONS) if (pad.buttons[i]?.pressed) down.add(what);
			for (const direction of stick(pad)) down.add(direction);
		}
		for (const what of down) {
			if (!held) break;
			const isDirection = what === 'up' || what === 'down' || what === 'left' || what === 'right';
			if (!held.has(what)) {
				start.set(what, now);
				next.set(what, now + FIRST_REPEAT_MS);
				press(what, 0);
			} else if (isDirection && now >= (next.get(what) ?? Infinity)) {
				next.set(what, now + REPEAT_MS);
				press(what, now - (start.get(what) ?? now));
			}
		}
		held = down;
		frame = requestAnimationFrame(poll);
	});
	return () => cancelAnimationFrame(frame);
}
