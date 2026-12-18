import {
	AI_VOICE,
	DEFAULT_FILLERS_IN,
	DEFAULT_GREETINGS,
	DEFAULT_SEARCHING_IN,
	DEFAULT_VOICES,
	DEFAULT_TONE,
	isSatelliteVoice,
	MAX_TONE_CHARS,
	parseFillers,
	pickFiller,
	satelliteVoiceModel,
	speaks,
	VOICE_LANGUAGES,
	type VoiceLanguage
} from 'comun/ai-voice.ts';
import type { SlowWhy } from 'comun/voice.ts';
import { isWakeWord, type WakeWordModel } from 'comun/wake-words.ts';
import { writeWav } from 'comun/wav.ts';
import { createHash } from 'node:crypto';
import { assistantName, MAX_ASSISTANT_NAME } from '#lib/mensajes/mention.ts';
import { familySettings } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { sayableError, speech, transcribe } from '#lib/server/openrouter.ts';
import { languagesInUse, satellitesChanged } from '#lib/server/satellites.ts';
import { listFiles, putFile, readFile, removeFile, storageReady } from '#lib/server/storage.ts';

/**
 * How the satellites Seilide serves speak (#296), chosen in Ajustes → Satélites de voz: a voice for
 * each language they answer in (Kore by default in Spanish, as the house's; a fast one of their
 * own in the others), how it says things, and the phrases said while the AI thinks, each language
 * its own. Said through OpenRouter with the family's key, and kept in memory by voice, tone and
 * text: a ringing alarm says the same every few seconds, and the phrases are the same ones.
 */

export type OtherLanguage = Exclude<VoiceLanguage, 'es'>;
export const OTHER_LANGUAGES = VOICE_LANGUAGES.filter((l): l is OtherLanguage => l !== 'es');

/**
 * A language's voice, its phrases while the AI thinks and those while it looks something up (none
 * saved, its own).
 */
export interface LanguageVoice {
	voice: string;
	fillers: string[];
	searching: string[];
}

export interface SatelliteVoice {
	/** Spanish's, as saved before there were others: also the Vista's. */
	voice: string;
	/** «Cómo habla», for Spanish's only: it says an accent of Spanish. */
	tone: string;
	/** Spanish's; none saved, the default ones. */
	fillers: string[];
	/** Spanish's, said instead while it looks something up; none saved, the default ones. */
	searching: string[];
	/** «Al oír la palabra»: a phrase instead of the beep, one of `greetings` (none, the default ones). */
	greet: boolean;
	greetings: string[];
	/** The word that wakes all of the family's devices; none, each its own (`WAKE_WORD`, its choice). */
	wakeWord: WakeWordModel | null;
	/** «Nombre del asistente» (#690), as written; empty, the family word's (`assistantNameOf`). */
	name: string;
	/** Those of the other languages. */
	others: Record<OtherLanguage, LanguageVoice>;
}

/** What says things in one language: its voice, its tone (none but Spanish's) and its phrases. */
export interface Spoken {
	voice: string;
	tone: string;
	fillers: string[];
	searching: string[];
}

export function spokenIn(voice: SatelliteVoice, language: VoiceLanguage): Spoken {
	if (language === 'es')
		return {
			voice: voice.voice,
			tone: voice.tone,
			fillers: voice.fillers,
			searching: voice.searching
		};
	return { ...voice.others[language], tone: '' };
}

/** All its phrases kept and recorded beforehand: those while it thinks and while it searches. */
const phrasesOf = (spoken: Spoken) => [...new Set([...spoken.fillers, ...spoken.searching])];

/** Its voice if saved and speaking it well; else its default. */
const voiceIn = (language: VoiceLanguage, saved: unknown) =>
	isSatelliteVoice(saved) && speaks(saved, language) ? saved : DEFAULT_VOICES[language];

/**
 * What the assistant is called (#690): the name the family wrote (Ajustes, beside the word), or else
 * that of the family's word («Jimena», «Casita» from «hola casita»); none, each device its own word,
 * and no name.
 */
export const assistantNameOf = (voice: Pick<SatelliteVoice, 'name' | 'wakeWord'>) =>
	voice.name || (voice.wakeWord ? assistantName(voice.wakeWord) : null);

