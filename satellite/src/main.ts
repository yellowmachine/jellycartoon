import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import ort from 'onnxruntime-node';
import { SPEECH_END, SpeechEnd, Vad } from '../../packages/comun/src/vad.ts';
import {
	CHUNK,
	SAMPLE_RATE,
	WakeWordDetector,
	type Run
} from '../../packages/comun/src/wakeword.ts';
import { toWav } from '../../packages/comun/src/wakeword-recorder.ts';
import { EarlyHearing } from './early.ts';
import { Resampler } from './resample.ts';
import {
	answerCompanion,
	duck,
	filler,
	followAlarms,
	hearEarly,
	plugAddressStart,
	orderAgo,
	clockOk,
	reportRules,
	reportPlugTask,
	reportSpeakerOrder,
	reportHouseCall,
	reportSpeakers,
	sendOrder,
	serverName,
	setHearing,
	saidOnce,
	serverReady,
	speech,
	startBeats,
	stopAlarms,
	type Ringing
} from './server.ts';
import { beep, hush, hushRinging, play, speakerName } from './sound.ts';
import { fallbackFor, greeting, keepFallbacks, refusedFallback, sayFallback } from './fallback.ts';
import { ownWords } from '../../packages/comun/src/own-words.ts';
import { followSnapserver } from './snapclient.ts';
import { cancelsEcho, startMix } from './mix.ts';
import { createSnapControl } from './snapcast-control.ts';
import { createHouseCalls } from './house-call.ts';
import { doPlugTask } from './plugs.ts';
import { altaPage, doEnrolTask, homeAddress, pageAddress, passwordGate } from './alta.ts';
import { startRelay } from './relay.ts';
import { createRules } from './rules.ts';
import { createRunner } from './rule-runner.ts';
import { createTrust } from './trust.ts';
import {
	DEFAULT_WAKE_WORD,
	isWakeWord,
	WAKE_WORDS,
	type WakeWordModel
} from '../../packages/comun/src/wake-words.ts';
import {
	AFTER_LEARNED_MS,
	COMPANION_LISTEN_MS,
	CONVERSATION_MS,
	FOLLOW_UP_MS,
	type PlugTask,
	type SlowWhy
} from '../../packages/comun/src/voice.ts';

/**
 * The voice satellite (#223, phase 1): «hola casita» heard on a Raspberry in the living room, out of
 * the browser, with the same code as the phone's (wakeword.ts, vad.ts) and ONNX Runtime for Node.
 * The microphone comes from `arecord` at its own rate, taken to 16 kHz mono here (resample.ts). For now each order only goes to the log and is
 * kept as a WAV (`ORDERS_DIR`), to hear what it cut; and, with `SERVER_URL` and `SATELLITE_KEY`, sent
 * to the house's server (server.ts), its answer to the log and, with `SPEAKER`, aloud (sound.ts).
 */

const MODELS_DIR = process.env.MODELS_DIR ?? '/satellite/models';
/** The ALSA device, e.g. `plughw:CARD=Microphone` (`arecord -L` lists them). */
const MIC = process.env.MIC ?? 'default';
/** What the microphone itself gives (/proc/asound/cardN/stream0): ALSA then converts nothing. */
const MIC_RATE = Number(process.env.MIC_RATE ?? 48_000);
const MIC_CHANNELS = Number(process.env.MIC_CHANNELS ?? 2);
/**
 * Only this channel of the microphone's (from 0), instead of all mixed: the reSpeaker XVF3800 gives
 * its processed sound, the echo cancelled, on the left (0) and a raw microphone on the right, which
 * would bring its own voice and the TV back (#373, measured: the phrase at -17 dB raw, -40 to -90
 * dB on the left). Empty, all of them mixed.
 */
const MIC_CHANNEL = process.env.MIC_CHANNEL ? Number(process.env.MIC_CHANNEL) : null;
/**
 * As the phone's slider (wake-word.svelte.ts, `WAKE_THRESHOLD`), lower: with a video 2–3 m away
 * (2026-10-26) nothing came to 0.25 by itself, and «hola casita» said in other ways gave 0.21–0.36.
 */
const THRESHOLD = Number(process.env.WAKE_THRESHOLD ?? 0.3);
/** As the phone's «Margen» (vad.ts, `marginDb`). */
const MARGIN_DB = Number(process.env.WAKE_MARGIN_DB ?? SPEECH_END.marginDb);
/**
 * Quiet this long after speaking, the order is over. Shorter than the phone's (`SPEECH_END`): of
 * about 6 s from the last word to the answer, 1.2 s went here (2026-11-07). Too short cuts a pause.
 */
const SILENCE_MS = Number(process.env.WAKE_SILENCE_MS ?? 800);
/** Quiet this long, what was said goes to be heard, without waiting for the rest (early.ts); 0, off. */
const EARLY_MS = Number(process.env.WAKE_EARLY_MS ?? 300);
const ORDERS_DIR = process.env.ORDERS_DIR ?? '/data/ordenes';
/**
 * `BARGE_IN=1` (#373): the wake word heard also while it waits for the answer or says it, which
 * cuts it and listens to the new order. Off by default: without an echo-cancelling microphone (a
 * reSpeaker XVF3800, with the speaker on its own output) it hears its own voice over yours.
 */
