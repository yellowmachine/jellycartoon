import { flushSync } from 'svelte';
import { music } from 'comun/music-player.svelte.ts';
import { asTrack, playable } from '#lib/own-music.ts';
import { placeNow, type HouseOffer } from '#lib/house-queue.ts';

/**
 * «Seguir aquí» (#801) in this browser: what sounds in the house, asked now and then while a page
 * shows it, and the tap that brings it. Here, not in the component: the tap's follow-up goes on
 * though the page changes.
 */

/** With it on the screen, asked again this often: what sounds, and where it is. */
const EVERY_MS = 30_000;
/** Not sounding here by then (no coverage, refused by the browser): the house is left as it is. */
const GIVE_UP_MS = 30_000;

export interface Taken {
	where: HouseOffer['where'];
	missing: number;
	/** `waiting`, not yet sounding here; `on`, both; `failed`, the house could not be paused. */
	house: 'waiting' | 'paused' | 'on' | 'failed' | 'silent';
	problem?: string;
}

class HereAgain {
	offers = $state.raw<HouseOffer[]>([]);
	/** What was brought, until its notice is closed. */
	taken = $state<Taken | null>(null);
	#askedAt = 0;
	#asking = false;
	#waiting: ReturnType<typeof setInterval> | undefined;

	async #look() {
		// Something sounds here already: it is not asked, nor offered.
		if (this.#asking || document.hidden || music.playing || this.taken?.house === 'waiting') return;
		this.#asking = true;
		const at = Date.now();
		try {
			const res = await fetch('/api/music/en-casa');
			this.offers = res.ok ? await res.json() : [];
			// Told somewhere in between: half the trip.
			this.#askedAt = (at + Date.now()) / 2;
		} catch {
			this.offers = [];
		} finally {
			this.#asking = false;
		}
	}

	/** While a page shows it; returns how to stop. */
	watch() {
		const look = () => void this.#look();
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
		return placeNow(o, (Date.now() - this.#askedAt) / 1000, (t) => playable(t.mime));
	}

	canTake(o: HouseOffer) {
		return o.radio !== null || o.songs.some((s) => s.track && playable(s.track.mime));
	}

	/** The tap: it sounds here, with nothing asked in between, and then the house pauses. */
	take(o: HouseOffer) {
		const place = o.radio ? null : this.#place(o);
		if (!o.radio && !place) {
			this.offers = [];
			void this.#look();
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
		this.offers = [];
		this.taken = { where: o.where, missing: place?.missing ?? 0, house: 'waiting' };
		this.#pauseWhenSounding(o.where, startSec);
	}

	#pauseWhenSounding(where: HouseOffer['where'], startSec: number) {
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
				return void this.house('pause', where);
			}
			if (Date.now() - since > GIVE_UP_MS) stop('silent');
		}, 250);
	}

	/** The house paused, or on again («Que siga también en casa»). */
	async house(action: 'pause' | 'resume', where: HouseOffer['where']) {
		const res = await fetch('/api/music/en-casa', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ where, action })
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