export async function satelliteVoiceOf(k: Kitchen): Promise<SatelliteVoice> {
	const [row] = await k.run((tx) =>
		tx.select({ saved: familySettings.satelliteVoice }).from(familySettings)
	);
	const saved = row?.saved;
	return {
		voice: voiceIn('es', saved?.voice),
		tone: saved?.tone?.trim() || DEFAULT_TONE,
		fillers: parseFillers((saved?.fillers ?? []).join('\n')),
		searching: parseFillers((saved?.searching ?? []).join('\n'), {
			defaults: DEFAULT_SEARCHING_IN.es
		}),
		greet: saved?.greet === true,
		greetings: parseFillers((saved?.greetings ?? []).join('\n'), { defaults: DEFAULT_GREETINGS }),
		wakeWord: isWakeWord(saved?.wakeWord) ? saved.wakeWord : null,
		name: saved?.name?.trim() ?? '',
		others: Object.fromEntries(
			OTHER_LANGUAGES.map((l) => {
				const own = saved?.languages?.[l];
				return [
					l,
					{
						voice: voiceIn(l, own?.voice),
						fillers: parseFillers((own?.fillers ?? []).join('\n'), {
							defaults: DEFAULT_FILLERS_IN[l]
						}),
						searching: parseFillers((own?.searching ?? []).join('\n'), {
							defaults: DEFAULT_SEARCHING_IN[l]
						})
					}
				];
			})
		) as Record<OtherLanguage, LanguageVoice>
	};
}

/**
 * What the satellites say on hearing the wake word, told with their notices: none, the beep. They
 * record them themselves, as their phrases for when Seilide cannot answer (satellite/fallback.ts),
 * and say them only if their microphone cancels the echo (#373): the others beep.
 */
export const greetingsOf = (voice: SatelliteVoice) => (voice.greet ? voice.greetings : []);

/**
 * Which voice it is, in a few letters (its voice and tone, and its language but Spanish's, as
 * before): told to the satellites with their notices, that of the language of their own phrases,
 * for them to record those again only when it changes.
 */
export const voiceKey = (voice: Spoken, language: VoiceLanguage = 'es') =>
	hash(`${voice.voice}|${voice.tone}${language === 'es' ? '' : `|${language}`}`);

/** Saved; an empty tone or no phrases, the default ones. Their recordings, made meanwhile. */
export async function setSatelliteVoice(
	k: Kitchen,
	apiKey: string | null,
	input: {
		voice: string;
		tone: string;
		fillers: string;
		/** Those while it looks something up; empty, the default ones. */
		searching?: string;
		greet?: boolean;
		greetings?: string;
		wakeWord?: string;
		/** «Nombre del asistente» (#690); empty, the family word's. */
		name?: string;
		/** Those given; the others, as they were (a language no satellite answers in is not shown). */
		others?: Partial<Record<OtherLanguage, { voice: string; fillers: string; searching?: string }>>;
	}
) {
	const [row] = await k.run((tx) =>
		tx.select({ saved: familySettings.satelliteVoice }).from(familySettings)
	);
	const languages = { ...row?.saved?.languages };
	for (const l of OTHER_LANGUAGES) {
		const given = input.others?.[l];
		if (given)
			languages[l] = {
				voice: voiceIn(l, given.voice),
				fillers: parseFillers(given.fillers, { orDefault: false }),
				searching: parseFillers(given.searching ?? '', { orDefault: false })
			};
	}
	const set = {
		satelliteVoice: {
			voice:
				isSatelliteVoice(input.voice) && speaks(input.voice, 'es') ? input.voice : AI_VOICE.voice,
			tone: input.tone.trim().slice(0, MAX_TONE_CHARS),
			fillers: parseFillers(input.fillers, { orDefault: false }),
			searching: parseFillers(input.searching ?? '', { orDefault: false }),
			greet: input.greet === true,
			greetings: parseFillers(input.greetings ?? '', { orDefault: false }),
			...(isWakeWord(input.wakeWord) ? { wakeWord: input.wakeWord } : {}),
			...(input.name?.trim() ? { name: input.name.trim().slice(0, MAX_ASSISTANT_NAME) } : {}),
			languages
		}
	};
	await k.run((tx) =>
		tx
			.insert(familySettings)
			.values({ familyId: k.familyId, ...set })
			.onConflictDoUpdate({ target: familySettings.familyId, set })
	);
	await forgetGonePhrases(k);
	// The satellites, at once: their own phrases, in the new voice.
	await satellitesChanged(k.familyId);
	if (apiKey) await startFillers(k, apiKey);
}

/**
 * Where a phrase is kept, in the family's files: by its text, then voice and tone. Each voice's
 * kept (#301): going back to one is at once, and free; a phrase taken out, all of its voices out.
 */
const PHRASES = 'frases-espera';
const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const phraseFile = (voice: Spoken, text: string) =>
	`${hash(text)}-${hash(`${voice.voice}|${voice.tone}`)}.wav`;

