import { beforeAll, describe, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '#lib/server/db/schema.ts';
import { family } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import {
	DEFAULT_FILLERS_IN,
	DEFAULT_GREETINGS,
	DEFAULT_SEARCHING_IN,
	type VoiceLanguage
} from 'comun/ai-voice.ts';

/**
 * How Seilide's satellites speak (#296), on PGlite, with OpenRouter's speech faked: what it was
 * asked to say, and in which voice.
 */
const asked: { model: string; voice: string; input: string; instructions?: string }[] = [];
/** How many were being said at once, at most. */
let inFlight = 0;
let mostInFlight = 0;
/** Set, OpenRouter says no with it. */
let failWith: string | null = null;
/** By text, what its recordings are heard as, in order (none, written back as said). */
const heardAs = new Map<string, string[]>();
/** Every request it got, said or not. */
const tried: string[] = [];
// The real one: a mock is the whole process's, and openrouter.test.ts tests it.
const { sayableError } = await import('#lib/server/openrouter.ts');
mock.module('#lib/server/openrouter.ts', () => ({
	// homework.test.ts's, unused here: a mock is the whole process's.
	completeJson: async () => ({}),
	sayableError,
	speech: async (r: { model: string; voice: string; input: string; instructions?: string }) => {
		tried.push(r.input);
		if (failWith) throw new Error(failWith);
		asked.push(r);
		mostInFlight = Math.max(mostInFlight, ++inFlight);
		await new Promise((resolve) => setTimeout(resolve, 5));
		inFlight--;
		// Its «sound», the text itself: the speech to text below reads it back.
		return { pcm: new TextEncoder().encode(r.input), rate: 24_000 };
	},
	// What the recording says, written back: the text itself, unless `heardAs` says otherwise.
	transcribe: async (r: { audio: ArrayBuffer }) =>
		heardAs.get(new TextDecoder().decode(new Uint8Array(r.audio).subarray(44)))?.shift() ?? null,
	// chat.test.ts's, unused here.
	chatWithTools: async () => {
		throw new Error('Sin IA en esta prueba');
	}
}));

/** The languages its satellites answer in (#647): Spanish only, unless a test says. */
let inUse: VoiceLanguage[] = ['es'];
// Its satellites told when the voice changes: none here.
mock.module('#lib/server/satellites.ts', () => ({
	// A rule's or an alarm's music, on its snapclient (#703).
	snapclientIdOf: (id: string) => `satelite-${id.slice(0, 8)}`,
	satellitesChanged: async () => {},
	languagesInUse: async () => inUse,
	familySatellites: async () => [],
	servedSatellites: async () => [],
	snapserverOf: async () => null
}));

/** The family's files, faked: by area and name. */
const files = new Map<string, Uint8Array>();
mock.module('#lib/server/storage.ts', () => ({
	storageReady: true,
	putFile: async (familyId: string, area: string, name: string, body: Uint8Array) =>
		void files.set(`${familyId}/${area}/${name}`, body),
	readFile: async (familyId: string, area: string, name: string) =>
		files.get(`${familyId}/${area}/${name}`) ?? null,
	removeFile: async (familyId: string, area: string, name: string) =>
		void files.delete(`${familyId}/${area}/${name}`),
	listFiles: async (familyId: string, area: string) =>
		[...files.keys()]
			.filter((key) => key.startsWith(`${familyId}/${area}/`))
			.map((key) => key.slice(`${familyId}/${area}/`.length))
}));

const phraseFiles = () => [...files.keys()].filter((name) => name.startsWith('A/frases-espera/'));

const {
	answeredIn,
	fillerSpeech,
	languageToSay,
	voiceKey,
	lastAnsweredIn,
	greetingsOf,
	phrasesState,
	satelliteSpeech,
	saidOnce,
	assistantNameOf,
	satelliteVoiceOf,
	setSatelliteVoice: setVoice,
	startFillers,
	warmFillers
} = await import('./satellite-voice.ts');

/**
 * Saved as in Ajustes; the phrases for searching, unless given, the same as those while it thinks:
 * these tests count recordings, and the default ones for searching would be four more.
 */
const setSatelliteVoice = (...[kk, key, input]: Parameters<typeof setVoice>) =>
	setVoice(kk, key, { searching: input.fillers, ...input });

const db = drizzle(new PGlite(), { schema });
const k: Kitchen = { familyId: 'A', userId: null, run: (fn) => db.transaction((tx) => fn(tx)) };

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await db.insert(family).values({ id: 'A', name: 'Casa A' });
});

