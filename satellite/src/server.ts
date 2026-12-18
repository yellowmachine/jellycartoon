import { duckMix } from './mix.ts';
import type { OfferedRules } from './rules.ts';
import type { PlugGuard, RuleDone } from '../../packages/comun/src/plug-rules.ts';
import type {
	SnapOrder,
	SnapOrderResult,
	SnapStatus
} from '../../packages/comun/src/snap-control.ts';
import {
	HOUSE_CALL_CAN,
	type HouseCall,
	type HouseCallResult
} from '../../packages/comun/src/house-call.ts';
import {
	assistantTurn,
	HEARING_KEY_HEADER,
	SATELLITE_CAN_HEADER,
	type CompanionReply,
	HISTORY_IDLE_MS,
	HISTORY_TURNS,
	type DirectHearing,
	type PlugTask,
	type PlugTaskResult,
	VOICE_STREAM,
	type SlowWhy,
	type VoiceReply,
	type VoiceSlow,
	type VoiceTurn
} from '../../packages/comun/src/voice.ts';

/**
 * The house's server, as the phone's voice talks to it (#223, phase 2): what was said, transcribed
 * there (whisper), and the order done (the AI), with the satellite's key from Ajustes → Casa. The
 * last turns go with each, as the phone's (voice-client.svelte.ts), until a while without orders.
 */

const SERVER_URL = process.env.SERVER_URL?.replace(/\/+$/, '') || null;
const KEY = process.env.SATELLITE_KEY || null;

/** With both, orders go to the server; without them, only to the log, as in phase 1. */
export const serverReady = Boolean(SERVER_URL && KEY);
export const serverName = SERVER_URL;

/** Longer than this, the server is not answering: given up. */
const TIMEOUT_MS = 30_000;
/** Said through Snapcast, it answers once heard: Piper, and the whole answer read. */
const SPEECH_TIMEOUT_MS = 90_000;
/** Heard ahead of time: longer than this, it goes the usual way. */
const EARLY_TIMEOUT_MS = 5000;
/** The house's Whisper, directly (#430): longer than this, it goes through the server. */
const DIRECT_TIMEOUT_MS = 1000;

/** Seilide's: where to hear directly; null, through it. */
let hearing: DirectHearing | null = null;
export const setHearing = (where: DirectHearing | null) => {
	hearing = where;
};

/**
 * What was said, by the house's Whisper with nothing in between (#430). Null if it goes through the
 * server: no address, cut, too slow or failing. Empty if nothing was said.
 */
async function hearDirect(wav: Uint8Array, signal?: AbortSignal) {
	if (!hearing) return null;
	const started = Date.now();
	try {
		const timeout = AbortSignal.timeout(DIRECT_TIMEOUT_MS);
		const res = await fetch(hearing.url, {
			method: 'POST',
			headers: { [HEARING_KEY_HEADER]: hearing.key, 'content-type': 'audio/wav' },
			body: wav,
			signal: signal ? AbortSignal.any([timeout, signal]) : timeout
		});
		if (!res.ok) throw new Error(`${res.status}`);
		const { text } = (await res.json()) as { text: string };
		console.log(`Oído en la casa, directo, en ${Date.now() - started} ms`);
		return text;
	} catch (err) {
		if (!signal?.aborted)
			console.error(`Whisper directo: ${err instanceof Error ? err.message : String(err)}`);
		return null;
	}
}

/** The server answered, with an error: its status says which. */
export class ServerError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
	}
}

/**
 * Its clock, checked against Seilide's (#651): an answer's `Date` within CLOCK_SKEW_MS of its own,
 * since it started. A Pi has no clock with a battery: after a power cut without internet it starts
 * at the time it went off, and its rules at a time must wait until this.
 */
const CLOCK_SKEW_MS = 2 * 60_000;
let clockChecked = false;
export const clockOk = () => clockChecked;
function noteServerTime(date: string | null) {
	const at = date ? Date.parse(date) : NaN;
	if (!Number.isFinite(at)) return;
	const ok = Math.abs(Date.now() - at) <= CLOCK_SKEW_MS;
	if (ok !== clockChecked)
		console.log(ok ? 'Hora comprobada con Seilide' : 'La hora no cuadra con la de Seilide');
	clockChecked = ok;
}

