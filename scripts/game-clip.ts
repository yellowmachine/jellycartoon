/**
 * Plays a retro game by itself, without a screen or sound and faster than real time, and keeps its
 * picture as a video without loss (#817): the app (game-clips.ts) cuts from it the seconds with
 * the most movement. A program of its own, not part of the app: a libretro core is native code
 * that may crash with a bad ROM, and must not take the app with it.
 *
 *   bun scripts/game-clip.ts '{"core": "….so", "rom": "…", "output": "….mkv", …}'
 *
 * It speaks to the core with libretro's API (https://docs.libretro.com/development/cores/developing-cores/,
 * libretro.h) through Bun's FFI, and prints one line of JSON: the `Take` below.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { CFunction, CString, dlopen, FFIType, JSCallback, ptr, read, toArrayBuffer } from 'bun:ffi';

interface Order {
	core: string;
	rom: string;
	output: string;
	/** Where the core looks for a system's files, and may write: an empty folder. */
	folder: string;
	/** Seconds played, and from which one the picture is kept. */
	seconds: number;
	from: number;
	/** How many seconds the clip will have. */
	length: number;
	/** `solo`, nothing is touched: its demo. `botones`: Start, the buttons and the cross. */
	play: 'solo' | 'botones';
	system: string;
	/** An Amstrad disk's list of files: the place of the one to run. */
	place: number | null;
}

/** What the app needs to cut the clip. */
export interface Take {
	/** From 0 (still) to 1: how much the best seconds move. */
	score: number;
	/** Where they start in the video, in seconds. */
	start: number;
	/** The picture's width over its height, once turned. */
	aspect: number;
	/** Quarter turns to the left the picture needs (a vertical arcade screen). */
	rotation: number;
}

const order: Order = JSON.parse(process.argv[2]!);

// libretro.h's RETRO_ENVIRONMENT_*: only those answered.
const ENV = {
	SET_ROTATION: 1,
	GET_CAN_DUPE: 3,
	SET_PIXEL_FORMAT: 10,
	SET_KEYBOARD_CALLBACK: 12,
	GET_SYSTEM_DIRECTORY: 9,
	GET_VARIABLE: 15,
	SET_VARIABLES: 16,
	GET_VARIABLE_UPDATE: 17,
	GET_SAVE_DIRECTORY: 31,
	SET_SYSTEM_AV_INFO: 32,
	SET_GEOMETRY: 37
} as const;
const JOYPAD = 1;
const KEYBOARD = 3;
const PAD = { B: 0, Y: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8 } as const;

const { symbols: lib } = dlopen(order.core, {
	retro_set_environment: { args: [FFIType.ptr], returns: FFIType.void },
	retro_set_video_refresh: { args: [FFIType.ptr], returns: FFIType.void },
	retro_set_audio_sample: { args: [FFIType.ptr], returns: FFIType.void },
	retro_set_audio_sample_batch: { args: [FFIType.ptr], returns: FFIType.void },
	retro_set_input_poll: { args: [FFIType.ptr], returns: FFIType.void },
	retro_set_input_state: { args: [FFIType.ptr], returns: FFIType.void },
	retro_init: { args: [], returns: FFIType.void },
	retro_get_system_info: { args: [FFIType.ptr], returns: FFIType.void },
	retro_get_system_av_info: { args: [FFIType.ptr], returns: FFIType.void },
	retro_set_controller_port_device: { args: [FFIType.u32, FFIType.u32], returns: FFIType.void },
	retro_load_game: { args: [FFIType.ptr], returns: FFIType.bool },
	retro_run: { args: [], returns: FFIType.void }
});

/** Text the core keeps pointing at: never collected. */
const kept: Uint8Array[] = [];
function text(value: string) {
	const bytes = Buffer.from(`${value}\0`);
	kept.push(bytes);
	return ptr(bytes);
}
const at = (pointer: number, bytes: number) =>
	new DataView(toArrayBuffer(pointer as never, 0, bytes));

const folder = text(order.folder);
const options = new Map<string, number>();
/** 0, 0RGB1555; 1, XRGB8888; 2, RGB565. */
let pixels = 0;
let rotation = 0;
let aspect = 0;
/** How the core hears the keyboard, if it wants to be told of each key. */
let tellKey: ((down: boolean, key: number, character: number, modifiers: number) => void) | null =
	null;

