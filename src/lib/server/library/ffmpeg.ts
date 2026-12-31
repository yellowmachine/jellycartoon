import { spawn, type ChildProcess } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { setPriority } from 'node:os';
import { Readable } from 'node:stream';
import { AUDIO_LANG, X264_CRF, X264_PRESET } from '$app/env/private';
import { languageLabel, normalizeLang, type AudioTrack } from 'comun/languages.ts';
import { chapterTitle, type Chapter } from '#lib/scenes.ts';
import { log } from '#lib/server/log.ts';

interface ProbeStream {
	index: number;
	codec_type: 'video' | 'audio' | 'subtitle' | 'data' | 'attachment';
	codec_name?: string;
	profile?: string;
	pix_fmt?: string;
	field_order?: string;
	sample_aspect_ratio?: string;
	width?: number;
	height?: number;
	color_transfer?: string;
	avg_frame_rate?: string;
	channels?: number;
	disposition?: { default?: number; attached_pic?: number; forced?: number };
	/** Ogg (Opus) keeps a file's tags here, not in the format's. */
	tags?: { language?: string } & Record<string, string>;
}

export interface Probe {
	streams: ProbeStream[];
	format: { format_name: string; duration?: string; tags?: Record<string, string> };
	chapters?: { start_time: string; tags?: { title?: string } }[];
}

const children = new Set<ChildProcess>();
let suspended = false;

/** Freezes (SIGSTOP) or resumes (SIGCONT) every running ffmpeg/ffprobe, and the ones started later. */
export function setSuspended(value: boolean) {
	suspended = value;
	for (const child of children) child.kill(value ? 'SIGSTOP' : 'SIGCONT');
}

export function run(
	cmd: string,
	args: string[],
	options: {
		cwd?: string;
		onStdout?: (chunk: string) => void;
		signal?: AbortSignal;
		/** Frozen with the worker; off for work that isn't the worker's, like scanning. */
		pausable?: boolean;
		/** The process, as soon as it starts: for work that freezes it on its own (cinema/inbox.ts). */
		onSpawn?: (child: ChildProcess) => void;
	} = {}
) {
	return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
		const child = spawn(cmd, args, {
			cwd: options.cwd,
			stdio: ['ignore', 'pipe', 'pipe'],
			signal: options.signal,
			// A frozen process only handles SIGTERM once resumed; SIGKILL works right away.
			killSignal: 'SIGKILL'
		});
		options.onSpawn?.(child);
		if (options.pausable !== false) {
			// The worker's (conversions) at the lowest priority: they only take the CPU nobody else
			// wants, so the music on Snapcast, the app and the rest of the PC keep going smoothly.
			if (child.pid !== undefined) {
				try {
					setPriority(child.pid, 19);
				} catch (error) {
					log.warn('worker', 'No se pudo bajar la prioridad de ffmpeg', { error });
				}
			}
			children.add(child);
			for (const event of ['close', 'error']) child.on(event, () => children.delete(child));
			if (suspended) child.kill('SIGSTOP');
		}
		let stdout = '';
		let stderr = '';
		child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
			if (options.onStdout) options.onStdout(chunk);
			else stdout += chunk;
		});
		child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
			stderr = (stderr + chunk).slice(-4000);
		});
		child.on('error', reject);
		child.on('close', (code) => {
			if (code === 0) resolve({ stdout, stderr });
			else reject(new Error(`${cmd} exited with code ${code}\n${stderr}`));
		});
	});
}

export async function probe(
	file: string,
	signal?: AbortSignal,
	pausable?: boolean
): Promise<Probe> {
	const { stdout } = await run(
		'ffprobe',
		[
			'-v',
			'error',
			'-print_format',
			'json',
			'-show_format',
			'-show_streams',
			'-show_chapters',
			file
		],
		{ signal, pausable }
	);
	return JSON.parse(stdout);
}

