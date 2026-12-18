/**
 * The AI voice of the satellites (#223): Gemini's Kore through OpenRouter, chosen by ear on
 * 2026-10-27, and how it says things unless told otherwise; and the phrases said while the AI
 * thinks. The house's (its ai-voice.ts, also the DJ's) and Seilide's (#296), for the satellites it
 * serves.
 */
export const AI_VOICE = { model: 'google/gemini-3.8-flash-tts', voice: 'Kore' };

export const DEFAULT_TONE =
	'Mujer joven argentina, acento rioplatense de Buenos Aires. Cercana y natural, como una asistente de casa que se pone a hacer lo que le piden. Corto, sin exagerar.';

/**
 * Gemini's voices that can be chosen in Seilide (Ajustes → Familia), Kore first: a few, each with
 * how it sounds, as Google describes them (https://ai.google.dev/gemini-api/docs/speech-generation).
 */
export const AI_VOICES = [
	{ id: 'Kore', label: 'Kore (firme)' },
	{ id: 'Leda', label: 'Leda (juvenil)' },
	{ id: 'Aoede', label: 'Aoede (ligera)' },
	{ id: 'Puck', label: 'Puck (animado)' },
	{ id: 'Charon', label: 'Charon (informativo)' },
	{ id: 'Fenrir', label: 'Fenrir (con energía)' }
] as const;

export const isAiVoice = (value: unknown): value is (typeof AI_VOICES)[number]['id'] =>
	AI_VOICES.some((v) => v.id === value);

/** Gemini's lighter speech model: the same voices, faster (1.8 s against 2.5, 2026-10-31). */
const GEMINI_LITE = 'google/gemini-3.8-flash-lite-tts';

/** The languages the satellites answer in (#647, nube's satellite-language.ts), Spanish first. */
import { VOICE_LANGUAGES, type VoiceLanguage } from './own-words.ts';
export { VOICE_LANGUAGES, type VoiceLanguage };
const ALL: readonly VoiceLanguage[] = VOICE_LANGUAGES;

/** A voice of Microsoft's (MAI), each in its own language and accent. */
const mai = (id: string, voice: string, label: string, language: VoiceLanguage) => ({
	id,
	model: 'microsoft/mai-voice-2.1-flash',
	voice: `${voice}:MAI-Voice-2.1-Flash`,
	label: `${label} · Microsoft`,
	tone: false,
	fast: true,
	per100: 0.08,
	languages: [language] as readonly VoiceLanguage[]
});

/**
 * The voices Seilide's satellites can speak with (Ajustes → Satélites de voz, #347): through
 * OpenRouter's /audio/speech, with the family's key, each by its model. Gemini's, by their name, as
 * saved before (Kore, the default); the others, chosen by ear on 2026-10-31, faster, and by their
 * provider (`eleven:jessica`). `tone`: whether it takes «Cómo habla» (only Gemini's, as far as is
 * known). `fast`: an answer said in under a second or so, measured that day (in Spanish; MAI's
 * others are the same model). `languages`: those it speaks well, offered for them: ElevenLabs',
 * Grok's and Gemini's speak them all; Microsoft's, one each (their names on OpenRouter, 2026-11-28).
 * `per100`: what 100 answers cost, in dollars, of about 53 letters each (the average of the 28
 * measured), at OpenRouter's prices that day: 15 $ per million letters MAI and Grok, 40
 * ElevenLabs; Gemini Flash-Lite 6 $ per million audio tokens, some 4 s each.
 */
export const SATELLITE_VOICES = [
	{
		id: 'eleven:jessica',
		model: 'elevenlabs/eleven-flash-v2.5',
		voice: 'jessica',
		label: 'Jessica · ElevenLabs',
		tone: false,
		fast: true,
		per100: 0.21,
		languages: ALL
	},
	{
		id: 'eleven-v3:sarah',
		model: 'elevenlabs/eleven-v3-conversational',
		voice: 'sarah',
		label: 'Sarah · ElevenLabs v3',
		tone: false,
		fast: true,
		per100: 0.21,
		languages: ALL
	},
	{
		id: 'grok:eve',
		model: 'x-ai/grok-voice-tts-1.0',
		voice: 'eve',
		label: 'Eve · Grok',
		tone: false,
		fast: true,
		per100: 0.08,
		languages: ALL
	},
	{
		id: 'grok:ara',
		model: 'x-ai/grok-voice-tts-1.0',
		voice: 'ara',
		label: 'Ara · Grok',
		tone: false,
		fast: true,
		per100: 0.08,
		languages: ALL
	},
	mai('mai:marta', 'es-ES-Marta', 'Marta (España)', 'es'),
	mai('mai:valeria', 'es-MX-Valeria', 'Valeria (México)', 'es'),
	mai('mai:en-olivia', 'en-US-Olivia', 'Olivia (EE. UU.)', 'en'),
	mai('mai:en-emily', 'en-GB-Emily', 'Emily (Reino Unido)', 'en'),
	mai('mai:en-ethan', 'en-US-Ethan', 'Ethan (EE. UU.)', 'en'),
	mai('mai:fr-soleil', 'fr-FR-Soleil', 'Soleil (Francia)', 'fr'),
	mai('mai:fr-harper', 'fr-FR-Harper', 'Harper (Francia)', 'fr'),
	mai('mai:fr-marc', 'fr-FR-Marc', 'Marc (Francia)', 'fr'),
	mai('mai:it-rosa', 'it-IT-Rosa', 'Rosa (Italia)', 'it'),
	mai('mai:it-harper', 'it-IT-Harper', 'Harper (Italia)', 'it'),
	mai('mai:it-luca', 'it-IT-Luca', 'Luca (Italia)', 'it'),
	...AI_VOICES.map((v) => ({
		id: v.id,
		model: GEMINI_LITE,
		voice: v.id,
		label: v.label,
		tone: true,
		fast: false,
		per100: 0.07,
		languages: ALL
	}))
] as const satisfies readonly {
	id: string;
	model: string;
	voice: string;
	label: string;
	tone: boolean;
	fast: boolean;
	per100: number;
	languages: readonly VoiceLanguage[];
}[];

