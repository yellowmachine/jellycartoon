/**
 * The languages the satellites answer in (#647), Spanish first, and what a satellite says on its
 * own in each: an alarm's notice, and its phrases for when Seilide cannot (fallback.ts in the
 * satellite). Without imports: the satellite's image copies it (with voice.ts).
 */

export const VOICE_LANGUAGES = ['es', 'en', 'fr', 'it'] as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number];

export const isVoiceLanguage = (code: unknown): code is VoiceLanguage =>
	VOICE_LANGUAGES.includes(code as VoiceLanguage);

/** «A y B», each language its own «y». */
const joined = (names: string[], and: string) =>
	names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`;

export interface OwnWords {
	offline: string;
	noCredit: string;
	keyExpired: string;
	noVoice: string;
	/** Its answer did nothing (a question, the time): not «hecho». */
	noVoiceNothingDone: string;
	/** What rings, by its names: «Aviso: la pasta.» */
	ringing: (names: string[]) => string;
	/** A rule's notice, for some people or for all: «Aviso para Ana: …». */
	noticeFor: (names: string[]) => string;
}

export const OWN_WORDS: Record<VoiceLanguage, OwnWords> = {
	es: {
		offline: 'No tengo conexión con Seilide. Prueba dentro de un rato.',
		noCredit:
			'Se ha acabado el crédito de la inteligencia artificial de la familia. Hay que recargarlo en OpenRouter.',
		keyExpired: 'La clave de OpenRouter ha caducado: pon otra en Ajustes',
		noVoice: 'Hecho, pero ahora no puedo hablar.',
		noVoiceNothingDone: 'Ahora no puedo hablar. Prueba dentro de un rato.',
		ringing: (names) => `Aviso: ${names.join(' y ')}.`,
		noticeFor: (names) => (names.length ? `Aviso para ${names.join(' y ')}: ` : 'Aviso: ')
	},
	en: {
		offline: "I can't reach Seilide. Try again in a while.",
		noCredit: "The family's AI credit has run out. It needs topping up on OpenRouter.",
		keyExpired: 'The OpenRouter key has expired: put a new one in Ajustes.',
		noVoice: "Done, but I can't speak right now.",
		noVoiceNothingDone: "I can't speak right now. Try again in a while.",
		ringing: (names) => `Reminder: ${joined(names, 'and')}.`,
		noticeFor: (names) => (names.length ? `Reminder for ${joined(names, 'and')}: ` : 'Reminder: ')
	},
	fr: {
		offline: "Je n'arrive pas à joindre Seilide. Réessaie dans un moment.",
		noCredit:
			"Le crédit d'intelligence artificielle de la famille est épuisé. Il faut le recharger sur OpenRouter.",
		keyExpired: 'La clé OpenRouter a expiré : mets-en une autre dans Ajustes.',
		noVoice: "C'est fait, mais je ne peux pas parler pour l'instant.",
		noVoiceNothingDone: "Je ne peux pas parler pour l'instant. Réessaie dans un moment.",
		ringing: (names) => `Rappel : ${joined(names, 'et')}.`,
		noticeFor: (names) => (names.length ? `Rappel pour ${joined(names, 'et')} : ` : 'Rappel : ')
	},
	it: {
		offline: "Non riesco a collegarmi a Seilide. Riprova tra un po'.",
		noCredit:
			"Il credito dell'intelligenza artificiale della famiglia è finito. Va ricaricato su OpenRouter.",
		keyExpired: "La chiave di OpenRouter è scaduta: mettine un'altra in Ajustes.",
		noVoice: 'Fatto, ma ora non posso parlare.',
		noVoiceNothingDone: "Ora non posso parlare. Riprova tra un po'.",
		ringing: (names) => `Promemoria: ${joined(names, 'e')}.`,
		noticeFor: (names) => (names.length ? `Promemoria per ${joined(names, 'e')}: ` : 'Promemoria: ')
	}
};

/** What it says on its own in `language`; one unknown (an older Seilide's), Spanish. */
export const ownWords = (language: unknown) =>
	OWN_WORDS[isVoiceLanguage(language) ? language : 'es'];
