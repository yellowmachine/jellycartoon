/**
 * What Preguntar is doing while it answers (#711): «Pensando…», «Leyendo Deseos…», «Consultando
 * ProtonDB (2)…», sent live to whoever asked (/api/preguntar/progreso, SSE). Only in memory: Seilide
 * is one process, and a line nobody watches is worth nothing a moment later. By who asks and an id
 * their page makes for each question; the last line kept, for a page that subscribes late.
 */

export type Progress = (line: string) => void;

/** The id a page makes for a question: a UUID, or something as plain. */
export const PROGRESS_ID = /^[A-Za-z0-9-]{8,64}$/;
/** A question's line forgotten after this, if it never ended (its page gone mid-answer). */
const KEPT_MS = 10 * 60_000;

const listeners = new Map<string, Set<Progress>>();
const last = new Map<string, { line: string; at: number }>();
const keyOf = (userId: string, id: string) => `${userId}:${id}`;

/** How a question's answer tells where it is; without a good id, nothing. */
export function progressOf(userId: string, id: string | null): Progress {
	if (!id || !PROGRESS_ID.test(id)) return () => {};
	const key = keyOf(userId, id);
	return (line) => {
		const now = Date.now();
		for (const [k, v] of last) if (now - v.at > KEPT_MS) last.delete(k);
		last.set(key, { line, at: now });
		for (const listener of listeners.get(key) ?? []) listener(line);
	};
}

/** The question answered: its line, gone. */
export function endProgress(userId: string, id: string | null) {
	if (id) last.delete(keyOf(userId, id));
}

/** Its lines, as they come (the last one at once, if any); stop with what it returns. */
export function watchProgress(userId: string, id: string, listener: Progress) {
	const key = keyOf(userId, id);
	const set = listeners.get(key) ?? new Set<Progress>();
	set.add(listener);
	listeners.set(key, set);
	const was = last.get(key);
	if (was) listener(was.line);
	return () => {
		set.delete(listener);
		if (!set.size) listeners.delete(key);
	};
}
