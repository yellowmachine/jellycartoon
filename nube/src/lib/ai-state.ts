/**
 * The family's AI, as its pages show it (+layout.server.ts, ConIa.svelte): ready; without its
 * OpenRouter key (Ajustes → Conexiones → IA, only who runs the family); or stopped (ai-block.ts:
 * no credit, the key's limit, a key refused), with why.
 */
export type AiState =
	{ status: 'lista' } | { status: 'sin-clave' } | { status: 'parada'; why: string };

/** Where the key is put: Ajustes → Conexiones, only who runs the family sees it. */
export const AI_KEY_PAGE = '/ajustes?seccion=conexiones#ia';

/** Where it is put, said in words (for errors and the voice). */
export const AI_KEY_WORDS = 'Ajustes → Conexiones → IA';

export const aiReady = (ai: AiState | null | undefined) => ai?.status === 'lista';