async function request(
	path: string,
	body: Uint8Array | string,
	type: string,
	timeout = TIMEOUT_MS,
	extra: { signal?: AbortSignal; headers?: Record<string, string> } = {}
) {
	const res = await fetch(`${SERVER_URL}${path}`, {
		method: 'POST',
		headers: { 'x-api-key': KEY!, 'content-type': type, ...extra.headers },
		body,
		signal: extra.signal
			? AbortSignal.any([AbortSignal.timeout(timeout), extra.signal])
			: AbortSignal.timeout(timeout)
	});
	noteServerTime(res.headers.get('date'));
	if (!res.ok)
		throw new ServerError(`${path}: ${res.status} ${(await res.text()).slice(0, 200)}`, res.status);
	return res;
}

/** What its plug rules did, or why not (#651): to Seilide, which keeps it and tells. */
export async function reportRules(done: RuleDone[]) {
	if (!serverReady) throw new Error('sin servidor');
	await request('/api/satelite/reglas', JSON.stringify({ done }), 'application/json');
}

async function post<T>(path: string, body: Uint8Array | string, type: string): Promise<T> {
	return (await request(path, body, type)).json() as Promise<T>;
}

/**
 * The answer read aloud by the server's Piper, as a WAV; null if the server said it through
 * Snapcast (Ajustes → Casa), once heard. With `chime`, a timer's «din-don» before it. With
 * `language`, its own words, said in that language's voice (Seilide's, #647); an answer goes
 * without, as Seilide knows the language it gave it in. `keep`: one it keeps and says again and
 * again, which Seilide writes back first, as a voice sometimes says it twice.
 */
export async function speech(
	text: string,
	{
		chime = false,
		language,
		keep = false
	}: { chime?: boolean; language?: string; keep?: boolean } = {}
) {
	const body = JSON.stringify({
		text,
		chime,
		...(language ? { language } : {}),
		...(keep ? { keep } : {})
	});
	const res = await request('/api/voice/speak', body, 'application/json', SPEECH_TIMEOUT_MS);
	if (res.status === 204) return null;
	return new Uint8Array(await res.arrayBuffer());
}

let history: VoiceTurn[] = [];
let lastAt = 0;

/** When it last sent Seilide an order it heard itself: «añade un aparato» counts only then (#643). */
let orderSentAt = 0;
export const orderAgo = () => Date.now() - orderSentAt;

/**
 * One of the phrases said while the AI thinks («Vale», Ajustes → Casa), as `speech`'s: a WAV, or
 * null if the server said it through Snapcast (at once) or there are none. Looking something up
 * (`why`), one of those for searching («Déjame que lo busque»), if Seilide has one.
 */
export async function filler(why?: SlowWhy) {
	const body = JSON.stringify({ filler: true, ...(why && { why }) });
	const res = await request('/api/voice/speak', body, 'application/json');
	if (res.status === 204) return null;
	return new Uint8Array(await res.arrayBuffer());
}

/**
 * What was said up to now, while it may still go on (early.ts): `x-early`, only if it costs nothing
 * (the house's Whisper), so a pause is not paid for. Never fails: null, it goes the usual way.
 */
export async function hearEarly(wav: Uint8Array, signal: AbortSignal) {
	const direct = await hearDirect(wav, signal);
	if (direct !== null) return direct.trim() ? direct : null;
	if (signal.aborted) return null;
	try {
		const res = await request('/api/voice/transcribe', wav, 'audio/wav', EARLY_TIMEOUT_MS, {
			signal,
			headers: { 'x-early': '1' }
		});
		if (res.status === 204) return null;
		const { text } = (await res.json()) as { text: string };
		return text?.trim() ? text : null;
	} catch {
		return null;
	}
}

/**
 * What was said and its answer; null if nothing was understood. `onHeard`, once it is known what
 * was said, as the AI starts on it. `heard`, what was heard ahead of time, if it was; without text,
 * the order is sent whole. Its timers and alarms the server keeps (#241): it tells the AI.
 */
export async function sendOrder(
	wav: Uint8Array,
	onHeard?: (text: string) => void,
	heard?: Promise<string | null> | null,
	/** Seilide's «va a tardar» (#373): the AI started something slow, as searching the web. */
	onSlow?: (why?: SlowWhy) => void
) {
	const text =
		(await heard) ??
		(await hearDirect(wav)) ??
		(await post<{ text: string }>('/api/voice/transcribe', wav, 'audio/wav')).text;
	if (!text?.trim()) return null;
	onHeard?.(text);
	orderSentAt = Date.now();
	if (Date.now() - lastAt > HISTORY_IDLE_MS) history = [];
	const res = await request(
		'/api/voice/command',
		JSON.stringify({ text, history }),
		'application/json',
		TIMEOUT_MS,
		{ headers: { accept: `${VOICE_STREAM}, application/json` } }
	);
	const reply = await readReply(res, onSlow);
	history = [...history, { role: 'user' as const, content: text }, assistantTurn(reply)].slice(
		-HISTORY_TURNS
	);
	lastAt = Date.now();
	return { text, reply };
}

