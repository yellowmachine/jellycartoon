import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { withChime } from 'comun/chime.ts';
import { openRouterKey } from '#lib/server/family-settings.ts';
import { creditProblem } from '#lib/server/ai-block.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { sayableError } from '#lib/server/openrouter.ts';
import { languagesOf, satelliteRequest } from '#lib/server/satellites.ts';
import { isSatelliteLanguage } from '#lib/satellite-language.ts';
import {
	fillerSpeech,
	languageToSay,
	lastAnsweredIn,
	satelliteSpeech
} from '#lib/server/voice/satellite-voice.ts';

/**
 * An answer is a sentence or three; one of the «Modelo para conversar» (converse.ts), a few more:
 * on 2026-11-02 one about Dennett went past the 1000 there were, and was not said.
 */
const MAX_CHARS = 2500;

/**
 * An answer read aloud for a satellite of Seilide's (#296), the house's path (its
 * /api/voice/speak): as a WAV, in the family's voice (Ajustes → Familia, satellite-voice.ts), with
 * its key; with `chime`, a timer's «din-don» before it; with `keep`, one the satellite keeps (its
 * greeting, its own words), written back first and recorded again if said twice. With `filler` instead of `text`, one of the
 * phrases said while the AI thinks (with `why: "search"`, one of those for searching), if it is
 * already recorded; nothing (204) if not. Each in its
 * language's voice (#647): an answer, in the one it was given in; the satellite's own words (an
 * alarm's, its phrases for when Seilide cannot), in the `language` it says (none, Spanish); the
 * phrases, in the language it answers in, or,
 * «como le hablen», in that of its last answer. Without credit, a 402: the satellite says its own
 * phrase for it.
 */
export const POST: RequestHandler = async ({ request }) => {
	const { k, satellite } = await satelliteRequest(request);
	const body = await request.json().catch(() => null);
	const text = typeof body?.text === 'string' ? body.text.trim() : '';
	if (!body?.filler && !text) error(400, 'Falta el texto');
	if (text.length > MAX_CHARS) error(413, 'Demasiado largo');
	const apiKey = await openRouterKey(k);
	if (!apiKey) error(503, 'La familia no tiene clave de IA: ponla en Ajustes de Seilide');
	try {
		const started = performance.now();
		const wav = body.filler
			? await fillerSpeech(
					k,
					apiKey,
					await fillerLanguage(k, satellite.id),
					body.why === 'search' ? 'search' : undefined
				)
			: await satelliteSpeech(k, apiKey, text, {
					language: languageToSay(
						satellite.id,
						text,
						isSatelliteLanguage(body.language) ? body.language : 'es'
					),
					keep: body.keep === true
				});
		// The phrases are kept: only the answers are worth timing.
		if (!body.filler)
			console.info(
				`[voz] Dicho en ${Math.round(performance.now() - started)} ms (${text.length} letras)`,
				{ familyId: k.familyId }
			);
		if (!wav) return new Response(null, { status: 204 });
		return new Response(body.chime === true ? withChime(wav) : wav, {
			headers: { 'content-type': 'audio/wav' }
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		console.error(`[voz] Al decirlo: ${message}`, { familyId: k.familyId });
		error(creditProblem(message) ? 402 : 503, sayableError(message));
	}
};

/** The phrases while it thinks: in the language it answers in; «como le hablen», its last answer's. */
async function fillerLanguage(k: Kitchen, id: string) {
	const { heard, answer } = await languagesOf(k, id);
	return answer === 'auto' ? (lastAnsweredIn(id) ?? heard[0]!) : answer;
}
