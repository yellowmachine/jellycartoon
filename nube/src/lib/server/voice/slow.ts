import { AsyncLocalStorage } from 'node:async_hooks';
import type { SlowWhy } from 'comun/voice.ts';
import { WEB_TOOL } from './web-search.ts';

/**
 * «Va a tardar» (#373): a satellite asking for its answer in parts (comun/voice.ts, VOICE_STREAM)
 * is told as soon as the AI starts something slow, and says its phrase meanwhile at once, not only
 * after 3 s. Told through the request's own context, as the meter (openrouter.ts): nothing passed
 * down through the voice's functions.
 */

/** A tool the AI asks for now, with what it gave it. */
export interface Starting {
	name: string;
	args: Record<string, unknown>;
}

/**
 * Why it is slow, or null if it is not: searching the web takes some seconds, and so does «do_now»
 * reading one of the family's sources (it says so with `looks_up`: Pizca writes the order, then
 * the site is read). Both are looking something up. Others to add as the log's rounds show them.
 */
export function slowWhy({ name, args }: Starting): SlowWhy | null {
	if (name === WEB_TOOL) return 'search';
	if (name === 'do_now' && args.looks_up === true) return 'search';
	return null;
}

const told = new AsyncLocalStorage<(why?: SlowWhy) => void>();

/** `run`, with `onSlow` called once at most if it starts something slow, with why. */
export function tellingSlow<T>(onSlow: (why?: SlowWhy) => void, run: () => Promise<T>): Promise<T> {
	let said = false;
	return told.run((why) => {
		if (said) return;
		said = true;
		onSlow(why);
	}, run);
}

/** The tools the AI asks for now: if one is slow, whoever waits is told, and why. */
export function startingTools(calls: Starting[]) {
	const why = calls.map(slowWhy).find((w) => w !== null);
	if (why) told.getStore()?.(why);
}