/** Those of phrases no longer there (and the ones named as before v2.16.4, by all in one). */
async function forgetGonePhrases(k: Kitchen) {
	if (!storageReady) return;
	try {
		const voice = await satelliteVoiceOf(k);
		const texts = new Set(VOICE_LANGUAGES.flatMap((l) => phrasesOf(spokenIn(voice, l))).map(hash));
		for (const name of await listFiles(k.familyId, PHRASES))
			if (!texts.has(name.split('-')[0])) await forgetPhrase(k, name);
	} catch (err) {
		console.warn('[voz] No se pudieron borrar las frases de espera viejas', String(err));
	}
}

/** Its recording, if kept; null without one (or without storage, or failing: recorded again). */
async function storedPhrase(k: Kitchen, voice: Spoken, text: string) {
	if (!storageReady) return null;
	try {
		return await readFile(k.familyId, PHRASES, phraseFile(voice, text));
	} catch (err) {
		console.warn('[voz] No se pudo leer una frase de espera', String(err));
		return null;
	}
}

async function keepPhrase(k: Kitchen, voice: Spoken, text: string, wav: Uint8Array) {
	if (!storageReady) return;
	try {
		await putFile(k.familyId, PHRASES, phraseFile(voice, text), wav, 'audio/wav');
	} catch (err) {
		console.warn('[voz] No se pudo guardar una frase de espera', String(err));
	}
}

async function forgetPhrase(k: Kitchen, name: string) {
	if (!storageReady) return;
	await removeFile(k.familyId, PHRASES, name).catch(() => {});
}

/** The phrases that could not be recorded, by `saidKey`: why, said (until one is). */
const failed = new Map<string, string>();

/** Said, by family, voice, tone and text; `done` once it is there, to say it at once. */
const said = new Map<string, { wav: Promise<Uint8Array<ArrayBuffer>>; done: boolean }>();
const KEEP_SAID = 200;
/** A sentence that could not be said, not asked again for this long. */
const FAILED_MS = 60_000;
/**
 * Someone is waiting: Kore took 2–4 s (2026-10-27), the fast ones under 1 s (#347); with room. A
 * long one (a conversation's answer, converse.ts) takes longer to record: more, by its length.
 */
const TIMEOUT_MS = 15_000;
const timeoutFor = (text: string) => Math.max(TIMEOUT_MS, text.length * 30);

/**
 * By family, what waits to be said, the answers before the phrases. OpenRouter counts what is in
 * flight against the credit: on 2026-10-30, with $1.87, a second voice at once was refused («would
 * exceed your available credits given your current in-flight requests»), so one at a time.
 */
const queues = new Map<
	string,
	{ busy: boolean; answers: (() => void)[]; phrases: (() => void)[] }
>();

function next(familyId: string) {
	const queue = queues.get(familyId)!;
	const job = queue.answers.shift() ?? queue.phrases.shift();
	queue.busy = Boolean(job);
	if (job) job();
	else queues.delete(familyId);
}

function inTurn<T>(familyId: string, answer: boolean, task: () => Promise<T>) {
	let queue = queues.get(familyId);
	if (!queue) queues.set(familyId, (queue = { busy: false, answers: [], phrases: [] }));
	return new Promise<T>((resolve, reject) => {
		(answer ? queue.answers : queue.phrases).push(() =>
			task()
				.then(resolve, reject)
				.finally(() => next(familyId))
		);
		if (!queue.busy) next(familyId);
	});
}

const saidKey = (k: Kitchen, voice: Spoken, text: string) =>
	`${k.familyId}|${voice.voice}|${voice.tone}|${text}`;

/** Through OpenRouter, in its turn. */
async function record(k: Kitchen, apiKey: string, voice: Spoken, text: string, answer: boolean) {
	const chosen = satelliteVoiceModel(voice.voice);
	const { pcm, rate } = await inTurn(k.familyId, answer, () =>
		speech({
			apiKey,
			model: chosen.model,
			voice: chosen.voice,
			input: text,
			// Only to those that take it: the others' accent is their voice's.
			...(chosen.tone && voice.tone && { instructions: voice.tone }),
			timeoutMs: timeoutFor(text)
		})
	);
	return writeWav(rate, 1, pcm);
}

/** Tries at a phrase that is kept, before keeping the last one as it is. */
const KEPT_TRIES = 3;

/**
 * Words as said: lower case, without accents or punctuation (`¿Sí?` and `Sí.` the same).
 */
const wordsOf = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean);