describe('the satellites voice', () => {
	test('without one saved: Kore, its tone and the phrases of always', async () => {
		const voice = await satelliteVoiceOf(k);
		expect(voice.voice).toBe('Kore');
		expect(voice.tone).toContain('Buenos Aires');
		expect(voice.fillers).toContain('Vale.');
	});

	test('saved: an unknown voice is Kore, and the phrases as written', async () => {
		await setSatelliteVoice(k, null, {
			voice: 'Nadie',
			tone: ' Seria ',
			fillers: 'Ya va.\n\nYa va.'
		});
		expect(await satelliteVoiceOf(k)).toMatchObject({
			voice: 'Kore',
			tone: 'Seria',
			fillers: ['Ya va.'],
			greet: false,
			greetings: DEFAULT_GREETINGS,
			wakeWord: null
		});
		await setSatelliteVoice(k, null, { voice: 'Leda', tone: '', fillers: 'Ya va.' });
		expect((await satelliteVoiceOf(k)).voice).toBe('Leda');
	});

	test('the word of all the satellites: one of ours, or none, each its own', async () => {
		const before = await satelliteVoiceOf(k);
		const base = { voice: before.voice, tone: before.tone, fillers: '' };
		await setSatelliteVoice(k, null, { ...base, wakeWord: 'kusanagi' });
		expect((await satelliteVoiceOf(k)).wakeWord).toBe('kusanagi');
		await setSatelliteVoice(k, null, { ...base, wakeWord: 'nada-de-esto' });
		expect((await satelliteVoiceOf(k)).wakeWord).toBeNull();
		await setSatelliteVoice(k, null, { ...base, wakeWord: 'okapi' });
		await setSatelliteVoice(k, null, { ...base, wakeWord: '' });
		expect((await satelliteVoiceOf(k)).wakeWord).toBeNull();
	});

	test("the assistant's name (#690): the one written, or else the family word's, or none", async () => {
		const before = await satelliteVoiceOf(k);
		const base = { voice: before.voice, tone: before.tone, fillers: '' };
		await setSatelliteVoice(k, null, { ...base, wakeWord: '', name: '' });
		expect(assistantNameOf(await satelliteVoiceOf(k))).toBeNull();
		await setSatelliteVoice(k, null, { ...base, wakeWord: 'hola_casita', name: ' ' });
		expect(assistantNameOf(await satelliteVoiceOf(k))).toBe('Casita');
		await setSatelliteVoice(k, null, { ...base, wakeWord: 'hola_casita', name: ' Jimena ' });
		const voice = await satelliteVoiceOf(k);
		expect(voice.name).toBe('Jimena');
		expect(assistantNameOf(voice)).toBe('Jimena');
		await setSatelliteVoice(k, null, { ...base, wakeWord: '', name: 'x'.repeat(50) });
		expect((await satelliteVoiceOf(k)).name).toHaveLength(30);
	});

	test('on hearing the word: the phrases kept as written, and the beep for now anyway', async () => {
		const before = await satelliteVoiceOf(k);
		const base = { voice: before.voice, tone: before.tone, fillers: '' };
		expect(greetingsOf(before)).toEqual([]);
		await setSatelliteVoice(k, null, { ...base, greet: true, greetings: '' });
		expect((await satelliteVoiceOf(k)).greetings).toEqual(DEFAULT_GREETINGS);
		await setSatelliteVoice(k, null, {
			...base,
			greet: true,
			greetings: ' ¿Sí? \n\nDime.'
		});
		const saved = await satelliteVoiceOf(k);
		expect(saved.greet).toBe(true);
		expect(saved.greetings).toEqual(['¿Sí?', 'Dime.']);
		expect(greetingsOf(saved)).toEqual(['¿Sí?', 'Dime.']);
		expect(greetingsOf({ ...saved, greet: false })).toEqual([]);
		await setSatelliteVoice(k, null, { ...base, fillers: before.fillers.join('\n') });
	});

	test('said in it, once for the same text', async () => {
		asked.length = 0;
		await satelliteSpeech(k, 'clave', 'Hola');
		await satelliteSpeech(k, 'clave', 'Hola');
		expect(asked).toHaveLength(1);
		expect(asked[0]).toMatchObject({ voice: 'Leda', input: 'Hola' });
	});

	test('a phrase not recorded yet is not said; recorded, at once', async () => {
		await setSatelliteVoice(k, null, { voice: 'Kore', tone: '', fillers: 'Un segundito.' });
		expect(await fillerSpeech(k, 'clave')).toBeNull();
		await warmFillers(k, 'clave');
		expect(await fillerSpeech(k, 'clave')).toBeInstanceOf(Uint8Array);
	});

	test('looking something up: one of its phrases for searching; none recorded, a plain one', async () => {
		await setSatelliteVoice(k, null, {
			voice: 'Kore',
			tone: '',
			fillers: 'Un segundito.',
			searching: 'Déjame que lo busque.'
		});
		await warmFillers(k, 'clave');
		asked.length = 0;
		const heard = async (why?: 'search') => {
			const wav = await fillerSpeech(k, 'clave', 'es', why);
			// Which it is: the fake records each phrase as its own text (see `speech` above).
			return wav && new TextDecoder().decode(wav).includes('busque') ? 'búsqueda' : 'espera';
		};
		expect(await heard('search')).toBe('búsqueda');
		expect(await heard()).toBe('espera');
		expect(asked).toHaveLength(0);
		// Others for searching, not recorded yet: a plain one meanwhile.
		await setSatelliteVoice(k, null, {
			voice: 'Kore',
			tone: '',
			fillers: 'Un segundito.',
			searching: 'Lo miro.'
		});
		expect(await heard('search')).toBe('espera');
	});

	test('none saved for searching: the default ones, recorded with the others', async () => {
		await setVoice(k, null, { voice: 'Kore', tone: '', fillers: 'Un segundito.' });
		expect((await satelliteVoiceOf(k)).searching).toEqual(DEFAULT_SEARCHING_IN.es);
		await warmFillers(k, 'clave');
		const [es] = await phrasesState(k);
		expect(es!.phrases.map((p) => p.text).sort()).toEqual(
			['Un segundito.', ...DEFAULT_SEARCHING_IN.es].sort()
		);
		expect(es!.phrases.every((p) => p.state === 'ready')).toBe(true);
	});

	test('one at a time, and an answer before the phrases still waiting', async () => {
		await setSatelliteVoice(k, null, { voice: 'Kore', tone: '', fillers: 'Uno.\nDos.\nTres.' });
		asked.length = 0;
		mostInFlight = 0;
		const phrases = warmFillers(k, 'clave');
		const answer = satelliteSpeech(k, 'clave', 'Son las cuatro.');
		await Promise.all([phrases, answer]);
		expect(mostInFlight).toBe(1);
		expect(asked.map((r) => r.input)).toEqual(['Uno.', 'Son las cuatro.', 'Dos.', 'Tres.']);
	});

	test('the phrases kept in the family files: said from there after a restart', async () => {
		await setSatelliteVoice(k, null, { voice: 'Kore', tone: '', fillers: 'Ahí voy.' });
		await warmFillers(k, 'clave');
		expect(phraseFiles()).toHaveLength(1);
		// The module again, with nothing in memory: as after a deploy.
		const restarted: typeof import('./satellite-voice.ts') = await import(
			`./satellite-voice.ts?${'reinicio'}`
		);
		asked.length = 0;
		expect(await restarted.fillerSpeech(k, 'clave')).toBeInstanceOf(Uint8Array);
		expect(asked).toHaveLength(0);
	});

	test('changing the phrases deletes the recordings of those gone', async () => {
		await setSatelliteVoice(k, null, { voice: 'Kore', tone: '', fillers: 'Ya casi.' });
		await warmFillers(k, 'clave');
		expect(phraseFiles()).toHaveLength(1);
	});

	test('each voice kept: going back to one, from its files', async () => {
		await setSatelliteVoice(k, null, { voice: 'Leda', tone: '', fillers: 'Ya casi.' });
		await warmFillers(k, 'clave');
		expect(phraseFiles()).toHaveLength(2);
		await setSatelliteVoice(k, null, { voice: 'Kore', tone: '', fillers: 'Ya casi.' });
		asked.length = 0;
		await warmFillers(k, 'clave');
		expect(asked).toHaveLength(0);
		expect((await phrasesState(k))[0]!.phrases.map((p) => p.state)).toEqual(['ready']);
	});

	test('a phrase taken out, out in every voice; and those named as before', async () => {
		files.set('A/frases-espera/0123456789abcdef0123456789abcdef.wav', new Uint8Array(4));
		await setSatelliteVoice(k, null, { voice: 'Kore', tone: '', fillers: 'Otra.' });
		expect(phraseFiles()).toHaveLength(0);
	});

	test('a sentence that could not be said: not asked again at once (an alarm rings it every few seconds)', async () => {
		asked.length = 0;
		failWith = 'No queda saldo en OpenRouter';
		await expect(satelliteSpeech(k, 'clave', 'Aviso: la pasta.')).rejects.toThrow();
		await expect(satelliteSpeech(k, 'clave', 'Aviso: la pasta.')).rejects.toThrow();
		failWith = null;
		expect(tried.filter((t) => t === 'Aviso: la pasta.')).toHaveLength(1);
	});

	test('how they are: failed and why, being recorded, ready', async () => {
		await setSatelliteVoice(k, null, { voice: 'Kore', tone: '', fillers: 'Falla.' });
		const first = async () => (await phrasesState(k))[0]!.phrases[0]!;
		expect((await first()).state).toBe('missing');
		failWith = 'No queda saldo en OpenRouter';
		await warmFillers(k, 'clave');
		expect(await phrasesState(k)).toEqual([
			{
				language: 'es',
				phrases: [{ text: 'Falla.', state: 'failed', problem: 'No queda saldo en OpenRouter' }]
			}
		]);
		failWith = null;
		const { done } = await startFillers(k, 'clave');
		expect((await first()).state).toBe('recording');
		await done;
		expect(await first()).toMatchObject({ state: 'ready', problem: null });
	});
});