/** Length in seconds, or null if ffprobe can't tell. Not frozen when the worker is paused. */
export async function probeDuration(file: string): Promise<number | null> {
	const { stdout } = await run(
		'ffprobe',
		['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file],
		{ pausable: false }
	);
	return Number(stdout.trim()) || null;
}

/** Every audio stream, with the preferred language (AUDIO_LANG) first: it becomes the default. */
function orderedAudio(streams: ProbeStream[], lang = AUDIO_LANG) {
	const preferred = normalizeLang(lang);
	const audio = streams.filter((s) => s.codec_type === 'audio');
	const first =
		audio.find((s) => normalizeLang(s.tags?.language) === preferred) ??
		audio.find((s) => s.disposition?.default) ??
		audio[0];
	return first ? [first, ...audio.filter((s) => s !== first)] : [];
}

/** Subtitle codecs that can become WebVTT. Bitmap ones (DVD/Blu-ray) would need OCR. */
const TEXT_SUBTITLES = new Set(['subrip', 'ass', 'ssa', 'webvtt', 'mov_text', 'text']);

export function textSubtitleStreams(info: Probe) {
	return info.streams.filter(
		(s) => s.codec_type === 'subtitle' && TEXT_SUBTITLES.has(s.codec_name ?? '')
	);
}

const INTERLACED = new Set(['tt', 'bb', 'tb', 'bt']);
export const SEGMENT_SECONDS = 6;

/** PQ (HDR10, Dolby Vision base) and HLG. */
const HDR_TRANSFERS = new Set(['smpte2084', 'arib-std-b67']);

export const isHdr = (video: ProbeStream) => HDR_TRANSFERS.has(video.color_transfer ?? '');

/** HDR to SDR, so a thumbnail of an HDR film doesn't come out washed out. */
const TONEMAP = [
	'zscale=t=linear:npl=100',
	'format=gbrpf32le',
	'zscale=p=bt709',
	'tonemap=tonemap=hable:desat=0',
	'zscale=t=bt709:m=bt709:r=tv',
	'format=yuv420p'
];

function videoFilters(video: ProbeStream) {
	return [
		...(INTERLACED.has(video.field_order ?? '') ? ['bwdif=mode=send_frame'] : []),
		// DVDs use non-square pixels; convert to square so every player gets the aspect right.
		"scale='trunc(iw*sar/2)*2':'trunc(ih/2)*2'",
		'setsar=1'
	];
}

/**
 * ffmpeg arguments to produce VOD HLS (fMP4) in the current directory: one video stream and one
 * audio rendition per source audio track, so the player can switch language. Streams that are
 * already compatible are copied instead of re-encoded.
 */
export function buildHlsArgs(input: string, info: Probe) {
	const video = info.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
	if (!video) throw new Error('El fichero no tiene pista de vídeo');
	const audio = orderedAudio(info.streams);

	const interlaced = INTERLACED.has(video.field_order ?? '');
	const squarePixels =
		!video.sample_aspect_ratio || ['1:1', '0:1'].includes(video.sample_aspect_ratio);
	const copyVideo =
		video.codec_name === 'h264' && video.pix_fmt === 'yuv420p' && !interlaced && squarePixels;
	const copyAudio = audio.length > 0 && audio.every((a) => a.codec_name === 'aac');

	const args = ['-hide_banner', '-nostats', '-y', '-i', input, '-map', `0:${video.index}`];
	for (const a of audio) args.push('-map', `0:${a.index}`);
	args.push('-map_metadata', '-1', '-map_chapters', '-1', '-sn', '-dn');

	if (copyVideo) {
		args.push('-c:v', 'copy');
	} else {
		args.push(
			'-c:v',
			'libx264',
			'-preset',
			X264_PRESET,
			'-crf',
			X264_CRF,
			'-tune',
			'animation',
			'-profile:v',
			'high',
			'-pix_fmt',
			'yuv420p',
			'-vf',
			videoFilters(video).join(','),
			// Keyframes on segment boundaries, so every segment starts cleanly.
			'-force_key_frames',
			`expr:gte(t,n_forced*${SEGMENT_SECONDS})`
		);
	}

	if (audio.length) {
		if (copyAudio) args.push('-c:a', 'copy');
		else args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2');
	}

	const tracks: AudioTrack[] = audio.map((a) => ({
		lang: normalizeLang(a.tags?.language),
		label: languageLabel(a.tags?.language)
	}));
	const streamMap = [
		`v:0${audio.length ? ',agroup:aud' : ''},name:video`,
		...tracks.map(
			(t, i) => `a:${i},agroup:aud,language:${t.lang},name:a${i}${i === 0 ? ',default:yes' : ''}`
		)
	];

	args.push(
		'-f',
		'hls',
		'-hls_time',
		String(SEGMENT_SECONDS),
		'-hls_playlist_type',
		'vod',
		'-hls_segment_type',
		'fmp4',
		'-hls_fmp4_init_filename',
		'init.mp4',
		'-hls_segment_filename',
		'%v/seg_%05d.m4s',
		'-master_pl_name',
		'master.m3u8',
		'-var_stream_map',
		streamMap.join(' '),
		'-progress',
		'pipe:1',
		'%v/index.m3u8'
	);
	return { args, tracks, copyVideo, copyAudio, interlaced };
}

/** Converts `input` into HLS inside `outDir` (which must exist). */
export async function transcodeHls(
	input: string,
	outDir: string,
	info: Probe,
	onProgress: (ratio: number) => void,
	signal?: AbortSignal
) {
	const duration = Number(info.format.duration) || 0;
	const { args, tracks } = buildHlsArgs(input, info);

	await run('ffmpeg', args, {
		cwd: outDir,
		signal,
		onStdout: (chunk) => {
			const match = chunk.match(/out_time_us=(\d+)/g)?.at(-1);
			if (match && duration > 0) {
				onProgress(Math.min(1, Number(match.split('=')[1]) / 1e6 / duration));
			}
		}
	});
	return { duration, audioTracks: tracks };
}

/** Converts an embedded subtitle stream or a sidecar .srt/.vtt/.ass file to WebVTT. */
export async function toWebVtt(
	input: string,
	output: string,
	streamIndex: number | undefined,
	signal?: AbortSignal
) {
	await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-y',
			'-i',
			input,
			...(streamIndex === undefined ? [] : ['-map', `0:${streamIndex}`]),
			'-c:s',
			'webvtt',
			output
		],
		{ signal }
	);
}