/** `struct retro_game_geometry`: base and largest size, and the aspect ratio (0, its size's). */
function geometry(pointer: number) {
	const view = at(pointer, 20);
	const ratio = view.getFloat32(16, true);
	aspect = ratio > 0 ? ratio : view.getUint32(0, true) / view.getUint32(4, true);
}

function environment(command: number, data: number): boolean {
	switch (command & 0xffff) {
		case ENV.SET_ROTATION:
			rotation = read.u32(data as never, 0) % 4;
			return true;
		case ENV.GET_CAN_DUPE:
			at(data, 1).setUint8(0, 1);
			return true;
		case ENV.GET_SYSTEM_DIRECTORY:
		case ENV.GET_SAVE_DIRECTORY:
			at(data, 8).setBigUint64(0, BigInt(folder), true);
			return true;
		case ENV.SET_PIXEL_FORMAT:
			pixels = read.i32(data as never, 0);
			return true;
		case ENV.SET_KEYBOARD_CALLBACK: {
			const heard = read.ptr(data as never, 0);
			// retro_keyboard_event_t: down, RETROK_*, its character and the modifiers.
			if (heard)
				tellKey = CFunction({
					ptr: heard as never,
					args: [FFIType.bool, FFIType.u32, FFIType.u32, FFIType.u16],
					returns: FFIType.void
				}) as unknown as typeof tellKey;
			return true;
		}
		// The core's options as `name; default|other|…`, ended by an empty one: all at their default.
		case ENV.SET_VARIABLES:
			for (let i = 0; ; i += 16) {
				const key = read.ptr(data as never, i);
				if (!key) return true;
				const value = String(new CString(read.ptr(data as never, i + 8) as never));
				const first = value
					.slice(value.indexOf(';') + 1)
					.trim()
					.split('|')[0]!;
				options.set(String(new CString(key as never)), text(first));
			}
		// Never here: the loop returns.
		// falls through
		case ENV.GET_VARIABLE: {
			const value = options.get(String(new CString(read.ptr(data as never, 0) as never)));
			if (value === undefined) return false;
			at(data, 16).setBigUint64(8, BigInt(value), true);
			return true;
		}
		case ENV.GET_VARIABLE_UPDATE:
			at(data, 1).setUint8(0, 0);
			return true;
		case ENV.SET_SYSTEM_AV_INFO:
		case ENV.SET_GEOMETRY:
			geometry(data);
			return true;
		default:
			return false;
	}
}

/** The screen now, its rows one after another. */
let screen: { data: Uint8Array; width: number; height: number } | null = null;
function video(data: number, width: number, height: number, pitch: number) {
	// Null: the same as before.
	if (!data || !width || !height) return;
	const row = width * (pixels === 1 ? 4 : 2);
	const all = new Uint8Array(toArrayBuffer(data as never, 0, pitch * (height - 1) + row));
	const out = new Uint8Array(row * height);
	for (let y = 0; y < height; y++) out.set(all.subarray(y * pitch, y * pitch + row), y * row);
	screen = { data: out, width, height };
}

const held = new Set<number>();
const keys = new Set<number>();
const input = (port: number, device: number, _index: number, id: number) => {
	if ((device & 0xff) === JOYPAD) return port === 0 && held.has(id) ? 1 : 0;
	// Fuse asks for it at its third port.
	if ((device & 0xff) === KEYBOARD) return keys.has(id) ? 1 : 0;
	return 0;
};

const { ptr: P, u32, i16, bool } = FFIType;
const size = FFIType.u64_fast;
const callbacks = [
	new JSCallback(environment, { args: [u32, P], returns: bool }),
	new JSCallback((d, w, h, pitch) => video(d, w, h, Number(pitch)), {
		args: [P, u32, u32, size],
		returns: FFIType.void
	}),
	new JSCallback(() => {}, { args: [i16, i16], returns: FFIType.void }),
	new JSCallback((_data, frames) => frames, { args: [P, size], returns: size }),
	new JSCallback(() => {}, { args: [], returns: FFIType.void }),
	new JSCallback(input, { args: [u32, u32, u32, u32], returns: i16 })
];
lib.retro_set_environment(callbacks[0]!.ptr);
lib.retro_set_video_refresh(callbacks[1]!.ptr);
lib.retro_set_audio_sample(callbacks[2]!.ptr);
lib.retro_set_audio_sample_batch(callbacks[3]!.ptr);
lib.retro_set_input_poll(callbacks[4]!.ptr);
lib.retro_set_input_state(callbacks[5]!.ptr);
lib.retro_init();