describe('which model says it (#347)', () => {
	test('a Gemini voice, by the lighter model and with its tone', async () => {
		await setSatelliteVoice(k, null, { voice: 'Kore', tone: 'Seria', fillers: '' });
		asked.length = 0;
		await satelliteSpeech(k, 'clave', 'Con Gemini');
		expect(asked[0]).toMatchObject({
			model: 'google/gemini-3.8-flash-lite-tts',
			voice: 'Kore',
			input: 'Con Gemini',
			instructions: 'Seria'
		});
	});

	test('a fast one, by its own model and voice, without the tone it does not take', async () => {
		await setSatelliteVoice(k, null, { voice: 'mai:valeria', tone: 'Seria', fillers: '' });
		const voice = await satelliteVoiceOf(k);
		// Kept, for going back to a Gemini one.
		expect(voice).toMatchObject({ voice: 'mai:valeria', tone: 'Seria' });
		asked.length = 0;
		await satelliteSpeech(k, 'clave', 'Rápida');
		expect(asked[0]).toMatchObject({
			model: 'microsoft/mai-voice-2.1-flash',
			voice: 'es-MX-Valeria:MAI-Voice-2.1-Flash',
			input: 'Rápida'
		});
		expect(asked[0]).not.toHaveProperty('instructions');
	});
});