/** One frame as a JPEG `width` pixels wide, with HDR tone mapped and DVDs deinterlaced. */
function frameFilters(info: Probe, width: number) {
	const video = info.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
	// JPEG is full range: ffmpeg 7.1 refuses to encode limited-range video, which ours is.
	return [
		...(video && isHdr(video) ? TONEMAP : []),
		...(video ? videoFilters(video) : []),
		`scale=${width}:-2:out_range=full`
	];
}

/** A frame that takes longer has ffmpeg stuck: it is killed, so its turn is not taken forever. */
const FRAME_TIMEOUT_MS = 60_000;

/**
 * A frame of a video file, kept in memory (nothing is written to disk). Never frozen with the
 * worker: someone is waiting for it. `fromStart`: decodes up to `atSec` instead of seeking, for our
 * HLS output (see `thumbnail`). `signal`: ffmpeg is killed when it is aborted.
 */
export function frame(
	input: string,
	info: Probe,
	atSec: number,
	width: number,
	fromStart = false,
	signal?: AbortSignal
) {
	const seek = ['-ss', atSec.toFixed(2)];
	return new Promise<Buffer>((resolve, reject) => {
		const child = spawn(
			'ffmpeg',
			[
				'-hide_banner',
				...(fromStart ? [] : seek),
				'-i',
				input,
				...(fromStart ? seek : []),
				'-an',
				'-sn',
				'-frames:v',
				'1',
				'-vf',
				frameFilters(info, width).join(','),
				'-q:v',
				'4',
				'-f',
				'image2pipe',
				'-c:v',
				'mjpeg',
				'pipe:1'
			],
			{
				stdio: ['ignore', 'pipe', 'pipe'],
				signal: AbortSignal.any([
					AbortSignal.timeout(FRAME_TIMEOUT_MS),
					...(signal ? [signal] : [])
				]),
				killSignal: 'SIGKILL'
			}
		);
		const chunks: Buffer[] = [];
		let stderr = '';
		child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
		child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
			stderr = (stderr + chunk).slice(-4000);
		});
		child.on('error', reject);
		child.on('close', (code) => {
			const jpeg = Buffer.concat(chunks);
			if (code === 0 && jpeg.length) resolve(jpeg);
			else reject(new Error(`ffmpeg exited with code ${code}\n${stderr}`));
		});
	});
}

/** The mirror's size: enough to see what it is, at a tenth of the film's data. */
const MIRROR_HEIGHT = 360;
const MIRROR_BITRATE = '250k';