// `struct retro_system_info`: three texts and whether it opens the file itself (need_fullpath).
const info = new Uint8Array(32);
lib.retro_get_system_info(ptr(info));
const opensFile = info[24] === 1;
const rom = opensFile ? null : new Uint8Array(await Bun.file(order.rom).arrayBuffer());
if (rom && !rom.length) throw new Error('El fichero está vacío');
// `struct retro_game_info`: path, data, size and meta.
const game = new BigUint64Array([
	BigInt(text(order.rom)),
	rom ? BigInt(ptr(rom)) : 0n,
	BigInt(rom?.length ?? 0),
	0n
]);
if (!lib.retro_load_game(ptr(game))) {
	console.error('El emulador no abre este juego');
	process.exit(2);
}
// Fuse's «Sinclair Keyboard», RETRO_DEVICE_SUBCLASS(RETRO_DEVICE_KEYBOARD, 0).
if (order.system === 'spectrum') lib.retro_set_controller_port_device(2, (1 << 8) | KEYBOARD);
// `struct retro_system_av_info`: the geometry, and the frames per second.
const av = new Uint8Array(40);
lib.retro_get_system_av_info(ptr(av));
geometry(ptr(av));
const fps = new DataView(av.buffer).getFloat64(24, true) || 60;

/** The same «random» every time, so a game always gives the same clip. */
let seed = 1;
const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const COMPUTERS = new Set(['amstrad', 'spectrum']);
/** RETROK_*: what old computers' games ask for to start. */
const START_KEYS = [48, 49, 32, 13, 115, 51, 101];

/** What is pressed in this frame, told to the core. */
function press(frame: number) {
	const down = new Set(keys);
	choose(frame);
	for (const key of down) if (!keys.has(key)) tellKey?.(false, key, 0, 0);
	for (const key of keys) if (!down.has(key)) tellKey?.(true, key, key, 0);
}
/** The frame when Start was last pressed to go on from a pause. */
let woken = 0;
function choose(frame: number) {
	held.clear();
	keys.clear();
	const t = frame / fps;
	if (order.place !== null) {
		// The disk's list: down to its file, and A; nothing is taken until it is drawn.
		const step = Math.floor((frame - 60) / 8);
		if (step >= 0 && step <= order.place && (frame - 60) % 8 < 4)
			held.add(step < order.place ? PAD.DOWN : PAD.A);
		if (step <= order.place) return;
	}
	if (order.play === 'solo' || t < 3) return;
	const beat = Math.floor(t * 2);
	const down = t * 2 - beat < 0.25;
	// Start only at first: later it would pause the game. On the Atari it begins again: once.
	const starting = order.system === 'atari2600' ? t < 4 : t < 25;
	if (starting && down) {
		if (beat % 4 === 0) held.add(PAD.START);
		if (beat % 4 === 2 && order.system === 'arcade') held.add(PAD.SELECT);
	}
	// A computer's tape takes its time to load, and then asks for a key: all along.
	if (down && beat % 2 === 0 && COMPUTERS.has(order.system))
		keys.add(START_KEYS[(beat >> 1) % START_KEYS.length]!);
	// Still for a while: paused by the last Start, or waiting for one.
	const quiet = changes.slice(-30);
	if (
		order.system !== 'atari2600' &&
		!starting &&
		frame - woken > 4 * fps &&
		quiet.length === 30 &&
		quiet.every((c) => c < STILL)
	)
		woken = frame;
	if (woken && frame - woken < 8) held.add(PAD.START);
	if (beat % 2 === 1 && down) held.add(beat % 4 === 1 ? PAD.B : PAD.A);
	if (frame % 24 === 0) {
		const c = chance();
		way =
			c < 0.45 ? PAD.RIGHT : c < 0.65 ? PAD.LEFT : c < 0.8 ? PAD.UP : c < 0.95 ? PAD.DOWN : null;
	}
	if (way !== null && t > 8) held.add(way);
}
let way: number | null = null;