const BARGE_IN = process.env.BARGE_IN === '1';
/** The last orders kept as WAV; older ones deleted. */
const KEEP_ORDERS = 20;
/** Its own word (wake-words.ts): until the family chooses one for all its satellites, in Seilide. */
const OWN_MODEL: WakeWordModel = isWakeWord(process.env.WAKE_WORD)
	? process.env.WAKE_WORD
	: DEFAULT_WAKE_WORD;
/** The family's word, as last told: with no connection at the start, it is still that one. */
const WORD_FILE = process.env.WAKE_WORD_FILE ?? '/data/palabra';
let keptWord = await readFile(WORD_FILE, 'utf8')
	.then((text) => text.trim())
	.catch(() => null);
/** Which word wakes it now. */
let model: WakeWordModel = isWakeWord(keptWord) ? keptWord : OWN_MODEL;
/** As the phone's: the word's level is the loudest of this long before it went off. */
const WORD_MS = 1500;
/** After an order, this long before the word is heard again. */
const QUIET_MS = 1500;
/**
 * The AI taking longer than this to answer, from what was heard, a phrase meanwhile («Vale», Ajustes
 * → Casa). 1.5 s while Gemini took 2–4 s to say the answer; with the fast voices (#347), an answer
 * is often there in 1.7–3 s, and a phrase at 1.5 s made it wait for its end: only the slow ones.
 */
const FILLER_AFTER_MS = 3000;
/** As the phone's: more than this ringing, it stops sounding (no one is there). */
const RING_MAX_MS = 3 * 60_000;
/** Between each «din-don» and its words: quiet enough for «hola casita» to be heard and stop it. */
const RING_PAUSE_MS = 5000;
/** Its notice's voice not to be had: asked for again only after this long. */
const RING_RETRY_MS = 60_000;
/** As holding the button: longer than this, it is over anyway. */
const MAX_MS = 30_000;
/**
 * With a phrase on hearing the word («¿Sí?», Ajustes): said only if nothing more is said this
 * long after the word, as «Nubika, pon música» in one go would be cut by it. Speech of this much
 * in that time (the VAD's), already the order; less, the word's own tail.
 */
const GREET_WAIT_MS = 400;
const GREET_SPEECH_MS = 128;
/** Silero's frames, of 512 samples at 16 kHz. */
const VAD_FRAME_MS = 32;

type Session = Awaited<ReturnType<typeof ort.InferenceSession.create>>;

/** To the millisecond: to be put next to Seilide's log, order by order. */
const log = (text: string) => {
	const now = new Date();
	const ms = String(now.getMilliseconds()).padStart(3, '0');
	console.log(`${now.toLocaleTimeString('es-ES')}.${ms} ${text}`);
};
const db = (value: number | null) => (value === null ? '—' : `${value.toFixed(0)} dB`);

/**
 * One thread each, as in the browser: the models are small, and ONNX Runtime's pool of a thread per
 * core kept them spinning, near three of the Pi's four cores with nothing said.
 */
async function load(file: string): Promise<Session> {
	return ort.InferenceSession.create(`${MODELS_DIR}/${file}.onnx`, {
		intraOpNumThreads: 1,
		interOpNumThreads: 1,
		executionMode: 'sequential'
	});
}

const [melspectrogram, embedding, word, silero] = await Promise.all([
	load('melspectrogram'),
	load('embedding_model'),
	load(model),
	load('silero_vad')
]);
const sessions = new Map<string, Session>([
	['melspectrogram', melspectrogram],
	['embedding', embedding],
	[model, word]
]);

const run: Run = async (name, input, dims) => {
	const session = sessions.get(name)!;
	const out = await session.run({
		[session.inputNames[0]!]: new ort.Tensor('float32', input, dims)
	});
	return out[session.outputNames[0]!]!.data as Float32Array;
};

async function detectorOf(name: WakeWordModel, session: Session) {
	const frames = Number(
		(session.inputMetadata[0] as { shape?: number[] } | undefined)?.shape?.[1] ?? 16
	);
	const ready = new WakeWordDetector(run, [{ name, frames }]);
	await ready.warmUp();
	return ready;
}

let detector = await detectorOf(model, word);
let wordSession = word;
/** The word the family wants, and the change to it, made between two chunks by `step`. */
let wantedModel = model;
let changingWord = false;
let changeWordNow: (() => void) | null = null;

/** One at a time, and to the last one asked for. It goes on with the one it has until the new one is ready. */
async function changeWord() {
	if (changingWord) return;
	changingWord = true;
	while (wantedModel !== model) {
		const next = wantedModel;
		try {
			const session = await load(next);
			const ready = await detectorOf(next, session);
			await new Promise<void>((done) => {
				changeWordNow = () => {
					const gone = { model, session: wordSession };
					sessions.delete(gone.model);
					sessions.set(next, session);
					detector = ready;
					wordSession = session;
					model = next;
					attempt = 0;
					void gone.session.release();
					log(`Ahora escucha «${WAKE_WORDS[next]}»`);
					done();
				};
			});
		} catch (err) {
			log(
				`No se pudo cambiar a «${WAKE_WORDS[next]}»: ${err instanceof Error ? err.message : String(err)}`
			);
			wantedModel = model;
		}
	}
	changingWord = false;
}