describe('a voice for each language (#647)', () => {
	test('none chosen: a fast one of its own, with its own phrases', async () => {
		const { others } = await satelliteVoiceOf(k);
		expect(others.en).toEqual({
			voice: 'mai:en-olivia',
			fillers: DEFAULT_FILLERS_IN.en,
			searching: DEFAULT_SEARCHING_IN.en
		});
		expect(others.fr).toEqual({
			voice: 'mai:fr-soleil',
			fillers: DEFAULT_FILLERS_IN.fr,
			searching: DEFAULT_SEARCHING_IN.fr
		});
		expect(others.it).toEqual({
			voice: 'mai:it-rosa',
			fillers: DEFAULT_FILLERS_IN.it,
			searching: DEFAULT_SEARCHING_IN.it
		});
	});

	test('one that does not speak it is its default; those not given, as they were', async () => {
		await setSatelliteVoice(k, null, {
			voice: 'mai:fr-marc',
			tone: '',
			fillers: '',
			others: {
				fr: { voice: 'mai:valeria', fillers: '' },
				it: { voice: 'eleven:jessica', fillers: ' Arrivo. ' }
			}
		});
		let voice = await satelliteVoiceOf(k);
		// Marc speaks only French: Spanish's, Kore.
		expect(voice.voice).toBe('Kore');
		expect(voice.others.fr.voice).toBe('mai:fr-soleil');
		expect(voice.others.it).toMatchObject({ voice: 'eleven:jessica', fillers: ['Arrivo.'] });
		await setSatelliteVoice(k, null, {
			voice: 'Kore',
			tone: '',
			fillers: '',
			others: { fr: { voice: 'Leda', fillers: '' } }
		});
		voice = await satelliteVoiceOf(k);
		expect(voice.others.fr.voice).toBe('Leda');
		expect(voice.others.it.voice).toBe('eleven:jessica');
	});

	test('said in its language voice; Gemini without the tone, which is of Spanish', async () => {
		await setSatelliteVoice(k, null, {
			voice: 'Kore',
			tone: 'Seria',
			fillers: '',
			others: { fr: { voice: 'Leda', fillers: '' }, en: { voice: 'mai:en-emily', fillers: '' } }
		});
		asked.length = 0;
		await satelliteSpeech(k, 'clave', 'Il est quatre heures.', { language: 'fr' });
		await satelliteSpeech(k, 'clave', "It's four o'clock.", { language: 'en' });
		expect(asked[0]).toMatchObject({ voice: 'Leda', input: 'Il est quatre heures.' });
		expect(asked[0]).not.toHaveProperty('instructions');
		expect(asked[1]).toMatchObject({ voice: 'en-GB-Emily:MAI-Voice-2.1-Flash' });
	});

	test('the phrases of each language its satellites answer in, recorded and said', async () => {
		inUse = ['es', 'fr'];
		await setSatelliteVoice(k, null, {
			voice: 'Kore',
			tone: '',
			fillers: 'Vale.',
			others: {
				fr: { voice: 'mai:fr-soleil', fillers: 'Un instant.', searching: 'Un instant.' },
				// Asked below though no satellite answers in it: recorded meanwhile, so only one.
				it: { voice: 'eleven:jessica', fillers: 'Arrivo.', searching: 'Arrivo.' }
			}
		});
		asked.length = 0;
		await warmFillers(k, 'clave');
		expect(asked.map((r) => [r.voice, r.input])).toEqual([
			['Kore', 'Vale.'],
			['fr-FR-Soleil:MAI-Voice-2.1-Flash', 'Un instant.']
		]);
		expect((await phrasesState(k)).map((l) => [l.language, l.phrases.length])).toEqual([
			['es', 1],
			['fr', 1]
		]);
		expect(await fillerSpeech(k, 'clave', 'fr')).toBeInstanceOf(Uint8Array);
		// Not those of a language no satellite answers in.
		expect(await fillerSpeech(k, 'clave', 'it')).toBeNull();
		inUse = ['es'];
	});

	test('an answer in the language it was given in; anything else, Spanish', () => {
		expect(lastAnsweredIn('sat-1')).toBeNull();
		answeredIn('sat-1', ' Sono le quattro. ', 'it');
		expect(languageToSay('sat-1', 'Sono le quattro.')).toBe('it');
		expect(languageToSay('sat-1', 'Aviso: la pasta.')).toBe('es');
		expect(languageToSay('sat-2', 'Sono le quattro.')).toBe('es');
		expect(lastAnsweredIn('sat-1')).toBe('it');
		// Its own words, in the language it says they are in.
		expect(languageToSay('sat-1', 'Rappel : la pâte.', 'fr')).toBe('fr');
		expect(languageToSay('sat-1', 'Sono le quattro.', 'fr')).toBe('it');
	});

	test('the voice its own phrases are in changes with their language, but Spanish as before', () => {
		const spoken = { voice: 'grok:eve', tone: '', fillers: [], searching: [] };
		expect(voiceKey(spoken)).toBe(voiceKey(spoken, 'es'));
		expect(voiceKey(spoken, 'fr')).not.toBe(voiceKey(spoken, 'es'));
		expect(voiceKey(spoken, 'fr')).not.toBe(voiceKey(spoken, 'it'));
	});
});