/**
 * A small, silent copy of a video, made as it is sent and at the pace it plays: /infantil's
 * mirror of what a child watches (#75). Fragmented MP4, which a `<video>` plays as it arrives.
 * `seekSec`, a seek in the input (a film's file); `skipSec`, seconds decoded and left out at the
 * start (our HLS, which cannot be seeked into, see hls-seek.ts), read at once and not at the
 * pace of playing. `info`, for a film's original (HDR, DVD); none for our HLS, already plain
 * H.264. ffmpeg is killed when `signal` aborts (the page closed or moved on).
 */
export function mirrorStream(
	input: string,
	info: Probe | null,
	{ seekSec = 0, skipSec = 0 }: { seekSec?: number; skipSec?: number },
	signal: AbortSignal
) {
	const video = info?.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
	const filters = [
		...(video && isHdr(video) ? TONEMAP : []),
		...(video ? videoFilters(video) : []),
		`scale=-2:'min(${MIRROR_HEIGHT},ih)'`,
		'format=yuv420p'
	];
	const child = spawn(
		'ffmpeg',
		[
			'-hide_banner',
			'-loglevel',
			'error',
			// At the pace it plays (as -re), after what is skipped.
			'-readrate',
			'1',
			'-readrate_initial_burst',
			String(Math.ceil(skipSec) + 2),
			...(seekSec ? ['-ss', seekSec.toFixed(1)] : []),
			'-i',
			input,
			...(skipSec ? ['-ss', skipSec.toFixed(1)] : []),
			'-an',
			'-sn',
			'-dn',
			'-vf',
			filters.join(','),
			'-c:v',
			'libx264',
			'-preset',
			'veryfast',
			'-tune',
			'zerolatency',
			'-b:v',
			MIRROR_BITRATE,
			'-maxrate',
			MIRROR_BITRATE,
			'-bufsize',
			'500k',
			// A keyframe every 2 s: each fragment starts on one, so the page can start playing soon.
			'-g',
			'50',
			'-f',
			'mp4',
			'-movflags',
			'frag_keyframe+empty_moov+default_base_moof',
			'pipe:1'
		],
		{ stdio: ['ignore', 'pipe', 'pipe'], signal, killSignal: 'SIGKILL' }
	);
	let stderr = '';
	child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
		stderr = (stderr + chunk).slice(-2000);
	});
	child.on('error', () => {});
	child.on('close', (code) => {
		if (code && !signal.aborted)
			log.warn('infantil', 'El espejo se cortó', { input, code, stderr });
	});
	// Node's web stream type and the DOM's differ only in their typings.
	return Readable.toWeb(child.stdout) as unknown as ReadableStream<Uint8Array>;
}

export async function thumbnail(
	input: string,
	output: string,
	info: Probe,
	atSec: number,
	options: {
		signal?: AbortSignal;
		/**
		 * Decodes from the start up to `atSec` instead of seeking. Slower, but ffmpeg 7.1 (the one in
		 * the image) writes no frame when seeking into our HLS output.
		 */
		fromStart?: boolean;
		pausable?: boolean;
		/** 480, a thumbnail's; wider for a page's background (backdrop.ts). */
		width?: number;
	} = {}
) {
	const filters = frameFilters(info, options.width ?? 480);
	const seek = ['-ss', atSec.toFixed(2)];
	await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-y',
			...(options.fromStart ? [] : seek),
			'-i',
			input,
			...(options.fromStart ? seek : []),
			'-an',
			'-frames:v',
			'1',
			'-update',
			'1',
			'-vf',
			filters.join(','),
			'-q:v',
			'4',
			output
		],
		{ signal: options.signal, pausable: options.pausable }
	);
}

/** An image of any size as a JPEG no wider than `width`, for what is kept from outside. */
export async function imageAsJpeg(input: string, output: string, width: number) {
	await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-y',
			'-i',
			input,
			'-frames:v',
			'1',
			'-update',
			'1',
			'-vf',
			`scale='min(${width},iw)':-1`,
			'-pix_fmt',
			'yuvj444p',
			'-q:v',
			'2',
			output
		],
		{ pausable: false }
	);
}