/**
 * The family's word, as Seilide tells it: none, its own; not told (a house), as it is. One this
 * image does not have yet (a newer word, before its update): it goes on with the one it has.
 */
function followWord(told: string | null | undefined) {
	if (told === undefined) return;
	if (told !== null && !isWakeWord(told)) {
		if (told !== refusedWord)
			log(`Esta versión no tiene la palabra «${told}»: sigue con la que tiene`);
		refusedWord = told;
		return;
	}
	refusedWord = null;
	if (told !== keptWord) {
		keptWord = told;
		void (told ? writeFile(WORD_FILE, told) : rm(WORD_FILE, { force: true })).catch((err) =>
			log(`No se pudo guardar la palabra: ${err instanceof Error ? err.message : String(err)}`)
		);
	}
	wantedModel = told ?? OWN_MODEL;
	void changeWord();
}
let refusedWord: string | null = null;

const sampleRate = new ort.Tensor('int64', BigInt64Array.from([BigInt(SAMPLE_RATE)]), []);
/** A fresh Silero VAD for each order, as the phone's `vad()`. */
function vad() {
	return new Vad(async (input, state) => {
		const out = await silero.run({
			input: new ort.Tensor('float32', input, [1, input.length]),
			state: new ort.Tensor('float32', state, [2, 1, 128]),
			sr: sampleRate
		});
		return {
			probability: (out.output!.data as Float32Array)[0] ?? 0,
			state: out.stateN!.data as Float32Array
		};
	});
}

interface Order {
	vad: Vad;
	end: SpeechEnd;
	early: EarlyHearing;
	chunks: Int16Array[];
	startedAt: number;
	/** Its phrase on hearing the word, waiting to know whether it is said, with the speech heard meanwhile. */
	greet: { at: number; wav: Uint8Array; speechMs: number } | null;
	/**
	 * How «sent» sounds: its beep (no phrase set); none, its phrase was said («¿Sí?», it was heard);
	 * soft, there was one but it was not said (the order came in one go): a sign it was heard.
	 */
	sent: 'beep' | 'none' | 'soft';
	/**
	 * Opened by itself after an answer (a question, by what was learned, «Modo conversación»), not by
	 * the wake word: within a talk, without beeps (2026-11-02): neither «sent» nor «nothing said»;
	 * nothing said is the talk's end, with its beep (`endTalk`).
	 */
	quietEnd: boolean;
	/** After a question of «Compañía» (#469): what is said goes to Seilide as its answer. */
	companion: boolean;
}

let order: Order | null = null;
/**
 * How loud the last wake word came (#361): the listening without the word after an answer (a
 * question, «Modo conversación») takes only a voice as loud as that one, not a TV further away.
 */
let wordDb: number | null = null;
/**
 * Twice, before the first answer of the «Modelo para conversar» in a talk: another voice, thinking.
 * Once per talk (from the wake word on), not before each of its answers.
 */
const DEEP_HZ = 988;
let deepSaid = false;
/** The talk is over: it stopped listening, and takes only the word now (`endTalk`). */
const END_HZ = 523;
/** An order on its way to the server: no other until it answers (but with `BARGE_IN`). */
let busy = false;
/** Each answer's turn: one cut by the wake word (`BARGE_IN`) sees a newer one and stops. */
let talk = 0;
let quietUntil = 0;
/** The highest score of an attempt (over half the threshold), logged once it falls. */
let attempt = 0;
/** The microphone's last levels, for the word's (`WORD_MS`). */
const recent: { at: number; dbfs: number }[] = [];

async function step(chunk: Float32Array) {
	if (changeWordNow) {
		changeWordNow();
		changeWordNow = null;
	}
	const now = Date.now();
	let sum = 0;
	for (let i = 0; i < chunk.length; i++) sum += (chunk[i]! / 32768) ** 2;
	recent.push({ at: now, dbfs: 10 * Math.log10(sum / chunk.length || 1e-9) });
	while (recent[0]!.at < now - WORD_MS) recent.shift();

	// Always through the detector, as in the browser: its buffers stay continuous.
	const scores = await detector.push(chunk);
	if (order) return listen(order, chunk, now);
	for (const [score = 0] of scores) {
		if (score >= THRESHOLD / 2) attempt = Math.max(attempt, score);
		else if (attempt) {
			log(`Palabra: ${attempt.toFixed(2)} · ${attempt >= THRESHOLD ? 'saltó' : 'no llegó'}`);
			attempt = 0;
		}
		if (score >= THRESHOLD && now >= quietUntil && !order && (!busy || BARGE_IN)) {
			// Said by whoever gives the order, as near: how loud their voice comes.
			const voiceDb = Math.max(...recent.map((r) => r.dbfs));
			// Over its own answer (`BARGE_IN`): that one is dropped, and what it says is cut.
			if (busy) {
				talk++;
				busy = false;
				hush();
				log(`«${WAKE_WORDS[model]}» (${score.toFixed(2)}) mientras hablaba o pensaba: cortado`);
			}
			log(`«${WAKE_WORDS[model]}» (${score.toFixed(2)}): escuchando (la palabra a ${db(voiceDb)})`);
			wordDb = voiceDb;
			// A new talk: the conversation's model is announced again, the first time.
			deepSaid = false;
			begin(voiceDb);
		}
	}
}