/**
 * The order's answer: in parts (comun/voice.ts, VOICE_STREAM), «va a tardar» told as it comes and
 * the reply last; from a Seilide that does not send it so, the reply alone.
 */
export async function readReply(
	res: Response,
	onSlow?: (why?: SlowWhy) => void
): Promise<VoiceReply> {
	if (!res.body || !res.headers.get('content-type')?.includes(VOICE_STREAM))
		return (await res.json()) as VoiceReply;
	const decoder = new TextDecoder();
	let rest = '';
	let reply: VoiceReply | null = null;
	const take = (line: string) => {
		if (!line.trim()) return;
		const value = JSON.parse(line) as VoiceSlow | VoiceReply;
		if ('slow' in value) onSlow?.(value.why);
		else reply = value;
	};
	for await (const part of res.body) {
		rest += decoder.decode(part, { stream: true });
		for (let end = rest.indexOf('\n'); end >= 0; end = rest.indexOf('\n')) {
			take(rest.slice(0, end));
			rest = rest.slice(end + 1);
		}
	}
	take(rest + decoder.decode());
	if (!reply) throw new ServerError('/api/voice/command: terminó sin respuesta', 502);
	return reply;
}

/**
 * The living room's TV (mpv) lower while listening and answering, as from the phone. Without mpv
 * (404) or the server not answering, nothing: it only helps to hear the order.
 */
export function duck(on: boolean) {
	// And the PC's sound and the house's music in its own mix (#373), which needs no server.
	duckMix(on);
	if (!serverReady) return;
	post('/api/salon/bajar', JSON.stringify({ on }), 'application/json').catch(() => {});
}

/** What rings where the satellite is (#241): all of it, which «hola casita» stops; and what it says itself. */
export interface Ringing {
	ringing: string[];
	play: string[];
	/** Seilide's (#296): the snapserver it plays from, for its own snapclient; null, none. */
	snapserver?: string | null;
	/** And its name, for it to be known so there: «Dormitorio»; and its id there. */
	name?: string;
	snapclientId?: string;
	/**
	 * Seilide's (#331): what it is to say once, out loud (a rule's notice), by its id. With `listen`,
	 * a question of «Compañía» (#469): listened for after it, the answer sent (`answerCompanion`).
	 */
	say?: { id: string; text: string; listen?: boolean }[];
	/** Seilide's (#647): the language it says its own words in (own-words.ts); none, Spanish. */
	language?: string;
	/** Seilide's: which voice the family has, for its own phrases (fallback.ts). */
	voice?: string;
	/** Seilide's: what it says on hearing its word instead of the beep (fallback.ts); none, the beep. */
	greetings?: string[];
	/** Seilide's: the word of all the family's satellites; null, each its own (`WAKE_WORD`). */
	wakeWord?: string | null;
	/** Seilide's (#430): its house's Whisper, to go to directly; null, through the server. */
	hearing?: DirectHearing | null;
	/** Seilide's (#396): smart plugs to find or set up in the home's network. */
	plugTasks?: PlugTask[];
	/** Seilide's (#651): the plug rules for it to keep, signed or said here; null, none offered. */
	plugRules?: OfferedRules | null;
	/** Seilide's (#651): what stops each plug's rules (padlock, pause, long heat), by its Shelly id. */
	plugGuards?: Record<string, PlugGuard>;
	/** Seilide's (#751): orders on its snapserver, for Altavoces. */
	speakerOrders?: SnapOrder[];
	/** Seilide's (#762): calls to the family's music house, in the home's network. */
	houseCalls?: HouseCall[];
}

/** After a dropped channel, tried again this long after. */
const RETRY_MS = 5000;

/**
 * Its alarms and timers, as the server keeps them, live (/api/satelite/avisos, server-sent
 * events): `onState` with each change. Connected again whenever it drops (the server restarted,
 * the network), for good.
 */