/**
 * How bright an image is and how much colour it has, on average (ffmpeg's signalstats): `YAVG`
 * from 16 (black) to 235 (white), `SATAVG` from 0 (grey). For choosing a frame (backdrop.ts).
 */
export async function imageStats(file: string) {
	const { stdout } = await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-nostats',
			'-i',
			file,
			'-vf',
			'signalstats,metadata=print:file=-',
			'-f',
			'null',
			'-'
		],
		{ pausable: false }
	);
	const value = (key: string) =>
		Number(new RegExp(`lavfi\\.signalstats\\.${key}=([\\d.]+)`).exec(stdout)?.[1] ?? NaN);
	return { brightness: value('YAVG'), colour: value('SATAVG') };
}

/**
 * An image without the black bars around it (4:3 inside 16:9, or a film's letterbox), with ffmpeg's
 * cropdetect; `false` if it has none worth cropping, and nothing is written.
 */
export async function cropBlackBorders(input: string, output: string) {
	const { stderr } = await run(
		'ffmpeg',
		['-hide_banner', '-i', input, '-vf', 'cropdetect=limit=24:round=2:skip=0', '-f', 'null', '-'],
		{ pausable: false }
	);
	const found = /x1:\d+ x2:\d+ y1:\d+ y2:\d+ w:(\d+) h:(\d+).*?crop=(\d+:\d+:\d+:\d+)/.exec(stderr);
	const size = /, (\d+)x(\d+)/.exec(stderr);
	if (!found || !size) return false;
	const [w, h] = [Number(found[1]), Number(found[2])];
	const [width, height] = [Number(size[1]), Number(size[2])];
	// Less than a few pixels of border: nothing to crop. Almost all of it «black»: a dark frame.
	if (w * h > width * height * 0.97 || w * h < width * height * 0.3) return false;
	await run(
		'ffmpeg',
		['-hide_banner', '-y', '-i', input, '-vf', `crop=${found[3]}`, '-q:v', '2', output],
		{ pausable: false }
	);
	return true;
}

/**
 * A frame every `everySec` of a video, as JPEGs in `outDir` in order, the first at the start: one
 * pass over the file. For what looks at them (episode-labels.ts), not the worker's.
 */
export async function framesEvery(
	input: string,
	info: Probe,
	outDir: string,
	options: {
		everySec: number;
		width: number;
		signal?: AbortSignal;
		/**
		 * Decodes only the keyframes (`-skip_frame nokey`): several times faster, each frame the
		 * keyframe nearest its moment. For choosing a frame (backdrop.ts), where the exact second
		 * does not matter.
		 */
		keyframes?: boolean;
	}
) {
	await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-nostats',
			'-y',
			...(options.keyframes ? ['-skip_frame', 'nokey'] : []),
			'-i',
			input,
			'-an',
			'-sn',
			'-dn',
			'-vf',
			[`fps=1/${options.everySec}`, ...frameFilters(info, options.width)].join(','),
			'-q:v',
			'2',
			path.join(outDir, 'frame_%05d.jpg')
		],
		{ signal: options.signal, pausable: false }
	);
	return (await readdir(outDir))
		.filter((f) => /^frame_\d+\.jpg$/.test(f))
		.sort()
		.map((f) => path.join(outDir, f));
}

/**
 * `seconds` of a video file from `atSec`, as an MP4 any browser plays: H.264 copied when it can be
 * (then it starts at the keyframe before `atSec`) and otherwise made at most 1280 wide, with HDR
 * tone mapped; the audio in `audioLang` (or the default track), as stereo AAC. Never frozen with
 * the worker: someone is waiting for it.
 */