/**
 * Listening for an order: after the word, at its level (`voiceDb`); after a question, with no word,
 * set by the first speech, and longer to start (`waitMs`).
 */
/**
 * `hz`: its beep, only after the wake word: listening again by itself after an answer (a question,
 * by what was learned, «Modo conversación») has none, as the person knows the talk goes on
 * (2026-11-02). `conversation`: opened by itself after an answer (#361).
 */
function begin(
	voiceDb: number | null,
	waitMs = SPEECH_END.waitMs,
	hz: number | null = 880,
	conversation = false,
	companion = false
) {
	// As touching the phone: what rings stops, and the order may be about it («quítalo»).
	if (alarms.ringing.length) {
		hush();
		stopAlarms().then(
			(n) => log(`Parados: ${n}`),
			(err) => log(`No se pudieron parar: ${err instanceof Error ? err.message : String(err)}`)
		);
	}
	// Its attempt ends here: what it reached, with the order and not after it.
	attempt = 0;
	duck(true);
	// After the word, its phrase instead of the beep, if the family wants and it is recorded; only
	// with its echo cancelled, as it goes on listening meanwhile (a pause after the word, and the
	// order came under the phrase and was lost, 2026-11-08).
	const phrase = hz !== null && speakerName && cancelsEcho ? greeting() : null;
	if (hz !== null && !phrase) void beep(hz);
	order = {
		vad: vad(),
		end: new SpeechEnd(
			{ ...SPEECH_END, silenceMs: SILENCE_MS, marginDb: MARGIN_DB, waitMs },
			voiceDb
		),
		early: new EarlyHearing(serverReady ? EARLY_MS : 0, timedHearEarly),
		chunks: [],
		startedAt: Date.now(),
		greet: phrase && { at: Date.now() + GREET_WAIT_MS, wav: phrase, speechMs: 0 },
		sent: phrase ? 'soft' : 'beep',
		quietEnd: conversation || hz === null,
		companion
	};
}

async function listen(current: Order, chunk: Float32Array, now: number) {
	current.chunks.push(Int16Array.from(chunk));
	for (const { probability, dbfs } of await current.vad.push(chunk)) {
		if (current.greet && probability >= 0.5) current.greet.speechMs += VAD_FRAME_MS;
		const said = current.end.frame(probability, dbfs);
		if (said !== 'listening') return finish(current, said);
		const audio = () => toWav(joined(current.chunks));
		if (current.early.update(current.end.quietMs, audio)) log('Seguía hablando: se vuelve a oír');
	}
	if (current.greet) {
		if (current.greet.speechMs >= GREET_SPEECH_MS) {
			log(`Ya hablaba (${current.greet.speechMs} ms de voz): sin la frase`);
			current.greet = null;
		} else if (now >= current.greet.at) greet(current);
	}
	if (now - current.startedAt >= MAX_MS) return finish(current, 'done');
}

/**
 * Its phrase on hearing the word, said while it goes on listening: the microphone cancels it, and
 * an order said over it is the order. Its wait for the order (`waitMs`) counts from the word.
 */
function greet(current: Order) {
	const wav = current.greet!.wav;
	current.greet = null;
	current.sent = 'none';
	void play(wav);
}

/**
 * The talk over for good, an order answered or the listening after it run out: its beep, with
 * the music still low, unless something rings. A new order meanwhile keeps the music low.
 */
async function endTalk() {
	if (!alarms.ringing.length) await beep(END_HZ);
	if (!order) duck(false);
}

async function finish(current: Order, said: 'done' | 'nothing') {
	order = null;
	quietUntil = Date.now() + QUIET_MS;
	if (current.companion) return companionAnswered(current, said);
	const { voiceDb, backgroundDb, backgroundMs, capped } = current.end.report;
	const seconds = (current.chunks.length * CHUNK) / SAMPLE_RATE;
	if (said === 'nothing') {
		if (current.quietEnd) {
			log(`Sin la palabra: nada más dicho en ${seconds.toFixed(1)} s`);
			return endTalk();
		}
		duck(false);
		void beep(440);
		return log(`Nada dicho en ${seconds.toFixed(1)} s`);
	}
	const background =
		backgroundDb === null
			? 'nada de fondo'
			: `de fondo ${db(backgroundDb)} (${(backgroundMs / 1000).toFixed(1)} s sin contar)`;
	const how = capped ? 'por tiempo' : 'por silencio';
	log(`Orden de ${seconds.toFixed(1)} s, ${how}: tu voz ${db(voiceDb)}, ${background}`);
	const wav = toWav(joined(current.chunks));
	if (!current.quietEnd && current.sent !== 'none') void beep(660, current.sent === 'soft');
	await keep(wav);
	// Not waited for here: the microphone goes on through the detector meanwhile.
	if (serverReady) void respond(wav, current.early.heard);
	else duck(false);
}

