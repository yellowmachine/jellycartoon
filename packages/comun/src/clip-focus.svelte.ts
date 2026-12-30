/** The time a card has to keep the focus for its video to start: going past it asks for nothing. */
export const REST_MS = 800;

/**
 * Which card of a list shows its video (#817): the one that has had the focus, or the mouse over
 * it, for a moment. One at a time; none for who asks for less motion.
 */
export class ClipFocus {
	/** The card's key. */
	shown = $state<string | null>(null);
	#timer: ReturnType<typeof setTimeout> | undefined;

	enter(key: string) {
		if (this.shown === key) return;
		this.leave();
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		this.#timer = setTimeout(() => (this.shown = key), REST_MS);
	}

	leave() {
		clearTimeout(this.#timer);
		this.shown = null;
	}

	/** A card's handlers: a finger on it opens the game, and is not a mouse over it. */
	on(key: string) {
		return {
			onfocus: () => this.enter(key),
			onblur: () => this.leave(),
			onpointerenter: (e: PointerEvent) => {
				if (e.pointerType === 'mouse') this.enter(key);
			},
			onpointerleave: (e: PointerEvent) => {
				if (e.pointerType === 'mouse') this.leave();
			}
		};
	}
}
