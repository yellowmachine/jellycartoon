import { flushSync } from 'svelte';
import { music } from 'comun/music-player.svelte.ts';
import { asTrack, playable } from '#lib/own-music.ts';
import { HOMES, placeNow, type Home, type HouseOffer } from '#lib/house-queue.ts';

/**
 * «Seguir aquí» (#801) in this browser: what sounds in the house, asked now and then while a page
 * shows it, and the tap that brings it. Here, not in the component: the tap's follow-up goes on
 * though the page changes.
 */

/** With it on the screen, asked again this often: what sounds, and where it is. */
const EVERY_MS = 30_000;
/** Not sounding here by then (no coverage, refused by the browser): the house is left as it is. */
const GIVE_UP_MS = 30_000;

/** Which of those sounding. */
type Source = Pick<HouseOffer, 'home' | 'where'>;

export interface Taken extends Source {
	missing: number;
	/** `waiting`, not yet sounding here; `on`, both; `failed`, the house could not be paused. */
	house: 'waiting' | 'paused' | 'on' | 'failed' | 'silent';
	problem?: string;
}

class HereAgain {
	/** Each house's, as it answers. */
	#found = $state.raw<Record<Home, HouseOffer[]>>({ casa: [], musica: [] });
	readonly offers = $derived(HOMES.flatMap((home) => this.#found[home]));
	/** What was brought, until its notice is closed. */
	taken = $state<Taken | null>(null);
	#askedAt: Record<Home, number> = { casa: 0, musica: 0 };
	#asking = new Set<Home>();
	/** Forgotten meanwhile (something was brought): an answer on its way is not shown. */
	#round = 0;
	#waiting: ReturnType<typeof setInterval> | undefined;

	#forget() {
		this.#round++;
		this.#found = { casa: [], musica: [] };
	}

	async #look(home: Home) {
		// Something sounds here already: it is not asked, nor offered.
		if (document.hidden || music.playing || this.taken?.house === 'waiting') return;
		if (this.#asking.has(home)) return;
		this.#asking.add(home);
		const round = this.#round;
		let found: HouseOffer[] = [];
		const at = Date.now();
		try {
			const res = await fetch(`/api/music/en-casa?casa=${home}`);
			if (res.ok) found = await res.json();
			// Told somewhere in between: half the trip.
			if (round === this.#round) this.#askedAt[home] = (at + Date.now()) / 2;
		} catch {
			// No connection: nothing to go on with.
		} finally {
			this.#asking.delete(home);
		}
		if (round === this.#round) this.#found = { ...this.#found, [home]: found };
	}

	/** While a page shows it; returns how to stop. */
	watch() {
		const look = () => HOMES.forEach((home) => void this.#look(home));
		look();
		const timer = setInterval(look, EVERY_MS);
		document.addEventListener('visibilitychange', look);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', look);
		};
	}

	/** Where it would go on now; null, nothing of it can sound here. */
	#place(o: HouseOffer) {
		return placeNow(o, (Date.now() - this.#askedAt[o.home]) / 1000, (t) => playable(t.mime));
	}

	canTake(o: HouseOffer) {
		return o.radio !== null || o.songs.some((s) => s.track && playable(s.track.mime));
	}

	/** The tap: it sounds here, with nothing asked in between, and then the house pauses. */
	take(o: HouseOffer) {
		const place = o.radio ? null : this.#place(o);
		if (!o.radio && !place) {
			this.#forget();
			void this.#look(o.home);
			return;
		}
		const startSec = place?.startSec ?? 0;
		music.stop();
		music.restore(
			{
				tracks: place?.tracks.map((t) => asTrack(t, t.album)) ?? [],
				index: place?.start ?? 0,
				positionSec: startSec,
				// Already in the order it sounds in the house.
				shuffle: false,
				repeat: o.repeat,
				single: false,
				radio: o.radio?.uuid ?? null,
				podcast: null,
				changedBy: 'casa',
				updatedAt: new Date().toISOString()
			},
			o.radio
		);
		// Loaded where it was (MusicBar), and played in this same tap.
		flushSync();
		music.resume();
		this.#forget();
		const source = { home: o.home, where: o.where };
		this.taken = { ...source, missing: place?.missing ?? 0, house: 'waiting' };
		this.#pauseWhenSounding(source, startSec);
	}

	#pauseWhenSounding(source: Source, startSec: number) {
		clearInterval(this.#waiting);
		const since = Date.now();
		// By what was put on: something else since is not it.
		const [track, radio] = [music.current, music.radio?.uuid];
		const stop = (house: Taken['house']) => {
			clearInterval(this.#waiting);
			if (this.taken) this.taken = { ...this.taken, house };
		};
		this.#waiting = setInterval(() => {
			if (music.current !== track || music.radio?.uuid !== radio) return stop('silent');
			if (music.playing && music.positionSec > startSec + 0.3) {
				clearInterval(this.#waiting);
				return void this.house('pause', source);
			}
			if (Date.now() - since > GIVE_UP_MS) stop('silent');
		}, 250);
	}

	/** The house paused, or on again («Que siga también en casa»). */
	async house(action: 'pause' | 'resume', { home, where }: Source) {
		const res = await fetch('/api/music/en-casa', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ home, where, action })
		}).catch(() => null);
		if (!this.taken) return;
		if (res?.ok) {
			this.taken = { ...this.taken, house: action === 'pause' ? 'paused' : 'on' };
			return;
		}
		const said = (await res?.json().catch(() => null))?.message;
		this.taken = {
			...this.taken,
			house: 'failed',
			problem: typeof said === 'string' ? said : 'No hay conexión'
		};
	}

	close() {
		this.taken = null;
	}
}

export const hereAgain = new HereAgain();