function joined(chunks: Int16Array[]) {
	const samples = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
	let at = 0;
	for (const c of chunks) {
		samples.set(c, at);
		at += c.length;
	}
	return samples;
}

/** `hearEarly`, with its time in the log, to compare with the order's end. */
async function timedHearEarly(wav: Uint8Array, signal: AbortSignal) {
	const started = Date.now();
	const text = await hearEarly(wav, signal);
	if (!signal.aborted)
		log(`Oído antes de acabar, en ${Date.now() - started} ms: ${text ? 'sí' : 'no'}`);
	return text;
}

/**
 * To the server, and its answer to the log and aloud; not heard meanwhile, it is busy. If the AI
 * takes long, a phrase meanwhile («Vale»), and the answer after it.
 */
async function respond(wav: Uint8Array, heard: Promise<string | null> | null = null) {
	busy = true;
	const mine = ++talk;
	/** Cut by the wake word meanwhile (`BARGE_IN`): nothing more of it is said or done. */
	const cut = () => mine !== talk;
	const started = Date.now();
	let waiting: ReturnType<typeof setTimeout> | undefined;
	let saidFiller: Promise<void> = Promise.resolve();
	/** When the phrase meanwhile started, if it did: to log how long the answer waited for it. */
	let fillerAt: number | null = null;
	/** Its answer asked something: listened for at once, without the word. */
	let asked = false;
	/** Done by what the voice had learned: listened for a moment, for a correction. */
	let assumed = false;
	/** «Modo conversación» (#361): listened for a moment after it, without the word. */
	let talking = false;
	/** Its low beep sounded (not understood, an error): that one already ends the talk. */
	let endSaid = false;
	try {
		/**
		 * Its phrase meanwhile, once: after `FILLER_AFTER_MS`, or as soon as Seilide says it will be
		 * slow, and why (looking something up: one of its search phrases).
		 */
		const meanwhile = (why?: SlowWhy) => {
			clearTimeout(waiting);
			if (cut() || fillerAt !== null) return;
			fillerAt = Date.now();
			saidFiller = sayFiller(why);
		};
		const done = await sendOrder(
			wav,
			() => {
				waiting = setTimeout(meanwhile, FILLER_AFTER_MS);
			},
			heard,
			(why) => {
				log(`Seilide: va a tardar${why === 'search' ? ', busca' : ''}`);
				meanwhile(why);
			}
		);
		clearTimeout(waiting);
		if (cut()) return;
		const ms = Date.now() - started;
		if (!done) {
			log(`No se entendió nada (${ms} ms)`);
			endSaid = true;
			await beep(440);
		} else {
			const actions = done.reply.actions.map((a) => a.kind).join(', ') || 'ninguna';
			// What Seilide looked at or did for it (web_search, do_now…), to read the log without Seilide's.
			const used = done.reply.used?.join(', ') || 'nada';
			log(`«${done.text}» → «${done.reply.reply}» (usó: ${used}; acciones: ${actions}; ${ms} ms)`);
			asked = done.reply.expectsAnswer;
			assumed = done.reply.listenAfter === true;
			talking = done.reply.conversation === true;
			// Asked even without a speaker: the server may say it through Snapcast.
			if (done.reply.reply) {
				let voice: Uint8Array | null;
				try {
					voice = await speech(done.reply.reply);
					if (cut()) return;
				} catch (err) {
					// Done, but not said: the phrase kept for it (fallback.ts).
					log(`Sin voz para la respuesta: ${err instanceof Error ? err.message : String(err)}`);
					await saidFiller;
					await sayFallback(fallbackFor(done.reply.reply, done.reply.actions.length, err));
					return;
				}
				if (!voice) log(`Dicho por Snapcast (${Date.now() - started} ms desde la orden)`);
				else if (speakerName) {
					// Read while the phrase sounded; said after it.
					const ready = Date.now();
					await saidFiller;
					if (cut()) return;
					const waited = Date.now() - ready;
					const filled =
						fillerAt === null
							? ''
							: `; frase de espera a los ${fillerAt - started} ms, la respuesta esperó ${waited} ms por ella`;
					log(`Dicho en voz (${Date.now() - started} ms desde la orden${filled})`);
					// Answered by the conversation's model, the first time in this talk: two quick beeps.
					if (done.reply.deep && !deepSaid) {
						deepSaid = true;
						await beep(DEEP_HZ, true);
						await beep(DEEP_HZ, true);
						if (cut()) return;
					}
					await play(voice);
				}
			}
		}
	} catch (err) {
		if (cut()) return;
		log(`El servidor no respondió: ${err instanceof Error ? err.message : String(err)}`);
		// Not reached, or too slow: no connection. An answer with an error (its path and status):
		// the low beep, not «sin conexión».
		// Without credit (or the key expired): its recorded phrase, said why.
		const refused = refusedFallback(err);
		if (refused) {
			endSaid = true;
			await sayFallback(refused);
		} else if (err instanceof Error && err.message.startsWith('/api/')) {
			endSaid = true;
			await beep(440);
		} else await sayFallback('offline');
	} finally {
		clearTimeout(waiting);
		// Cut: the new order goes on, without this one's listening after it.
		if (!cut()) {
			busy = false;
			quietUntil = Date.now() + QUIET_MS;
			// Without the word: only a voice as loud as the last word's (#361), not a TV further away.
			if (asked && !order) {
				log(`Pregunta: escuchando la respuesta ${FOLLOW_UP_MS / 1000} s`);
				begin(wordDb, FOLLOW_UP_MS, null);
			} else if (assumed && !order) {
				log(`Por lo aprendido: escuchando ${AFTER_LEARNED_MS / 1000} s por si lo corrige`);
				begin(wordDb, AFTER_LEARNED_MS, null);
			} else if (talking && !order && !alarms.ringing.length) {
				log(`Conversación: escuchando ${CONVERSATION_MS / 1000} s sin la palabra`);
				begin(wordDb, CONVERSATION_MS, null, true);
			} else if (endSaid) duck(false);
			else await endTalk();
		}
	}
}

