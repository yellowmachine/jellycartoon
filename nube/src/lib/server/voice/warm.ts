import type { Kitchen } from '#lib/server/fridge.ts';
import { chatWithTools, type Tool, type ToolChatMessage } from '#lib/server/openrouter.ts';

/**
 * The voice's prompt cache, warm before the order comes: at the wake word (the satellite tells it
 * to lower the TV, api/salon/bajar), its last order's beginning (the tools and the instructions,
 * what is cached) asked again for one token, while the order is still being said (two to four
 * seconds). The order then reads it from the cache (about a second less, measured 2026-12-03: 1.94
 * s cold, 0.9 s warm). Only if the cache may have gone: kept an hour, refreshed by each use.
 * What it costs: the write the order would have made anyway; more only on a false wake.
 */

/** Its cache's life (command.ts, `ttl: '1h'`), less a margin: warm enough until then. */
const WARM_FOR_MS = 50 * 60_000;

interface Prefix {
	model: string;
	session: string;
	system: ToolChatMessage;
	tools: Tool[];
	/** When the cache was last written or read with it. */
	at: number;
}

/** By family and place (`satelite:…`): its last order's. */
const prefixes = new Map<string, Prefix>();

const keyOf = (k: Kitchen, place: string) => `${k.familyId}:${place}`;

/** An order's beginning, as it was asked: what a later warming asks again. */
export function rememberPrefix(k: Kitchen, place: string, prefix: Omit<Prefix, 'at'>) {
	prefixes.set(keyOf(k, place), { ...prefix, at: Date.now() });
}

/** At the wake word: its last order's beginning asked again, if it may have gone cold. Never throws. */
export async function warmVoice(k: Kitchen, place: string, apiKey: string | null) {
	const prefix = prefixes.get(keyOf(k, place));
	if (!prefix || !apiKey || Date.now() - prefix.at < WARM_FOR_MS) return;
	prefix.at = Date.now();
	const started = performance.now();
	try {
		const answer = await chatWithTools({
			apiKey,
			label: 'Voz: calentar',
			model: prefix.model,
			session: prefix.session,
			messages: [prefix.system, { role: 'user', content: '.' }],
			tools: prefix.tools,
			think: false,
			maxTokens: 1
		});
		console.info(`[voz] Calentada en ${Math.round(performance.now() - started)} ms`, {
			familyId: k.familyId,
			prompt: answer.usage?.prompt_tokens ?? 0,
			cached: answer.usage?.prompt_tokens_details?.cached_tokens ?? 0
		});
	} catch (err) {
		console.warn(`[voz] No se ha calentado: ${err instanceof Error ? err.message : err}`, {
			familyId: k.familyId
		});
	}
}
