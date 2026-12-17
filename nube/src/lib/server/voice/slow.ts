import { AsyncLocalStorage } from 'node:async_hooks';
import { WEB_TOOL } from './web-search.ts';

/**
 * «Va a tardar» (#373): a satellite asking for its answer in parts (comun/voice.ts, VOICE_STREAM)
 * is told as soon as the AI starts something slow, and says its phrase meanwhile at once, not only
 * after 3 s. Told through the request's own context, as the meter (openrouter.ts): nothing passed
 * down through the voice's functions.
 */

/** What takes a while: searching the web, some seconds. Others to add as the log's rounds show them. */
const SLOW_TOOLS = new Set([WEB_TOOL]);

const told = new AsyncLocalStorage<() => void>();

/** `run`, with `onSlow` called once at most if it starts something slow. */
export function tellingSlow<T>(onSlow: () => void, run: () => Promise<T>): Promise<T> {
	let said = false;
	return told.run(() => {
		if (said) return;
		said = true;
		onSlow();
	}, run);
}

/** The tools the AI asks for now: if one is slow, whoever waits is told. */
export function startingTools(names: string[]) {
	if (names.some((name) => SLOW_TOOLS.has(name))) told.getStore()?.();
}