/**
 * After a question of «Compañía» (#469): what was said to Seilide, which judges it (an answer, or
 * the TV?) and says what to say back. Nothing said: nothing sent, Seilide asks again later.
 */
async function companionAnswered(current: Order, said: 'done' | 'nothing') {
	const seconds = (current.chunks.length * CHUNK) / SAMPLE_RATE;
	if (said === 'nothing') {
		duck(false);
		return log(`Compañía: nada dicho en ${seconds.toFixed(1)} s`);
	}
	busy = true;
	try {
		const wav = toWav(joined(current.chunks));
		await keep(wav);
		const { text, reply } = await answerCompanion(wav);
		log(`Compañía: «${text}» → «${reply || '(no es una respuesta)'}»`);
		if (reply) {
			const voice = await speech(reply);
			if (voice && speakerName) await play(voice);
		}
	} catch (err) {
		log(`Compañía, sin respuesta de Seilide: ${err instanceof Error ? err.message : String(err)}`);
	} finally {
		busy = false;
		quietUntil = Date.now() + QUIET_MS;
		duck(false);
	}
}

/** A phrase while the AI thinks: on its speaker, or through Snapcast by the server. Never fails. */
async function sayFiller(why?: SlowWhy) {
	try {
		log(`La IA tarda: frase de ${why === 'search' ? 'búsqueda' : 'espera'}`);
		const voice = await filler(why);
		if (voice && speakerName) await play(voice);
	} catch (err) {
		log(`Sin frase de espera: ${err instanceof Error ? err.message : String(err)}`);
	}
}

/** Altavoces (#751): its snapserver watched, what it plays told to Seilide, and its orders done. */
const speakers = createSnapControl({
	report: reportSpeakers,
	answer: reportSpeakerOrder,
	log
});

/** The music house (#762): Seilide's calls to it, made in the home's network. */
const houseCalls = createHouseCalls({ answer: reportHouseCall, log });

/** What rings where it is, as the server says (#241): all of it, and what it says itself. */
const firstAlarms: Ringing = { ringing: [], play: [] };
let alarms: Ringing = firstAlarms;
let ringing = false;
if (serverReady)
	void followAlarms((state) => {
		const was = alarms;
		alarms = state;
		followWord(state.wakeWord);
		// Its own phrases, in the family's voice: again only if it changed, or one is missing.
		// And what it says on hearing its word, if it changed.
		const greetingsChanged =
			(state.greetings ?? []).join('\n') !== (was.greetings ?? []).join('\n');
		if (
			state.voice !== was.voice ||
			state.language !== was.language ||
			greetingsChanged ||
			was === firstAlarms
		)
			void keepFallbacks(state.voice ?? null, state.greetings ?? [], state.language);
		if ('hearing' in state) setHearing(state.hearing ?? null);
		// Only Seilide says it: a house's satellite keeps the snapclient it has, if any.
		if ('snapserver' in state) {
			followSnapserver(state.snapserver ?? null, state.name ?? null, state.snapclientId ?? null);
			speakers.follow(state.snapserver ?? null);
		}
		if (state.speakerOrders?.length) void speakers.doOrders(state.speakerOrders);
		if (state.houseCalls) void houseCalls.doCalls(state.houseCalls);
		if (state.ringing.join() !== was.ringing.join())
			log(state.ringing.length ? `Sonando: ${state.ringing.join(', ')}` : 'Nada sonando');
		// Only what rings: an answer or a «buenos días» playing now goes on.
		if (!state.play.length) hushRinging();
		else void ring();
		void sayOnce();
		doPlugTasks(state.plugTasks ?? []);
		if ('plugGuards' in state) plugRules.setGuards(state.plugGuards);
		if (state.plugRules) {
			const r = plugRules.offer(state.plugRules);
			if (r.why) log(`Reglas de enchufes no tomadas: ${r.why}`);
			if (r.taken) beatNow();
		}
	});