describe('a phrase kept, written back first (said twice, 2026-12-17)', () => {
	test('once: whatever the accents, signs and capitals', () => {
		expect(saidOnce('¿Sí?', 'si')).toBe(true);
		expect(saidOnce('¿Sí?', 'Sí.')).toBe(true);
		expect(saidOnce('Dime.', 'dime')).toBe(true);
		expect(saidOnce('¿Qué necesitas?', 'Que necesitas')).toBe(true);
		// Written back wrong is no reason to record it again: only twice, or much more.
		expect(saidOnce('¿Sí?', 'Kei te')).toBe(true);
	});

	test('twice, or with words added: not once', () => {
		expect(saidOnce('¿Sí?', 'Sí. Sí.')).toBe(false);
		expect(saidOnce('Dime.', 'Dime. Dime.')).toBe(false);
		expect(saidOnce('¿Qué necesitas?', '¿Qué necesitas? ¿Qué necesitas?')).toBe(false);
		expect(saidOnce('Dime.', 'Dime lo que quieras saber')).toBe(false);
	});

	test('a greeting the satellite keeps: recorded again while it comes twice', async () => {
		const voice = { voice: 'Leda', tone: '', fillers: [], searching: [] };
		asked.length = 0;
		heardAs.set('Dime.', ['Dime. Dime.', 'Dime.']);
		await satelliteSpeech(k, 'clave', 'Dime.', { voice, keep: true });
		expect(asked.map((r) => r.input)).toEqual(['Dime.', 'Dime.']);
	});

	test('an answer, said once: not written back', async () => {
		const voice = { voice: 'Leda', tone: '', fillers: [], searching: [] };
		asked.length = 0;
		heardAs.set('Ya.', ['Ya. Ya.']);
		await satelliteSpeech(k, 'clave', 'Ya.', { voice });
		expect(asked.map((r) => r.input)).toEqual(['Ya.']);
		heardAs.clear();
	});

	test('twice every time: the last one kept, after three', async () => {
		const voice = { voice: 'Leda', tone: '', fillers: [], searching: [] };
		asked.length = 0;
		heardAs.set('Vale.', ['Vale. Vale.', 'Vale. Vale.', 'Vale. Vale.']);
		await satelliteSpeech(k, 'clave', 'Vale.', { voice, keep: true });
		expect(asked.map((r) => r.input)).toEqual(['Vale.', 'Vale.', 'Vale.']);
		heardAs.clear();
	});
});
