import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
	DEFAULT_TONE,
	DEFAULT_VOICES,
	isSatelliteVoice,
	MAX_TONE_CHARS,
	speaks
} from 'comun/ai-voice.ts';
import { isSatelliteLanguage, type SatelliteLanguage } from '#lib/satellite-language.ts';
import { openRouterKey } from '#lib/server/family-settings.ts';
import { withFamily } from '#lib/server/family.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { sayableError } from '#lib/server/openrouter.ts';
import { satelliteSpeech } from '#lib/server/voice/satellite-voice.ts';

/** A phrase, not a speech. */
const MAX_CHARS = 200;

/**
 * «Probar» in Ajustes → Satélites de voz → «Su voz» (#296): that phrase in that voice and tone, as
 * the satellites would say it, before saving them; in `language`'s (#647), Spanish's the only one
 * with a tone. Only its administrator, with the family's key.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
	const admin = await withFamily(locals.user!.id, async (_, m) => m.role === 'admin');
	if (!admin) error(403, 'Solo quien administra la familia');
	const body = await request.json().catch(() => null);
	const text = typeof body?.text === 'string' ? body.text.trim().slice(0, MAX_CHARS) : '';
	if (!text) error(400, 'Falta qué decir');
	const k = await kitchenOf(locals.user!.id);
	const apiKey = await openRouterKey(k);
	if (!apiKey) error(503, 'La familia no tiene clave de inteligencia artificial');
	const language: SatelliteLanguage = isSatelliteLanguage(body.language) ? body.language : 'es';
	const voice = {
		voice:
			isSatelliteVoice(body.voice) && speaks(body.voice, language)
				? body.voice
				: DEFAULT_VOICES[language],
		tone:
			language === 'es'
				? (typeof body.tone === 'string' ? body.tone.trim().slice(0, MAX_TONE_CHARS) : '') ||
					DEFAULT_TONE
				: '',
		fillers: [],
		searching: []
	};
	try {
		return new Response(await satelliteSpeech(k, apiKey, text, { language, voice }), {
			headers: { 'content-type': 'audio/wav' }
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		console.error(`[ajustes] Probar la voz: ${message}`);
		error(503, sayableError(message));
	}
};