/** Who may order the plugs (#643): the devices given here, and the plugs Seilide may switch alone. */
const trust = createTrust(process.env.TRUST_FILE ?? '/data/seguridad.json');

// The plugs through the satellite (#643): their WebSocket here, on to Seilide; and its page /alta.
const relay =
	serverReady && plugAddressStart && process.env.SATELLITE_KEY
		? startRelay({
				upstream: plugAddressStart,
				key: process.env.SATELLITE_KEY,
				trust,
				log,
				page: altaPage(
					trust,
					passwordGate(process.env.ALTA_CLAVE || null),
					// Made below: asked when the page is used.
					{ signer: () => plugRules.signer(), forgetSigned: (fps) => plugRules.forgetSigned(fps) },
					log
				),
				// Called once a plug is here, after plugRules below exists.
				guardOf: (id) => plugRules.guard(id),
				clockOk: () => clockOk()
			})
		: null;

/** The plug rules it keeps (#651): signed by a device, or said here; done here (phase 3). */
const plugRules = createRules({
	file: process.env.RULES_FILE ?? '/data/reglas.json',
	trust,
	orderAgo,
	ownPlug: (id) => relay?.hasPlug(id) ?? false,
	log
});
const runner = createRunner({
	rules: plugRules,
	switchPlug: async (id, on, minutes) => {
		if (!relay) throw new Error('sin enchufes en este satélite');
		await relay.switchPlug(id, on, minutes);
	},
	clockOk,
	send: reportRules,
	log
});
if (relay) {
	relay.onCycle((id, event) => runner.cycle(id, event));
	relay.onAsked((id, rule) => runner.asked(id, rule));
	runner.start();
}

// Its beat, every minute (#469); with its fingerprint and its rules' version (#651).
const beatNow = startBeats(
	() => {
		const ip = homeAddress();
		return ip ? pageAddress(ip) : null;
	},
	() => ({ fp: trust.fp, reglas: plugRules.version() })
);

/** The plug tasks taken already (#396), by their id: not again while the server still sends them. */
const plugTasksTaken = new Set<string>();

/** Plugs to find or set up (#396), each once, answered to Seilide. */
function doPlugTasks(tasks: PlugTask[]) {
	for (const task of tasks) {
		if (plugTasksTaken.has(task.id)) continue;
		plugTasksTaken.add(task.id);
		const enrol = doEnrolTask(task, trust, orderAgo);
		if (enrol) {
			log(
				task.kind === 'abrir-alta'
					? `Alta de aparatos: ${enrol.problem ?? `abierta en ${enrol.url ?? 'su página'}`}`
					: task.kind === 'bloquear'
						? `Enchufes: ${enrol.problem ?? 'bloqueados'}`
						: task.kind === 'olvidar'
							? `Un aparato se va: ${enrol.problem ?? 'quitado'}`
							: `Alta de un aparato: ${enrol.problem ?? 'hecha'}`
			);
			void reportPlugTask(enrol).catch(() => {});
			continue;
		}
		if (task.kind !== 'buscar' && task.kind !== 'configurar') continue;
		log(task.kind === 'buscar' ? 'Busca enchufes' : `Configura el enchufe ${task.deviceId}`);
		void doPlugTask(task, plugAddressStart)
			.then((result) => {
				if (result.problem) log(`Enchufes: ${result.problem}`);
				return reportPlugTask(result);
			})
			.catch((err) =>
				log(
					`Enchufes, sin respuesta a Seilide: ${err instanceof Error ? err.message : String(err)}`
				)
			);
	}
}

/** What it has said once already (#331), by its id: not again while the server still sends it. */
const said = new Set<string>();
let saying = false;

/**
 * What it is to say once (a rule's notice, #331): a «din-don» and the words, one after another,
 * never over an order being heard or answered nor over what rings; then the server is told.
 */
async function sayOnce() {
	if (saying) return;
	saying = true;
	try {
		for (;;) {
			const next = (alarms.say ?? []).find((s) => !said.has(s.id));
			if (!next) break;
			if (order || busy || ringing) {
				await sleep(RING_PAUSE_MS);
				continue;
			}
			said.add(next.id);
			log(`Dice una vez: ${next.text}`);
			try {
				const voice = await speech(next.text, { chime: true, language: alarms.language });
				if (voice) await play(voice);
				// A question of «Compañía» (#469): its answer listened for, without the word.
				if (next.listen && !order) {
					log(`Compañía: escuchando la respuesta ${COMPANION_LISTEN_MS / 1000} s`);
					begin(null, COMPANION_LISTEN_MS, null, false, true);
				}
			} catch (err) {
				log(`Sin voz para decirlo: ${err instanceof Error ? err.message : String(err)}`);
			}
			await saidOnce(next.id).catch((err) =>
				log(`No se pudo decir que ya lo dijo: ${err instanceof Error ? err.message : String(err)}`)
			);
		}
	} finally {
		saying = false;
	}
}

