import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

/**
 * The satellite's mix (#373), on only with `LINE_IN` or `ECHO_REFERENCE`: its voice, the house's
 * music and the line in (a PC's sound through a USB card) all play into `mezcla` (asound.conf, ALSA's
 * dmix on the kernel's loopback card), and alsaloop copies what was mixed to the speakers
 * (`SPEAKER`, at its own quality) and, in mono, to the microphone's echo reference, so the
 * reSpeaker XVF3800 cancels what the speakers play though they hang from another card. Without
 * either, nothing changes: each plays on `SPEAKER` as before, one at a time.
 */

const SPEAKER = process.env.SPEAKER || null;
const LINE_IN = process.env.LINE_IN || null;
const ECHO_REFERENCE = process.env.ECHO_REFERENCE || null;

/** Whether the mix is on: with speakers, and something more than them to feed. */
export const mixing = !!SPEAKER && !!(LINE_IN || ECHO_REFERENCE);

/**
 * Whether the microphone cancels what the satellite plays (its echo reference given): then it may
 * talk while it listens, as its phrase on hearing the word.
 */
export const cancelsEcho = mixing && !!ECHO_REFERENCE;

/** Where the voice plays: the mix, or the speakers themselves. */
export const output = mixing ? 'mezcla' : SPEAKER;

/** Where the house's music (snapclient) plays: the mix on its own volume, or as the voice. */
export const musicOutput = mixing ? 'mezcla_musica' : output;

/** The loopback's format, asound.conf's. */
const RATE = '48000';
/** How much each copy holds, in µs: little for the echo reference to follow what sounds. */
const LATENCY_US = '50000';
/** Stopped (a card unplugged), started again this long after. */
const RETRY_MS = 5000;
/** The same line of its log, again only after this long. */
const LOG_EVERY_MS = 60_000;

/**
 * One copy, kept running. Its clocks differ (the loopback's and each USB card's): alsaloop
 * resamples to follow them (sync 4, libsamplerate), `quality` its converter (0 best, 2 fastest).
 */
function loop(name: string, from: string, to: string, quality: number) {
	const said = new Map<string, number>();
	const start = () => {
		const child = spawn(
			'alsaloop',
			[
				'-C',
				from,
				'-P',
				to,
				'-r',
				RATE,
				'-c',
				'2',
				'-f',
				'S16_LE',
				'-t',
				LATENCY_US,
				'-S',
				'4',
				'-A',
				String(quality)
			],
			{ stdio: ['ignore', 'ignore', 'pipe'] }
		);
		createInterface({ input: child.stderr! }).on('line', (line) => {
			const now = Date.now();
			if (now - (said.get(line) ?? 0) < LOG_EVERY_MS) return;
			said.set(line, now);
			console.log(`mezcla (${name}): ${line}`);
		});
		child.on('error', (err) => console.error(`mezcla (${name})`, err.message));
		child.on('exit', (code, signal) => {
			console.error(
				`mezcla (${name}) terminó (${code ?? signal}): otra vez en ${RETRY_MS / 1000} s`
			);
			setTimeout(start, RETRY_MS);
		});
	};
	start();
}

/** The copies, started once: speakers, echo reference, line in. */
export function startMix() {
	if (!mixing) return;
	console.log(
		`Mezcla: altavoces ${SPEAKER}${ECHO_REFERENCE ? `, referencia del eco ${ECHO_REFERENCE}` : ''}${LINE_IN ? `, entrada ${LINE_IN}` : ''}`
	);
	loop('altavoces', 'mezcla_oida', SPEAKER!, 1);
	if (ECHO_REFERENCE) loop('referencia', 'mezcla_oida_mono', ECHO_REFERENCE, 2);
	// The house's music's volume control, made now, before its snapclient starts.
	makeControl('mezcla_musica');
	if (LINE_IN) {
		makeControl('mezcla_entrada');
		loop('entrada', LINE_IN, 'mezcla_entrada', 1);
	}
	// At full once the copy and the snapclient have them open, as softvol may start them lower.
	setTimeout(() => duckMix(false), 3000);
}

/**
 * A volume control, made by a moment of silence through it: ALSA locks it to whoever makes it
 * while they keep it open, and the copy or the snapclient would, so the satellite could not lower
 * it.
 */
function makeControl(pcm: string) {
	spawnSync('aplay', ['-q', '-D', pcm, '-t', 'raw', '-f', 'S16_LE', '-r', RATE, '-c', '2'], {
		input: Buffer.alloc((Number(RATE) / 10) * 4),
		timeout: 5000
	});
}

/** How much lower the line in and the house's music play while the satellite listens and answers. */
const DUCK_DB = 18;

/**
 * The line in and the house's music lower (`on`) or back at full: as the house lowers the living
 * room's mpv, here the PC's sound and the snapclient's, which come in through the mix; only in
 * this satellite, the rest of the house as it was. Without the mix, nothing; a failure, only logged.
 */
export function duckMix(on: boolean) {
	if (!mixing) return;
	const level = on ? `-${DUCK_DB}dB` : '0dB';
	setLevel('Musica', level);
	if (LINE_IN) setLevel('Entrada', level);
}

function setLevel(control: string, level: string) {
	const amixer = spawn('amixer', ['-q', '-c', 'Loopback', 'sset', control, '--', level], {
		stdio: ['ignore', 'ignore', 'pipe']
	});
	let problem = '';
	amixer.stderr!.on('data', (d: Buffer) => (problem += d.toString()));
	amixer.on('error', (err) => console.error('amixer', err.message));
	amixer.on('exit', (code) => {
		if (code) console.error(`mezcla: no se pudo poner «${control}» a ${level}: ${problem.trim()}`);
	});
}