export async function clip(
	input: string,
	output: string,
	info: Probe,
	options: { atSec: number; seconds: number; audioLang?: string | null }
) {
	const video = info.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
	if (!video) throw new Error('El fichero no tiene pista de vídeo');
	const [audio] = orderedAudio(info.streams, options.audioLang ?? AUDIO_LANG);
	const squarePixels =
		!video.sample_aspect_ratio || ['1:1', '0:1'].includes(video.sample_aspect_ratio);
	const copyVideo =
		video.codec_name === 'h264' &&
		video.pix_fmt === 'yuv420p' &&
		!INTERLACED.has(video.field_order ?? '') &&
		squarePixels &&
		!isHdr(video);

	await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-nostats',
			'-y',
			'-ss',
			options.atSec.toFixed(2),
			'-i',
			input,
			'-t',
			String(options.seconds),
			'-map',
			`0:${video.index}`,
			...(audio ? ['-map', `0:${audio.index}`] : []),
			'-map_metadata',
			'-1',
			'-map_chapters',
			'-1',
			'-sn',
			'-dn',
			...(copyVideo
				? ['-c:v', 'copy']
				: [
						'-c:v',
						'libx264',
						'-preset',
						'veryfast',
						'-crf',
						'23',
						'-profile:v',
						'high',
						'-vf',
						[
							...(isHdr(video) ? TONEMAP : []),
							...videoFilters(video),
							"scale='min(1280,iw)':-2",
							'format=yuv420p'
						].join(',')
					]),
			...(audio ? ['-c:a', 'aac', '-b:a', '128k', '-ac', '2'] : []),
			// The index first, so the browser can start playing before it has the whole file.
			'-movflags',
			'+faststart',
			'-f',
			'mp4',
			output
		],
		{ pausable: false }
	);
}

/**
 * Only the audio of a stretch, as AAC in .m4a (any browser plays it, Safari too): for the clips sent
 * to Langua. With `info`, the track in `audioLang` (a film's file); without it, the first one (an
 * episode's audio rendition, which has only its own).
 */
export async function audioClip(
	input: string,
	output: string,
	options: { atSec: number; seconds: number; info?: Probe; audioLang?: string | null }
) {
	const [audio] = options.info
		? orderedAudio(options.info.streams, options.audioLang ?? AUDIO_LANG)
		: [];
	if (options.info && !audio) throw new Error('El fichero no tiene audio');
	const seek = ['-ss', options.atSec.toFixed(2)];
	// An episode's HLS: with -ss before -i, the ffmpeg in the image (7.1, Debian) reads it to the
	// end and writes nothing. After -i it decodes from the start and drops what comes before:
	// slower, but AAC decodes in seconds even for hours of it.
	const hls = !options.info;
	await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-nostats',
			'-y',
			...(hls ? [] : seek),
			'-i',
			input,
			...(hls ? seek : []),
			'-t',
			String(options.seconds),
			'-map',
			audio ? `0:${audio.index}` : '0:a:0',
			'-vn',
			'-sn',
			'-dn',
			'-map_metadata',
			'-1',
			'-c:a',
			'aac',
			'-b:a',
			'96k',
			'-ac',
			'2',
			'-movflags',
			'+faststart',
			'-f',
			'mp4',
			output
		],
		{ pausable: false }
	);
	// ffmpeg says nothing when it writes no audio (a seek past what it found): an empty file is
	// not a clip, and must not be sent as one.
	const duration = await probeDuration(output);
	if (!duration || duration < options.seconds / 2)
		throw new Error(
			`ffmpeg sacó ${duration ? `${Math.round(duration)} s` : 'un audio vacío'} en vez de ${options.seconds} s`
		);
	return audio ? normalizeLang(audio.tags?.language) : null;
}

/**
 * A track as Opus at 160 kb/s (VBR, libopus' default), for listening away from home (#64): about a
 * fifth of the FLAC, and the same to the ear. Only the audio: the cover in the FLAC is a video
 * stream, which Ogg cannot hold. The worker's: low priority, and frozen with it.
 */
export async function toOpus(input: string, output: string, bitrate = '160k') {
	await run('ffmpeg', [
		'-hide_banner',
		'-nostats',
		'-y',
		'-i',
		input,
		'-map',
		'0:a:0',
		'-vn',
		'-sn',
		'-dn',
		'-c:a',
		'libopus',
		'-b:a',
		bitrate,
		'-f',
		'ogg',
		output
	]);
}

/**
 * The picture inside a music file (stream `index`, an attached picture) as a 500 px square JPEG,
 * like the Cover Art Archive's: the middle of it, as YouTube's thumbnails are 16:9. Quick, so not
 * the worker's.
 */
export async function coverImage(input: string, index: number, output: string) {
	await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-nostats',
			'-y',
			'-i',
			input,
			'-map',
			`0:${index}`,
			'-frames:v',
			'1',
			'-vf',
			"crop='min(iw,ih)':'min(iw,ih)',scale=500:500",
			'-q:v',
			'3',
			'-f',
			'image2',
			output
		],
		{ pausable: false }
	);
}

