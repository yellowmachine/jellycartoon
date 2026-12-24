import type { SnapcastState } from 'comun/music.ts';
import { askHouse, HouseProblem } from '#lib/server/house.ts';

/**
 * Altavoces: what the house's speakers (its Snapcast) play, and stop or pause it, from anywhere.
 * Through the house's API (/api/v1/musica/snapcast, as Oración's), in this person's name: the house
 * refuses a child. Another snapserver of the home, through a satellite, is #751.
 */

export type SpeakersNow =
	| { state: SnapcastState }
	/** Why not: no house, it does not answer, or it has no Snapcast. Said for a person. */
	| { problem: string };

type Who = { id: string; email: string };

/** What the speakers play now, as the house tells it; or why not. */
export async function speakersNow(who: Who): Promise<SpeakersNow> {
	try {
		const { ready, state } = await askHouse<{ ready: boolean; state: SnapcastState }>(
			who.id,
			who.email,
			'/musica/snapcast',
			{},
			8_000
		);
		if (!ready) return { problem: 'La casa no tiene Snapcast en marcha' };
		return { state };
	} catch (err) {
		if (!(err instanceof HouseProblem)) throw err;
		return {
			problem:
				err.status === 404 ? 'La casa no sabe decir qué suena: hay que actualizarla' : err.message
		};
	}
}

/** The buttons: each as the house's API takes it. */
export const ORDERS = {
	pause: { action: 'pause', value: true },
	resume: { action: 'pause', value: false },
	next: { action: 'next' },
	stop: { action: 'stop' }
} as const;

export type SpeakersOrder = keyof typeof ORDERS;

export const isSpeakersOrder = (what: unknown): what is SpeakersOrder =>
	typeof what === 'string' && Object.hasOwn(ORDERS, what);

/** A button pressed: null, done; or why not, said for a person. */
export async function controlSpeakers(who: Who, what: SpeakersOrder): Promise<string | null> {
	try {
		await askHouse(who.id, who.email, '/musica/snapcast', {
			method: 'POST',
			body: JSON.stringify(ORDERS[what])
		});
		return null;
	} catch (err) {
		if (!(err instanceof HouseProblem)) throw err;
		return err.message;
	}
}