/**
 * Whether `heard`, a recording of `text` written back, says it once: not twice, nor with words
 * added. The voices sometimes give it twice: Microsoft's Marta, «Dime.» once in six (2026-12-17),
 * and the family's «¿Sí?», kept that way, was said twice on every word.
 */
export function saidOnce(text: string, heard: string) {
	const want = wordsOf(text);
	const got = wordsOf(heard);
	if (!want.length) return true;
	let times = 0;
	for (let i = 0; i + want.length <= got.length; i++)
		if (want.every((w, j) => got[i + j] === w)) {
			times++;
			i += want.length - 1;
		}
	return times < 2 && got.length <= want.length * 1.5 + 1;
}

/**
 * A phrase that is kept and said again and again (a phrase while it thinks, a satellite's greeting
 * or own words), recorded and written back by speech to text: said twice, or more than it is,
 * recorded again, as once kept it would sound so every time. Written back failing, as recorded.
 */
async function recordChecked(
	k: Kitchen,
	apiKey: string,
	voice: Spoken,
	text: string,
	answer: boolean,
	language: VoiceLanguage
) {
	let wav = await record(k, apiKey, voice, text, answer);
	for (let tried = 1; tried < KEPT_TRIES; tried++) {
		const heard = await transcribe({
			apiKey,
			audio: wav.slice().buffer,
			format: 'wav',
			language
		}).catch(() => null);
		if (heard === null || saidOnce(text, heard)) return wav;
		console.warn(`[voz] «${text}» grabada como «${heard}»: otra vez`, { familyId: k.familyId });
		wav = await record(k, apiKey, voice, text, answer);
	}
	return wav;
}

/**
 * An answer, recorded (`checked`, one the satellite keeps: written back first); a phrase, as kept,
 * or recorded, written back and kept.
 */
async function make(
	k: Kitchen,
	apiKey: string,
	voice: Spoken,
	text: string,
	answer: boolean,
	language: VoiceLanguage,
	checked: boolean
) {
	if (answer)
		return checked
			? recordChecked(k, apiKey, voice, text, true, language)
			: record(k, apiKey, voice, text, true);
	const stored = await storedPhrase(k, voice, text);
	if (stored) return stored;
	const key = saidKey(k, voice, text);
	try {
		const wav = await recordChecked(k, apiKey, voice, text, false, language);
		failed.delete(key);
		await keepPhrase(k, voice, text, wav);
		return wav;
	} catch (err) {
		failed.set(key, sayableError(err instanceof Error ? err.message : String(err)));
		throw err;
	}
}

function say(
	k: Kitchen,
	apiKey: string,
	voice: Spoken,
	text: string,
	answer: boolean,
	language: VoiceLanguage,
	checked = false
) {
	// One to keep, apart from the same said once: that one is not written back.
	const key = saidKey(k, voice, text) + (answer && checked ? '|kept' : '');
	let entry = said.get(key);
	if (!entry) {
		const made = {
			done: false,
			wav: make(k, apiKey, voice, text, answer, language, checked) as Promise<
				Uint8Array<ArrayBuffer>
			>
		};
		entry = made;
		said.set(key, made);
		// A sentence's failure too, a while: a ringing alarm asks for the same every few seconds,
		// and each would be another request OpenRouter refuses. A phrase's, at once: Ajustes shows
		// it failed, and saving again tries again.
		made.wav.then(
			() => (made.done = true),
			() =>
				answer
					? setTimeout(() => said.get(key) === made && said.delete(key), FAILED_MS).unref?.()
					: said.delete(key)
		);
		for (const old of [...said.keys()].slice(0, -KEEP_SAID)) said.delete(old);
	}
	return entry;
}

/**
 * `text` in the family's voice for `language`, as a WAV (or in `voice`, to try it in Ajustes).
 * `keep`: the satellite keeps it, to say it again and again (its greeting, its own words): written
 * back first, and recorded again if said twice. Throws, said.
 */
export async function satelliteSpeech(
	k: Kitchen,
	apiKey: string,
	text: string,
	{
		language = 'es',
		voice,
		keep = false
	}: { language?: VoiceLanguage; voice?: Spoken; keep?: boolean } = {}
) {
	const spoken = voice ?? spokenIn(await satelliteVoiceOf(k), language);
	return say(k, apiKey, spoken, text, true, language, keep).wav;
}

/** The last one said, by family, language and kind: not the same twice running. */
const lastFiller = new Map<string, string>();

