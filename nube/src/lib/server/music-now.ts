import type { QueueSave } from 'comun/music.ts';

/**
 * What each person's player last saved (#700), here in memory, not in the database: a rule only
 * wants what sounded a moment ago («cuando llegue a casa, sigue con mi música en casa»), and a
 * restart forgets nothing it needs. With it, the session that saved it and its email, to ask the
 * house in their name.
 */
interface Left {
	queue: QueueSave;
	at: number;
	session: string;
	email: string;
}

const left = new Map<string, Left>();
/** Whose queue went on in the house, from which session: its next save is told to stop. */
const handedOver = new Map<string, string>();

/** A queue saved counts as sounding now this long after (the player saves every 15 s). */
export const SOUNDING_MS = 2 * 60_000;

export function rememberQueue(userId: string, email: string, session: string, queue: QueueSave) {
	left.set(userId, { queue, at: Date.now(), session, email });
}

/** What sounded on their player a moment ago, if it still did then; null otherwise. */
export function soundingQueue(userId: string, now = Date.now()) {
	const l = left.get(userId);
	return l && l.queue.playing === true && now - l.at <= SOUNDING_MS ? l : null;
}

/** It goes on in the house: that session's player is told so at its next save. */
export function handOver(userId: string, session: string) {
	handedOver.set(userId, session);
	left.delete(userId);
}

/** Whether this save's player has to stop because it goes on in the house: told once. */
export function takeHandOver(userId: string, session: string) {
	if (handedOver.get(userId) !== session) return false;
	handedOver.delete(userId);
	return true;
}