/**
 * What it has to say itself (not through Snapcast): a «din-don» and its name (as the AI wrote it),
 * again and again with a pause, until it is stopped («hola casita», the Agenda) or for
 * `RING_MAX_MS`. Never over an order being heard or answered.
 */
async function ring() {
	if (ringing) return;
	ringing = true;
	const started = Date.now();
	// Asked for once while it rings the same: then said again as it came, not asked each time.
	type Said = { text: string; voice: Uint8Array | null; failedAt: number };
	let said = null as Said | null;
	try {
		while (alarms.play.length && Date.now() - started < RING_MAX_MS) {
			if (!order && !busy) {
				const text = ownWords(alarms.language).ringing(alarms.play);
				const again =
					said?.text === text && (said.voice || Date.now() - said.failedAt < RING_RETRY_MS);
				if (!again) {
					try {
						said = {
							text,
							voice: await speech(text, { chime: true, language: alarms.language }),
							failedAt: 0
						};
					} catch (err) {
						log(`Sin voz para el aviso: ${err instanceof Error ? err.message : String(err)}`);
						said = { text, voice: null, failedAt: Date.now() };
					}
				}
				if (said?.voice && alarms.play.length) await play(said.voice, true);
				else if (alarms.play.length) {
					// No voice for it: at least its own «din-don».
					await beep(880, false, true);
					await beep(660, false, true);
				}
			}
			await sleep(RING_PAUSE_MS);
		}
	} finally {
		ringing = false;
	}
}

/** The order as a WAV, to hear what was cut; the oldest past `KEEP_ORDERS` deleted. */
async function keep(wav: Uint8Array) {
	try {
		await mkdir(ORDERS_DIR, { recursive: true });
		const name = `${new Date().toISOString().replace(/[:.]/g, '-')}.wav`;
		await writeFile(`${ORDERS_DIR}/${name}`, wav);
		const files = (await readdir(ORDERS_DIR)).filter((f) => f.endsWith('.wav')).sort();
		for (const old of files.slice(0, -KEEP_ORDERS)) await rm(`${ORDERS_DIR}/${old}`);
		log(`Guardada en ${ORDERS_DIR}/${name}`);
	} catch (err) {
		console.error('No se pudo guardar la orden', err);
	}
}

const mic = spawn(
	'arecord',
	['-D', MIC, '-f', 'S16_LE', '-r', `${MIC_RATE}`, '-c', `${MIC_CHANNELS}`, '-t', 'raw', '-q'],
	{ stdio: ['ignore', 'pipe', 'inherit'] }
);
const resampler = new Resampler(MIC_RATE);
const frameBytes = MIC_CHANNELS * 2;
// One chunk at a time: if one takes longer than 80 ms, the next waits its turn.
let queue = Promise.resolve();
let bytes = Buffer.alloc(0);
let samples: number[] = [];
mic.stdout.on('data', (data: Buffer) => {
	bytes = Buffer.concat([bytes, data]);
	const whole = Math.floor(bytes.length / frameBytes);
	// The channels mixed to one, or only the one chosen.
	const mono = new Float32Array(whole);
	for (let f = 0; f < whole; f++) {
		if (MIC_CHANNEL !== null) {
			mono[f] = bytes.readInt16LE(f * frameBytes + MIC_CHANNEL * 2);
			continue;
		}
		let sum = 0;
		for (let c = 0; c < MIC_CHANNELS; c++) sum += bytes.readInt16LE(f * frameBytes + c * 2);
		mono[f] = sum / MIC_CHANNELS;
	}
	bytes = bytes.subarray(whole * frameBytes);
	samples = samples.concat(resampler.push(mono));
	while (samples.length >= CHUNK) {
		const chunk = Float32Array.from(samples.splice(0, CHUNK));
		queue = queue.then(() => step(chunk)).catch((err) => console.error(err));
	}
});
mic.on('exit', (code) => {
	console.error(`arecord terminó (${code}): sin micrófono en ${MIC}`);
	process.exit(1);
});
for (const signal of ['SIGTERM', 'SIGINT'] as const)
	process.on(signal, () => {
		mic.kill();
		process.exit(0);
	});

// Before anything plays: the voice and the house's music go into it (#373).
startMix();
log(
	`Escuchando «${WAKE_WORDS[model]}» en ${MIC}, ${MIC_RATE} Hz × ${MIC_CHANNELS}${MIC_CHANNEL !== null ? ` (canal ${MIC_CHANNEL})` : ''} (umbral ${THRESHOLD}, margen ${MARGIN_DB} dB${BARGE_IN ? ', se le puede cortar hablando' : ''}); ${serverReady ? `órdenes a ${serverName}` : 'sin servidor: órdenes solo al log'}; ${speakerName ? `altavoz ${speakerName}` : 'sin altavoz'}`
);
