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
	#mouse: boolean;

	/**
	 * `mouse` false, only the focus counts: in the TV view the list moves under a pointer left
	 * still, and the card that ends up below it took the video from the one with the focus.
	 */
	constructor({ mouse = true }: { mouse?: boolean } = {}) {
		this.#mouse = mouse;
	}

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
				if (this.#mouse && e.pointerType === 'mouse') this.enter(key);
			},
			onpointerleave: (e: PointerEvent) => {
				if (this.#mouse && e.pointerType === 'mouse') this.leave();
			}
		};
	}
}
