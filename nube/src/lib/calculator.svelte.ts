/**
 * Dinero's calculator (calc.ts), on or off, with its stack: the same from one of Dinero's tabs to
 * another, and kept in the browser's tab (sessionStorage), so it survives a reload.
 */

import { move, nextId, press, type Calc, type Item, type Key } from './calc.ts';

/** How many steps can be undone. */
const UNDO_LIMIT = 50;

class Calculator {
	on = $state(false);
	keyboard = $state(true);
	stack = $state<Item[]>([]);
	entry = $state('');
	/** The last thing that could not be done (an amount missing, by zero…). */
	error = $state<string | null>(null);
	/** The line just added or pasted, to stand out a moment. */
	flash = $state<number | null>(null);
	/** On taking an amount from the page: underlined with a highlighter, or a bubble by the finger. */
	effect = $state<'bubble' | 'marker'>('marker');
	/**
	 * How the stack was before each change, to undo it («Deshacer», Ctrl+Z). What is being typed is
	 * not a step (⌫ is for that), but it comes back with what was before operating.
	 */
	history = $state<Calc[]>([]);
	/** What the panel takes at the bottom: that room, at the page's end (Dinero's +layout.svelte). */
	panelHeight = $state(0);

	/** Dinero is on the screen (Calculator.svelte): elsewhere, on or not, there is no panel. */
	mounted = $state(false);
	/** Whose it is: on a shared device, the next person starts with their own. */
	#user: string | null = null;

	/** The panel is in sight. */
	get open() {
		return this.on && this.mounted;
	}

	get #storage() {
		return `calculadora:${this.#user}`;
	}

	/** From Dinero's layout, on mounting. */
	load(user: string) {
		if (this.#user === user) return;
		this.#user = user;
		this.on = false;
		this.keyboard = true;
		this.effect = 'marker';
		this.stack = [];
		this.entry = '';
		this.history = [];
		this.error = null;
		try {
			const saved = JSON.parse(sessionStorage.getItem(this.#storage) ?? 'null') as
				(Calc & { on: boolean; keyboard: boolean; effect?: string; history?: Calc[] }) | null;
			if (!saved) return;
			this.on = !!saved.on;
			this.keyboard = saved.keyboard !== false;
			this.stack = Array.isArray(saved.stack) ? saved.stack : [];
			this.entry = typeof saved.entry === 'string' ? saved.entry : '';
			this.effect = saved.effect === 'bubble' ? 'bubble' : 'marker';
			this.history = Array.isArray(saved.history) ? saved.history.slice(-UNDO_LIMIT) : [];
			nextId([...this.stack, ...this.history.flatMap((h) => h.stack)]);
		} catch {
			// Something odd kept: from scratch.
		}
	}

	#save() {
		const kept = {
			on: this.on,
			keyboard: this.keyboard,
			effect: this.effect,
			stack: this.stack,
			entry: this.entry,
			history: this.history
		};
		try {
			sessionStorage.setItem(this.#storage, JSON.stringify(kept));
		} catch {
			// No room or not allowed: it lasts until the page is loaded again.
		}
	}

	#set(calc: Calc) {
		const last = calc.stack.at(-1);
		const changed = last && last.id !== this.stack.at(-1)?.id;
		this.stack = calc.stack;
		this.entry = calc.entry;
		if (changed) this.#flash(last.id);
	}

	/** Before changing the stack: how it was, to come back. */
	#remember() {
		this.history = [
			...this.history.slice(1 - UNDO_LIMIT),
			{ stack: this.stack, entry: this.entry }
		];
	}

	#flash(id: number) {
		this.flash = id;
		setTimeout(() => this.flash === id && (this.flash = null), 900);
	}

	toggle() {
		this.on = !this.on;
		this.error = null;
		this.#save();
	}

	toggleKeyboard() {
		this.keyboard = !this.keyboard;
		this.#save();
	}

	toggleEffect() {
		this.effect = this.effect === 'marker' ? 'bubble' : 'marker';
		this.#save();
	}

	/** An amount touched on the page; `mark`, its highlighter mark, if any. */
	push(cents: number, label: string, mark?: number) {
		this.error = null;
		this.#remember();
		this.#set({
			stack: [
				...this.stack,
				{ id: nextId(this.stack), cents, label, ...(mark === undefined ? {} : { marks: [mark] }) }
			],
			entry: this.entry
		});
		this.#save();
	}

	key(key: Key) {
		const r = press({ stack: this.stack, entry: this.entry }, key);
		if (r.ok) {
			this.error = null;
			if (r.calc.stack !== this.stack) this.#remember();
			this.#set(r.calc);
		} else this.error = r.error;
		this.#save();
	}

	remove(index: number) {
		this.#remember();
		this.stack = this.stack.filter((_, i) => i !== index);
		this.error = null;
		this.#save();
	}

	move(index: number, dir: -1 | 1) {
		const next = move(this.stack, index, dir);
		if (next === this.stack) return;
		this.#remember();
		this.stack = next;
		this.error = null;
		this.#save();
	}

	clear() {
		if (!this.stack.length && !this.entry) return;
		this.#remember();
		this.stack = [];
		this.entry = '';
		this.error = null;
		this.#save();
	}

	/** Back to before the stack's last change. */
	undo() {
		const prev = this.history.at(-1);
		if (!prev) return;
		this.history = this.history.slice(0, -1);
		this.stack = prev.stack;
		this.entry = prev.entry;
		this.error = null;
		const last = prev.stack.at(-1);
		if (last) this.#flash(last.id);
		this.#save();
	}

	/** The one pasted in a field: the last (X). */
	get x() {
		return this.stack.at(-1) ?? null;
	}

	pasted() {
		if (this.x) this.#flash(this.x.id);
	}
}

export const calculator = new Calculator();