/**
 * An audio track as WAV pieces of `chunkSec` (16 kHz mono, what Whisper wants), in `outDir`: one
 * pass over the file, and the pieces in order. `audio`: which audio track, in order (a film's);
 * an episode's rendition has only its own, the first.
 */
export async function speechChunks(
	input: string,
	outDir: string,
	options: { chunkSec: number; audio?: number; signal?: AbortSignal }
) {
	await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-nostats',
			'-y',
			'-i',
			input,
			'-map',
			`0:a:${options.audio ?? 0}`,
			'-vn',
			'-sn',
			'-dn',
			'-ac',
			'1',
			'-ar',
			'16000',
			'-c:a',
			'pcm_s16le',
			'-f',
			'segment',
			'-segment_time',
			String(options.chunkSec),
			path.join(outDir, 'trozo_%05d.wav')
		],
		{ signal: options.signal, pausable: false }
	);
	return (await readdir(outDir))
		.filter((f) => /^trozo_\d+\.wav$/.test(f))
		.sort()
		.map((f) => path.join(outDir, f));
}

/** Seeking lands on the keyframe before: read from earlier, so no cue of the stretch is missed. */
const SUBTITLE_MARGIN_SEC = 30;

/**
 * A stretch of a film's text subtitles in `lang` (or, without one in it, the first), as WebVTT
 * with the film's own times: it also has cues from a bit before, for the caller to keep only the
 * stretch's. Null if it has none.
 */
export async function subtitleClip(
	input: string,
	info: Probe,
	options: { atSec: number; seconds: number; lang: string | null }
) {
	const streams = textSubtitleStreams(info);
	const stream =
		streams.find(
			(s) => options.lang && normalizeLang(s.tags?.language) === normalizeLang(options.lang)
		) ?? streams[0];
	if (!stream) return null;
	const { stdout } = await run(
		'ffmpeg',
		[
			'-hide_banner',
			'-nostats',
			'-ss',
			Math.max(0, options.atSec - SUBTITLE_MARGIN_SEC).toFixed(2),
			'-i',
			input,
			// Times as in the film: from the stretch's start they would be wrong after the seek. With
			// them, the end is a time in the film too (`-to`), not a length.
			'-copyts',
			'-to',
			(options.atSec + options.seconds).toFixed(2),
			'-map',
			`0:${stream.index}`,
			'-c:s',
			'webvtt',
			'-f',
			'webvtt',
			'pipe:1'
		],
		{ pausable: false }
	);
	return { vtt: stdout, lang: normalizeLang(stream.tags?.language) };
}

const CHANNELS: Record<number, string> = { 1: 'mono', 2: 'estéreo', 6: '5.1', 8: '7.1' };

/** The file's chapters, in order: usually the disc's, with generic names. */
export function describeChapters(info: Probe): Chapter[] {
	return (info.chapters ?? [])
		.map((c) => ({ startSec: Number(c.start_time) || 0, title: chapterTitle(c.tags?.title) }))
		.sort((a, b) => a.startSec - b.startSec);
}

/**
 * What a film has, to show it without converting anything: e.g. `1920×1080 · h264 · HDR`, audio
 * `English · 5.1` and subtitles `Español (forzados)`.
 */
export function describeStreams(info: Probe) {
	const video = info.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
	const track = (s: ProbeStream, extra: string | undefined) => ({
		lang: normalizeLang(s.tags?.language),
		label: [languageLabel(s.tags?.language), extra].filter(Boolean).join(' · ')
	});
	return {
		video: video
			? [
					video.width && video.height ? `${video.width}×${video.height}` : null,
					video.codec_name,
					isHdr(video) ? 'HDR' : null
				]
					.filter(Boolean)
					.join(' · ')
			: null,
		audioTracks: info.streams
			.filter((s) => s.codec_type === 'audio')
			.map((s) =>
				track(s, CHANNELS[s.channels ?? 0] ?? (s.channels ? `${s.channels} canales` : undefined))
			),
		subtitles: info.streams
			.filter((s) => s.codec_type === 'subtitle')
			.map((s) => track(s, s.disposition?.forced ? 'forzados' : undefined))
	};
}
