import { spawn } from 'node:child_process';
import { SAMPLE_RATE } from '../../packages/comun/src/wakeword.ts';
import { toWav } from '../../packages/comun/src/wakeword-recorder.ts';
import { output } from './mix.ts';

/**
 * The satellite's speaker (#223, phase 3): `aplay` on `SPEAKER`, an ALSA device such as
 * `plughw:CARD=Headphones` (the Pi's jack; `aplay -L` lists them). Without it, nothing sounds.
 */

const SPEAKER = process.env.SPEAKER || null;

export const speakerName = SPEAKER;

/** Where it plays: the speakers, or the mix that reaches them (mix.ts, #373). */
const DEVICE = output;

/** The `aplay` playing now, and those waiting: one at a time, as the device takes only one. */
let current: ReturnType<typeof spawn> | null = null;
/** Whether what plays now is what rings (its din-don and name), the only thing `hushRinging` cuts. */
let currentRings = false;
let queue = Promise.resolve();

/**
 * A WAV played to its end, after the ones before it; a speaker that fails is only logged, as the
 * order is done anyway. `rings`: what rings, which stops when it is no longer ringing.
 */
export function play(wav: Uint8Array, rings = false): Promise<void> {
	if (!SPEAKER) return Promise.resolve();
	const done = queue.then(() => playNow(wav, rings));
	queue = done;
	return done;
}

/** What is playing now, cut, whatever it is: its own answer, when the wake word is said over it. */
export function hush() {
	current?.kill();
}

/**
 * What rings, cut, when nothing rings any more; never an answer or a «buenos días» playing then:
 * Seilide's notices come on any change of the family's (a timer, a plug, what was said once), and
 * each one cut what was being said (2026-12-14, the «buenos días» cut in the middle).
 */
export function hushRinging() {
	if (currentRings) current?.kill();
}

function playNow(wav: Uint8Array, rings: boolean): Promise<void> {
	return new Promise((resolve) => {
		const aplay = spawn('aplay', ['-D', DEVICE!, '-q', '-'], {
			stdio: ['pipe', 'ignore', 'pipe']
		});
		current = aplay;
		currentRings = rings;
		let problem = '';
		aplay.stderr.on('data', (d: Buffer) => (problem += d.toString()));
		aplay.on('error', (err) => {
			console.error('aplay', err.message);
			current = null;
			resolve();
		});
		aplay.on('exit', (code, signal) => {
			if (code && !signal) console.error(`aplay terminó (${code}): ${problem.trim()}`);
			current = null;
			resolve();
		});
		aplay.stdin.on('error', () => {});
		aplay.stdin.end(wav);
	});
}

/**
 * As the phone's (wake-word.svelte.ts): 880 Hz heard, 660 sent, 440 nothing said; only here, 523
 * the talk over (`endTalk`, main.ts). `soft`: quieter
 * and shorter: the double beep before the «Modelo para conversar» answers (main.ts).
 */
export function beep(hz: number, soft = false, rings = false) {
	const samples = new Int16Array(Math.round(SAMPLE_RATE * (soft ? 0.08 : 0.15)));
	const loud = soft ? 2500 : 8000;
	for (let i = 0; i < samples.length; i++) {
		// Faded in and out: no click.
		const fade = Math.min(1, i / 160, (samples.length - i) / 160);
		samples[i] = Math.round(loud * fade * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE));
	}
	return play(toWav(samples), rings);
}