/** Its recording, if there already (here, or kept in its files); null if not. */
async function recorded(k: Kitchen, voice: Spoken, text: string) {
	const entry = said.get(saidKey(k, voice, text));
	if (entry?.done) return entry.wav;
	if (entry) return null;
	const stored = await storedPhrase(k, voice, text);
	if (!stored) return null;
	const wav = stored as Uint8Array<ArrayBuffer>;
	said.set(saidKey(k, voice, text), { wav: Promise.resolve(wav), done: true });
	return wav;
}

/** One of `phrases`, not the last one of its kind, if it is recorded. */
async function pickRecorded(k: Kitchen, voice: Spoken, phrases: string[], last: string) {
	const text = pickFiller(phrases, lastFiller.get(last) ?? null);
	if (!text) return null;
	const wav = await recorded(k, voice, text);
	if (wav) lastFiller.set(last, text);
	return wav;
}

/**
 * One of the family's phrases in `language`, if it is already recorded: null if not (they are
 * recorded now, for the next time), as a phrase late is worse than none. Looking something up
 * (`why`), one of those for searching; if none is recorded yet, a plain one.
 */
export async function fillerSpeech(
	k: Kitchen,
	apiKey: string,
	language: VoiceLanguage = 'es',
	why?: SlowWhy
) {
	const voice = spokenIn(await satelliteVoiceOf(k), language);
	const last = `${k.familyId}|${language}`;
	const wav =
		(why === 'search' ? await pickRecorded(k, voice, voice.searching, `${last}|search`) : null) ??
		(await pickRecorded(k, voice, voice.fillers, last));
	if (wav) return wav;
	void warmFillers(k, apiKey, [language]);
	return null;
}

/**
 * All of them being recorded, one by one (those kept, read), in `languages` (none, those its
 * satellites answer in): once this is back, `phrasesState` says so; `done`, when they are.
 */
export async function startFillers(k: Kitchen, apiKey: string, languages?: VoiceLanguage[]) {
	const voice = await satelliteVoiceOf(k);
	const all = (languages ?? (await languagesInUse(k))).flatMap((l) => {
		const spoken = spokenIn(voice, l);
		return phrasesOf(spoken).map((text) => say(k, apiKey, spoken, text, false, l).wav);
	});
	return { done: Promise.allSettled(all) };
}

/** All of them recorded beforehand, so that they sound at once: after choosing them. */
export async function warmFillers(k: Kitchen, apiKey: string, languages?: VoiceLanguage[]) {
	await (
		await startFillers(k, apiKey, languages)
	).done;
}

export type PhraseState = 'ready' | 'recording' | 'failed' | 'missing';

/**
 * How the family's phrases are, for Ajustes (#301), in each language its satellites answer in:
 * each one recorded (here, or kept in its files), being recorded, failed (and why), or not yet.
 */
export async function phrasesState(k: Kitchen) {
	const voice = await satelliteVoiceOf(k);
	const kept = new Set(
		storageReady ? await listFiles(k.familyId, PHRASES).catch(() => [] as string[]) : []
	);
	return (await languagesInUse(k)).map((language) => {
		const spoken = spokenIn(voice, language);
		return {
			language,
			phrases: phrasesOf(spoken).map((text) => {
				const key = saidKey(k, spoken, text);
				const entry = said.get(key);
				const state: PhraseState =
					entry?.done || kept.has(phraseFile(spoken, text))
						? 'ready'
						: entry
							? 'recording'
							: failed.has(key)
								? 'failed'
								: 'missing';
				return { text, state, problem: state === 'failed' ? failed.get(key)! : null };
			})
		};
	});
}

/**
 * By satellite, its last answer and the language it was given in (#647): said in that language's
 * voice, and, if it answers «como le hablen», its next phrases while it thinks in it too.
 */
const answered = new Map<string, { text: string; language: VoiceLanguage }>();

export function answeredIn(satelliteId: string, text: string, language: VoiceLanguage) {
	answered.set(satelliteId, { text: text.trim(), language });
}

/**
 * The language `text` is said in, for that satellite: its last answer's if it is that one;
 * anything else (an alarm's notice, its own phrases for when Seilide cannot), the one it says it is
 * in (`otherwise`: Spanish, from a satellite before #647's, or «Compañía»'s questions).
 */
export function languageToSay(
	satelliteId: string,
	text: string,
	otherwise: VoiceLanguage = 'es'
): VoiceLanguage {
	const last = answered.get(satelliteId);
	return last?.text === text.trim() ? last.language : otherwise;
}

/** The language of its last answer, if any since Seilide started. */
export const lastAnsweredIn = (satelliteId: string) => answered.get(satelliteId)?.language ?? null;
