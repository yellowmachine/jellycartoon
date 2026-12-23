import type { ConsoleGame } from 'comun/games.ts';
import {
	COVERS_AT_ONCE,
	gamesFor,
	lettersOf,
	PAGE,
	type CoversAnswer,
	type GameQuery
} from 'comun/game-list.ts';

/**
 * How many games were shown of each list looked at, in this browser: back from a game, as many
 * again, so the page can go back to where it was.
 */
const shownBefore = new Map<string, number>();

/**
 * A console's games as they are looked at, in the browser and in the TV view: by letter or search,
 * a page more each time its end is near, and the boxes only of those shown.
 */
export class GameBrowser {
	#system: () => string;
	#games: () => ConsoleGame[];
	/** The letter or the search now. */
	query = $state<GameQuery>({ letter: null, search: '' });
	/** The boxes known so far, by file; null, libretro has none. */
	covers = $state<Record<string, string | null>>({});
	/** Some boxes could not be asked for: the house or libretro did not answer. */
	failed = $state(false);
	/** When those that wait for GitHub (its rate limit) are asked for again; null, none does. */
	resumesAt = $state<Date | null>(null);

	/** Whether there are enough games for letters and a search. */
	long = $derived.by(() => this.#games().length > PAGE);
	letters = $derived.by(() => (this.long ? lettersOf(this.#games()) : []));
	found = $derived.by(() => gamesFor(this.#games(), this.query));
	#key = $derived.by(() => `${this.#system()}|${this.query.letter ?? ''}|${this.query.search}`);
	#more = $state<{ key: string; count: number } | null>(null);
	#count = $derived.by(() =>
		this.#more?.key === this.#key ? this.#more.count : (shownBefore.get(this.#key) ?? PAGE)
	);
	shown = $derived.by(() => this.found.slice(0, this.#count));
	/** How the boxes of the games shown are going: looked at, and found. */
	progress = $derived.by(() => {
		const known = this.shown.filter((g) => this.covers[g.file] !== undefined);
		return {
			done: known.length,
			found: known.filter((g) => this.covers[g.file]).length,
			of: this.shown.length
		};
	});

	constructor(system: () => string, games: () => ConsoleGame[], query: GameQuery) {
		this.#system = system;
		this.#games = games;
		this.query = query;
	}

	/** The element after the last game: near the screen, a page more. Made again for each page. */
	atEnd = (end: HTMLElement) => {
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((e) => e.isIntersecting)) return;
				const count = this.#count + PAGE;
				shownBefore.set(this.#key, count);
				this.#more = { key: this.#key, count };
			},
			{ rootMargin: '800px' }
		);
		observer.observe(end);
		return () => observer.disconnect();
	};

	#asked = new Set<string>();
	#queue: string[] = [];
	#asking = false;
	/** The boxes GitHub asked to wait for, and what asks for them again. */
	#waiting = new Set<string>();
	#resume: ReturnType<typeof setTimeout> | undefined;
	#last: { system: string; files: string[] } = { system: '', files: [] };

	/**
	 * The boxes of the games shown now that were not asked for yet, a few at a time: the first time,
	 * the server asks libretro for each. Called again with others, those left are not asked for.
	 */
	async askCovers(system: string, files: string[]) {
		this.#last = { system, files };
		this.#queue = files.filter((f) => !this.#asked.has(f));
		if (this.#asking) return;
		this.#asking = true;
		while (this.#queue.length) {
			const some = this.#queue.splice(0, COVERS_AT_ONCE);
			for (const f of some) this.#asked.add(f);
			const res = await fetch(`/api/juegos/caratulas/${encodeURIComponent(system)}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ files: some })
			}).catch(() => null);
			// Without them, their icon; the rest neither, until the page is opened again.
			const answer: CoversAnswer | null = res?.ok ? await res.json().catch(() => null) : null;
			if (!answer) {
				this.failed = true;
				break;
			}
			const missing = some.filter((f) => answer.covers[f] === undefined);
			// The rest is still asked for: the house has some already, and does not ask GitHub.
			if (missing.length && answer.retryAfter) this.#wait(missing, answer.retryAfter);
			else if (missing.length) this.failed = true;
			Object.assign(this.covers, answer.covers);
		}
		this.#asking = false;
	}

	#wait(files: string[], seconds: number) {
		for (const f of files) this.#waiting.add(f);
		// A little later than it says, for the clocks.
		const ms = (seconds + 5) * 1000;
		this.resumesAt = new Date(Date.now() + ms);
		clearTimeout(this.#resume);
		this.#resume = setTimeout(() => {
			for (const f of this.#waiting) this.#asked.delete(f);
			this.#waiting.clear();
			this.resumesAt = null;
			void this.askCovers(this.#last.system, this.#last.files);
		}, ms);
	}

	/** Its address was known, but the picture did not come (Seilide's own games): its icon. */
	noPicture(file: string) {
		delete this.covers[file];
		this.failed = true;
	}

	/** The page is left: no more boxes. */
	stop() {
		clearTimeout(this.#resume);
		this.#queue = [];
	}
}