export type SatelliteVoiceId = (typeof SATELLITE_VOICES)[number]['id'];

export const isSatelliteVoice = (value: unknown): value is SatelliteVoiceId =>
	SATELLITE_VOICES.some((v) => v.id === value);

/** Those offered for answering in `language`: the fast ones first, as listed. */
export const voicesFor = (language: VoiceLanguage) =>
	SATELLITE_VOICES.filter((v) => (v.languages as readonly VoiceLanguage[]).includes(language));

/** Whether `id` speaks `language` well. */
export const speaks = (id: string, language: VoiceLanguage) =>
	voicesFor(language).some((v) => v.id === id);

/**
 * Each language's voice until the family chooses one: Spanish's as always (Kore); the others, a
 * fast one of their own (Gemini's speak them, but take a second or two more).
 */
export const DEFAULT_VOICES: Record<VoiceLanguage, SatelliteVoiceId> = {
	es: 'Kore',
	en: 'mai:en-olivia',
	fr: 'mai:fr-soleil',
	it: 'mai:it-rosa'
};

/** What 100 answers cost, to be read: «0,08 $». */
export const per100Text = (dollars: number) => `${dollars.toFixed(2).replace('.', ',')} $`;

/** Its model and voice for OpenRouter; an unknown one, the default (Kore). */
export function satelliteVoiceModel(id: string) {
	return (
		SATELLITE_VOICES.find((v) => v.id === id) ??
		SATELLITE_VOICES.find((v) => v.id === AI_VOICE.voice)!
	);
}

export const MAX_TONE_CHARS = 300;

/** What a satellite says while the AI thinks: short, they fill a wait, they are not an answer. */
export const DEFAULT_FILLERS = [
	'Vale.',
	'Un momento.',
	'Ahora mismo.',
	'Dame un segundo.',
	'Me pongo con ello.'
];
/** Those of each language, the same kind as the Spanish ones. */
export const DEFAULT_FILLERS_IN: Record<VoiceLanguage, string[]> = {
	es: DEFAULT_FILLERS,
	en: ['Okay.', 'One moment.', 'Right away.', 'Give me a second.', "I'm on it."],
	fr: ["D'accord.", 'Un instant.', 'Tout de suite.', 'Une seconde.', "Je m'en occupe."],
	it: ['Va bene.', 'Un attimo.', 'Subito.', 'Dammi un secondo.', 'Ci penso io.']
};
/**
 * Said instead while it looks something up (a family's source, the web), which takes longer than
 * thinking: so the wait is heard as a search, not as a hang (2026-12-18).
 */
export const DEFAULT_SEARCHING_IN: Record<VoiceLanguage, string[]> = {
	es: ['Déjame que lo busque.', 'Espera, que lo miro.', 'Voy a mirarlo.', 'Lo busco.'],
	en: ['Let me look it up.', "Hold on, I'll check.", "I'll look into it.", 'Looking it up.'],
	fr: ['Je vais chercher.', 'Attends, je regarde.', 'Je vérifie.', 'Je cherche.'],
	it: ['Fammi cercare.', 'Aspetta, controllo.', 'Vado a vedere.', 'Lo cerco.']
};
export const MAX_FILLERS = 20;
export const MAX_FILLER_CHARS = 60;

/**
 * What a satellite says on hearing the wake word, instead of the beep, if the family wants
 * («Al oír la palabra», Ajustes): short, it only says it is listening.
 */
export const DEFAULT_GREETINGS = ['¿Sí?', 'Dime.', '¿Qué necesitas?'];

/**
 * The saved lines, trimmed, without repeats; the default ones if there are none (and `orDefault`):
 * `defaults`, the fillers' or the greetings'.
 */
export function parseFillers(
	text: string | null,
	{ orDefault = true, defaults = DEFAULT_FILLERS } = {}
) {
	const list = [
		...new Set(
			(text ?? '')
				.split('\n')
				.map((line) => line.trim().slice(0, MAX_FILLER_CHARS))
				.filter(Boolean)
		)
	].slice(0, MAX_FILLERS);
	return list.length || !orDefault ? list : defaults;
}

/** One at random, not the same as the last time when there are more. */
export function pickFiller(list: string[], last: string | null, random = Math.random) {
	const choices = list.length > 1 ? list.filter((f) => f !== last) : list;
	return choices[Math.floor(random() * choices.length)] ?? null;
}