/** Less than this is a still screen: a small character of an old computer moves little more. */
const STILL = 0.001;
/** Frames between two looks at how much has changed: 15 a second. */
const LOOK = 4;
/** Of the screen, what changes between two looks. */
const changes: number[] = [];
let before: Uint8Array | null = null;
function look(data: Uint8Array, width: number, height: number) {
	const step = pixels === 1 ? 4 : 2;
	let changed = 0;
	let seen = 0;
	if (before?.length === data.length)
		for (let y = 0; y < height; y += 2)
			for (let x = 0; x < width; x += 2) {
				const i = (y * width + x) * step;
				seen++;
				if (data[i] !== before[i] || data[i + 1] !== before[i + 1]) changed++;
			}
	changes.push(seen ? changed / seen : 0);
	before = data;
}

const FORMATS = ['rgb555le', 'bgr0', 'rgb565le'];
const first = Math.round(order.from * fps);
const last = Math.round(order.seconds * fps);
let width = 0;
let height = 0;
let encoder: ReturnType<typeof startEncoder> | null = null;
const startEncoder = () =>
	spawn(
		'ffmpeg',
		// prettier-ignore
		['-hide_banner', '-loglevel', 'error', '-y',
			'-f', 'rawvideo', '-pix_fmt', FORMATS[pixels]!, '-s', `${width}x${height}`, '-r', String(fps), '-i', '-',
			'-c:v', 'libx264rgb', '-preset', 'ultrafast', '-qp', '0', '-threads', '1', order.output],
		{ stdio: ['pipe', 'ignore', 'inherit'] }
	);

/** A screen of another size (a menu in high resolution) into the video's. */
function fitted(s: NonNullable<typeof screen>) {
	if (s.width === width && s.height === height) return s.data;
	const step = pixels === 1 ? 4 : 2;
	const out = new Uint8Array(width * height * step);
	for (let y = 0; y < height; y++) {
		const row = Math.floor((y * s.height) / height) * s.width;
		for (let x = 0; x < width; x++) {
			const from = (row + Math.floor((x * s.width) / width)) * step;
			for (let b = 0; b < step; b++) out[(y * width + x) * step + b] = s.data[from + b]!;
		}
	}
	return out;
}

for (let frame = 0; frame < last; frame++) {
	press(frame);
	lib.retro_run();
	if (frame < first || !screen) continue;
	const now: NonNullable<typeof screen> = screen;
	if (!encoder) {
		({ width, height } = now);
		encoder = startEncoder();
	}
	const data = fitted(now);
	if ((frame - first) % LOOK === 0) look(data, width, height);
	if (!encoder.stdin!.write(data)) await once(encoder.stdin!, 'drain');
}
if (!encoder) {
	console.error('El juego no enseña nada');
	process.exit(3);
}
const ended = once(encoder, 'close');
encoder.stdin!.end();
if ((await ended)[0] !== 0) process.exit(4);

/**
 * A look's worth: something moving counts by itself, and more the more it moves; a whole screen
 * that changes at once (a flash, another picture) counts little.
 */
const worth = (change: number) =>
	change < STILL ? 0 : change > 0.7 ? 0.2 : 0.5 + 0.5 * Math.min(1, change / 0.12);
const looks = Math.round((order.length * fps) / LOOK);
let best = 0;
let start = 0;
let sum = 0;
for (let i = 0; i < changes.length; i++) {
	sum += worth(changes[i]!);
	if (i >= looks) sum -= worth(changes[i - looks]!);
	if (i >= looks - 1 && sum / looks > best) {
		best = sum / looks;
		start = ((i - looks + 1) * LOOK) / fps;
	}
}
const take: Take = {
	score: Math.round(best * 1000) / 1000,
	start: Math.round(start * 100) / 100,
	aspect: aspect || width / height,
	rotation
};
// Not the core's own end, which some crash in.
process.stdout.write(`${JSON.stringify(take)}\n`, () => process.exit(0));