export async function followAlarms(onState: (state: Ringing) => void): Promise<never> {
	for (;;) {
		try {
			const res = await fetch(`${SERVER_URL}/api/satelite/avisos`, {
				// What it can do: Seilide asks «Compañía»'s questions (#469) only to those that say so,
				// and tells its language (#647) to those that say its own words in it.
				headers: {
					'x-api-key': KEY!,
					accept: 'text/event-stream',
					// «altavoces» (#751): it watches its snapserver and does Seilide's orders on it.
					// And it calls the music house for Seilide (#762).
					[SATELLITE_CAN_HEADER]: `compania,idiomas,altavoces,${HOUSE_CALL_CAN}`
				}
			});
			if (!res.ok || !res.body) throw new Error(`${res.status}`);
			const decoder = new TextDecoder();
			let pending = '';
			for await (const chunk of res.body) {
				pending += decoder.decode(chunk, { stream: true });
				let end: number;
				while ((end = pending.indexOf('\n\n')) >= 0) {
					const event = pending.slice(0, end);
					pending = pending.slice(end + 2);
					const data = event
						.split('\n')
						.filter((line) => line.startsWith('data:'))
						.map((line) => line.slice(5).trim())
						.join('');
					if (data) onState(JSON.parse(data) as Ringing);
				}
			}
		} catch (err) {
			console.error('Sin canal de avisos:', err instanceof Error ? err.message : String(err));
		}
		await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
	}
}

/** «Hola casita» while something rings: it stops (#241). How many. */
export async function stopAlarms() {
	const res = await request('/api/satelite/avisos/parar', '{}', 'application/json');
	return ((await res.json()) as { stopped: number }).stopped;
}

/** Said once (#331): the server forgets it. */
export async function saidOnce(id: string) {
	await request('/api/satelite/avisos/dicho', JSON.stringify({ id }), 'application/json');
}

/**
 * Where its Seilide takes plugs (#396), `ws(s)://…/api/enchufe/`: the only address it will point a
 * plug at, whatever it is told. Null without a server.
 */
export const plugAddressStart = SERVER_URL
	? `${SERVER_URL.replace(/^http/, 'ws')}/api/enchufe/`
	: null;

/** A plug task done (#396): what it found, or what went wrong. */
export async function reportPlugTask(result: PlugTaskResult) {
	await request('/api/satelite/enchufes', JSON.stringify(result), 'application/json');
}

/** What its snapserver plays now (#751), to Seilide, with which snapserver it is. */
export async function reportSpeakers(snapserver: string, status: SnapStatus) {
	await request(
		'/api/satelite/altavoces',
		JSON.stringify({ snapserver, status }),
		'application/json'
	);
}

/** An order on its snapserver (#751), done or why not. */
export async function reportSpeakerOrder(result: SnapOrderResult) {
	await request('/api/satelite/altavoces/orden', JSON.stringify(result), 'application/json');
}

/** A call to the music house (#762): what it answered, or why it was not reached. */
export async function reportHouseCall(result: HouseCallResult) {
	await request('/api/satelite/casa-musica', JSON.stringify(result), 'application/json');
}

/**
 * What was heard after a question of «Compañía» (#469), as text: Seilide judges it and says what to
 * say back (empty, nothing). Transcribed as an order is: the house's Whisper directly, or Seilide.
 */
export async function answerCompanion(wav: Uint8Array) {
	const text =
		(await hearDirect(wav)) ??
		(await post<{ text: string }>('/api/voice/transcribe', wav, 'audio/wav')).text;
	const { reply } = await post<CompanionReply>(
		'/api/satelite/compania',
		JSON.stringify({ text: text ?? '' }),
		'application/json'
	);
	return { text: text ?? '', reply };
}

/**
 * Every minute, a beat to Seilide (#469): there, for «Compañía». With it, the address of its page
 * of devices (#643), for Enchufes' link. Never fails.
 */
export function startBeats(
	page: () => string | null = () => null,
	/** Its fingerprint and the plug rules' version it keeps (#651), for Seilide to know. */
	more: () => { fp?: string; reglas?: number } = () => ({})
) {
	if (!serverReady) return () => {};
	const beat = () =>
		void request(
			'/api/satelite/latido',
			JSON.stringify({ alta: page() ?? undefined, ...more() }),
			'application/json'
		).catch((err) =>
			console.error(`Sin latido: ${err instanceof Error ? err.message : String(err)}`)
		);
	beat();
	setInterval(beat, 60_000).unref();
	/** One now: Seilide learns at once that the rules were taken. */
	return beat;
}
