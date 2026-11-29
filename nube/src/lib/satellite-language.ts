/**
 * The languages a satellite is spoken to in, and the one it answers in (#647), chosen for each in
 * Ajustes → Satélites de voz. Spanish by default, as before.
 */

import { VOICE_LANGUAGES, type VoiceLanguage } from 'comun/ai-voice.ts';

/** As comun's, where each voice says which it speaks. */
export const SATELLITE_LANGUAGES = VOICE_LANGUAGES;
export type SatelliteLanguage = VoiceLanguage;

/** What it answers in: one of them, or «como le hablen» (`auto`). */
export type AnswerLanguage = SatelliteLanguage | 'auto';

/** As said in Ajustes, each in its own language. */
export const LANGUAGE_NAMES: Record<SatelliteLanguage, string> = {
	es: 'Español',
	en: 'English',
	fr: 'Français',
	it: 'Italiano'
};

export const isSatelliteLanguage = (code: unknown): code is SatelliteLanguage =>
	SATELLITE_LANGUAGES.includes(code as SatelliteLanguage);

/** Those saved, known and in order; none, Spanish. */
export function heardLanguages(saved: unknown): SatelliteLanguage[] {
	const list = Array.isArray(saved) ? saved : [];
	const known = SATELLITE_LANGUAGES.filter((l) => list.includes(l));
	return known.length ? known : ['es'];
}

/**
 * What it answers in, among those it is spoken to in: with only one, that one («como le hablen»
 * is the same); a language it is not spoken to in, «como le hablen».
 */
export function answerLanguage(saved: unknown, heard: SatelliteLanguage[]): AnswerLanguage {
	if (heard.length === 1) return heard[0];
	return isSatelliteLanguage(saved) && heard.includes(saved) ? saved : 'auto';
}

/**
 * The languages some satellite answers in, Spanish always first (also the Vista's and Seilide's own
 * phrases): each its own, or, «como le hablen», all those it is spoken to in. Each gets its voice.
 */
export function answeredLanguages(
	satellites: { languages: SatelliteLanguage[]; answerLanguage: AnswerLanguage }[]
): SatelliteLanguage[] {
	const used = new Set<SatelliteLanguage>(['es']);
	for (const s of satellites)
		for (const l of s.answerLanguage === 'auto' ? s.languages : [s.answerLanguage]) used.add(l);
	return SATELLITE_LANGUAGES.filter((l) => used.has(l));
}

/**
 * What it says on its own (an alarm's notice, a rule's or a plug's, its phrases for when Seilide
 * cannot) in: the one it answers in; «como le hablen», the first it is spoken to in (Spanish, if
 * it is one), as these are not said after an order.
 */
export const ownLanguage = (
	heard: SatelliteLanguage[],
	answer: AnswerLanguage
): SatelliteLanguage => (answer === 'auto' ? heard[0]! : answer);

/**
 * The language to hear in: the only one it is spoken to in, which hears best; with several,
 * none, for the speech to text to find out (a short order may come out in the wrong one).
 */
export const hearingLanguage = (heard: SatelliteLanguage[]): SatelliteLanguage | null =>
	heard.length === 1 ? heard[0] : null;

/**
 * For the AI's instructions, which are in Spanish: «… en español». Spanish says it as before, so
 * the phone's and the car's are the same text, cached as they were.
 */
export function saidIn(language: AnswerLanguage) {
	switch (language) {
		case 'es':
			return 'en español';
		case 'en':
			return 'en inglés (in English), aunque te hablen en otro idioma';
		case 'fr':
			return 'en francés (en français), aunque te hablen en otro idioma';
		case 'it':
			return 'en italiano (in italiano), aunque te hablen en otro idioma';
		case 'auto':
			return 'en el idioma en que te hablen (español, inglés, francés o italiano)';
	}
}

/**
 * Said with each order, just before it (#647), in its own language too: in the instructions alone,
 * among so much Spanish, the voice model answered an order said in Spanish in Spanish. None in
 * Spanish, as before.
 */
export function languageLine(language: AnswerLanguage) {
	switch (language) {
		case 'es':
			return null;
		case 'en':
			return '[Contesta en inglés, aunque te hablen en español u otro idioma: el texto de «answer», en inglés. Answer in English.]';
		case 'fr':
			return '[Contesta en francés, aunque te hablen en español u otro idioma: el texto de «answer», en francés. Réponds en français.]';
		case 'it':
			return '[Contesta en italiano, aunque te hablen en español u otro idioma: el texto de «answer», en italiano. Rispondi in italiano.]';
		case 'auto':
			return '[El idioma de tu respuesta es el de esta orden: si está dicha en inglés, contesta en inglés; si en francés, en francés; si en italiano, en italiano; si en español, en español. If this order is in English, answer in English. Si cette demande est en français, réponds en français. Se questa richiesta è in italiano, rispondi in italiano.]';
	}
}

/**
 * A tool of the voice's, also saying the language of what it says (`answer_language`, «como le
 * hablen»): the satellite says it in that language's voice. Among those it is spoken to in.
 */
export function withAnswerLanguage<T extends { function: { parameters: Record<string, unknown> } }>(
	tool: T,
	heard: SatelliteLanguage[]
): T {
	const parameters = tool.function.parameters;
	return {
		...tool,
		function: {
			...tool.function,
			parameters: {
				...parameters,
				properties: {
					...(parameters.properties as object),
					answer_language: {
						type: 'string',
						enum: heard,
						description: `El idioma de tu respuesta (${heard.map((l) => `«${l}», ${LANGUAGE_NAMES[l]}`).join('; ')}).`
					}
				},
				required: [...((parameters.required as string[] | undefined) ?? []), 'answer_language']
			}
		}
	};
}
