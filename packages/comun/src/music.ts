import type { RadioStream } from './radio.ts';

/** Music, shared by the server and the pages. */

export interface MusicTrack {
	id: number;
	title: string;
	/** The track's own; the album's when it has none. */
	artist: string;
	number: number | null;
	durationSec: number | null;
	/** 0: none, an audio on its own (a podcast downloaded, a talk), with `folder` to go to instead. */
	albumId: number;
	/** Its album's title; without one, its folder's name. */
	album: string;
	hasCover: boolean;
	/** Without an album: its folder in the music, to go to from what sounds («Podcasts/Charlas»). */
	folder?: string;
	/** Not a song: what the DJ says between them (Modo DJ), in the queue as one more. */
	clip?: { id: string; text: string };
	/** One of Seilide's «Tu música» (#534): `id` is Seilide's, not the house's. */
	own?: boolean;
	/** Not the library's: its own address (Seilide's Oración, #339), with no album to go to. */
	src?: string;
	/** With `src`, its own cover (Seilide's «Tu música», #534), instead of the library's. */
	cover?: string;
	/** With `src`, where it comes from (its album in «Tu música», #534). */
	home?: string;
}

/**
 * A folder of the music as it is on disk (Música → Carpetas): its folders, each with how many
 * audios it has inside (at any depth), and its own audios, with an album or without one.
 */
export interface MusicFolder {
	/** Relative to the music's folder; '' the music's folder itself. */
	path: string;
	name: string;
	folders: { path: string; name: string; tracks: number; durationSec: number }[];
	tracks: MusicTrack[];
}

/** Where a folder of the music is seen (Música → Carpetas), in either app. */
export const folderUrl = (path: string) =>
	path ? `/musica/carpetas?ruta=${encodeURIComponent(path)}` : '/musica/carpetas';

/** Where what sounds comes from: its album, or its folder; null, nowhere (the DJ's words, a prayer). */
export function trackHome(t: Pick<MusicTrack, 'albumId' | 'folder' | 'clip' | 'src' | 'home'>) {
	if (t.src) return t.home ?? null;
	if (t.clip) return null;
	if (t.albumId) return `/musica/${t.albumId}`;
	return t.folder !== undefined ? folderUrl(t.folder) : null;
}

export interface MusicAlbum {
	id: number;
	title: string;
	artist: string;
	hasCover: boolean;
	tracks: MusicTrack[];
	/** Its own cover and page, not the library's (Seilide's «Tu música», #534). */
	cover?: string;
	href?: string;
}

/**
 * In random order (Fisher–Yates), as a new list: «Mezclar y reproducir» an album or a playlist, and
 * the player's own shuffle.
 */
export function mixed<T>(items: readonly T[]): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[out[i], out[j]] = [out[j]!, out[i]!];
	}
	return out;
}

/** Accents and case do not matter: «heroes» finds «Héroes del Silencio». */
export function fold(text: string) {
	return text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();
}

export interface MusicArtist {
	name: string;
	albums: MusicAlbum[];
}

/** The albums by album artist, in the order they come; «AC/DC» and «Ac/Dc» are one artist. */
export function groupByArtist(albums: MusicAlbum[]): MusicArtist[] {
	const artists = new Map<string, MusicArtist>();
	for (const a of albums) {
		const key = fold(a.artist);
		const artist = artists.get(key);
		if (artist) artist.albums.push(a);
		else artists.set(key, { name: a.artist, albums: [a] });
	}
	return [...artists.values()];
}

export const artistUrl = (name: string) => `/musica/artista/${encodeURIComponent(name)}`;
/**
 * Where the tracks, the covers and the DJ's words are: jellycartoon's own API by default; the cloud
 * (#253) gives its own (the house's, by a signed pass) with `setMusicUrls`, once, before playing.
 */
export interface MusicUrls {
	/** With `opus`, its copy for mobile data (#64), or the FLAC while it is not made. */
	track: (id: number, opus: boolean) => string;
	cover: (albumId: number) => string;
	clip: (id: string) => string;
	/** A song's lyrics (JSON, comun/lyrics.ts). */
	lyrics: (id: number) => string;
	/**
	 * Kept on this device (Seilide's music without coverage, #350): a song that fails is not tried
	 * again if there are kept ones after it, it goes on to the next of them.
	 */
	held?: (id: number) => boolean;
}

const urls: MusicUrls = {
	track: (id, opus) => `/api/music/track/${id}${opus ? '?format=opus' : ''}`,
	cover: (albumId) => `/api/music/cover/${albumId}`,
	clip: (id) => `/api/music/dj/${id}`,
	lyrics: (id) => `/api/music/lyrics/${id}`
};

export function setMusicUrls(own: Partial<MusicUrls>) {
	Object.assign(urls, own);
}

export const trackUrl = (id: number, opus = false) => urls.track(id, opus);
/** Kept on this device (#350); without that, none are. */
export const heldHere = (id: number) => urls.held?.(id) ?? false;
export const coverUrl = (albumId: number) => urls.cover(albumId);
/** What sounds' cover: its own (#534), or its album's in the library; null, none. */
export const trackCover = (t: Pick<MusicTrack, 'cover' | 'hasCover' | 'albumId'>) =>
	t.cover ?? (t.hasCover ? coverUrl(t.albumId) : null);
export const lyricsUrl = (id: number) => urls.lyrics(id);
/** What `track` sounds from: its own address, the DJ's words, or its file. */
export const audioUrl = (track: MusicTrack, opus = false) =>
	track.src ?? (track.clip ? urls.clip(track.clip.id) : trackUrl(track.id, opus));

/** Modo DJ: songs at random, and the DJ speaking every few. */
export interface DjOptions {
	/** Only these album artists; none, the whole library. */
	artists: string[];
	lang: 'es' | 'en';
	/** Songs between one talk and the next. */
	every: number;
	/** The DJ's voice, a man's or a woman's (OpenRouter's; Piper has only its own). */
	voice: DjVoice;
	/**
	 * Songs of this playlist instead of the library (and its artists): mixed, and again mixed once
	 * all have sounded; or `inOrder`, from its first, and again from it. Absent in setups saved before.
	 */
	playlist?: DjPlaylist | null;
	inOrder?: boolean;
	/**
	 * The DJ over the end of a song and the start of the next, as on the radio, instead of between
	 * them; chosen when it is started, as its voice (it used to be a setting). Only in the browser:
	 * on Snapcast it speaks between them.
	 */
	mix?: boolean;
}

/** A playlist as Modo DJ keeps it: its id, and its name for the DJ to say. */
export interface DjPlaylist {
	id: number;
	name: string;
	/** A list of Seilide's «Tu música» (#534), not the house's: Seilide is its DJ. */
	own?: boolean;
}

const isDjPlaylist = (value: unknown): value is DjPlaylist => {
	const p = value as DjPlaylist | null;
	return (
		Boolean(p) &&
		typeof p === 'object' &&
		Number.isInteger(p!.id) &&
		p!.id > 0 &&
		typeof p!.name === 'string' &&
		p!.name.length <= 120 &&
		(p!.own === undefined || typeof p!.own === 'boolean')
	);
};

/**
 * The next `count` songs of a playlist for Modo DJ. Mixed: those not yet queued (`exclude`), in
 * random order; once every one is, all of them again, mixed again. In order: from `offset` (the
 * songs of it queued so far), and from its first again after its last.
 */
export function playlistBatch<T extends { id: number }>(
	tracks: readonly T[],
	count: number,
	{
		inOrder = false,
		offset = 0,
		exclude = []
	}: { inOrder?: boolean; offset?: number; exclude?: readonly number[] } = {}
): T[] {
	if (!tracks.length) return [];
	if (inOrder)
		return Array.from({ length: count }, (_, i) => tracks[(offset + i) % tracks.length]!);
	const skip = new Set(exclude);
	const fresh = tracks.filter((t) => !skip.has(t.id));
	return mixed(fresh.length ? fresh : tracks).slice(0, count);
}

export type DjVoice = 'male' | 'female';
/** For setups saved before there was a choice. */
export const DJ_DEFAULT_VOICE: DjVoice = 'male';
export const isDjVoice = (v: unknown): v is DjVoice => v === 'male' || v === 'female';

/** A Modo DJ setup saved with a name, to start it again. */
export interface DjPreset {
	id: number;
	name: string;
	options: DjOptions;
}

export const DJ_EVERY = { min: 1, max: 8, default: 3 };

/** Options from a page, only if well formed. */
export function parseDjOptions(body: unknown): DjOptions | null {
	if (!body || typeof body !== 'object') return null;
	const { artists, lang, every, voice = DJ_DEFAULT_VOICE } = body as Record<string, unknown>;
	if (!Array.isArray(artists) || artists.length > 500) return null;
	if (!artists.every((a) => typeof a === 'string')) return null;
	if (lang !== 'es' && lang !== 'en') return null;
	if (
		!Number.isInteger(every) ||
		(every as number) < DJ_EVERY.min ||
		(every as number) > DJ_EVERY.max
	)
		return null;
	if (!isDjVoice(voice)) return null;
	const { playlist = null, inOrder = false, mix = false } = body as Record<string, unknown>;
	if (playlist !== null && !isDjPlaylist(playlist)) return null;
	if (typeof inOrder !== 'boolean' || typeof mix !== 'boolean') return null;
	return {
		artists: artists as string[],
		lang,
		every: every as number,
		voice,
		playlist,
		inOrder,
		...(mix ? { mix } : {})
	};
}

/** A Snapcast client: a speaker somewhere in the house. */
export interface Speaker {
	id: string;
	/** Its name in Snapcast, or the host's if it has none. */
	name: string;
	hostName: string;
	connected: boolean;
	/** 0–100. */
	volume: number;
	muted: boolean;
	/** Its Snapcast group, which can be muted as a whole. */
	groupId: string;
	groupMuted: boolean;
}

/** What the master volume moves: the speakers that are on, as Snapweb's group slider. */
export const masterSpeakers = (speakers: Speaker[]) => speakers.filter((s) => s.connected);

/** The master volume as Snapweb shows it: the average of its speakers. */
export function masterVolume(speakers: Speaker[]) {
	const on = masterSpeakers(speakers);
	return on.length ? Math.round(on.reduce((sum, s) => sum + s.volume, 0) / on.length) : 0;
}

/**
 * Each speaker's volume for a master volume of `value`, as Snapweb does it: down, all lose the
 * same share of what they have; up, the same share of what they lack. So they keep their balance,
 * and 0 or 100 takes them all there.
 */
export function scaleVolumes(speakers: Speaker[], value: number) {
	const on = masterSpeakers(speakers);
	const from = on.reduce((sum, s) => sum + s.volume, 0) / on.length;
	const ratio =
		value < from ? (from - value) / from : value > from ? (value - from) / (100 - from) : 0;
	return on.map((s) => ({
		id: s.id,
		volume: Math.round(
			value < from ? s.volume - ratio * s.volume : s.volume + ratio * (100 - s.volume)
		)
	}));
}

/** An episode only listened to on Snapcast: its audio, as a song (#223, snapcast.ts). */
export interface SnapcastEpisode {
	id: number;
	/** «El de la boda». */
	title: string;
	/** «Friends · T1 E2». */
	subtitle: string;
	seriesId: number;
	durationSec: number | null;
}

/** Where on Snapcast: every speaker, or only one (its id) and the rest of its group. */
export type SnapcastWhere = 'house' | { speakerId: string };

/**
 * What Seilide sends the house's Snapcast that is not the house's (#339, Oración): its own
 * addresses, with a pass in them for mpv, and the pauses between them, played by mpv itself.
 */
export type SnapcastRemoteItem =
	{ title: string; src: string; durationSec: number | null } | { pauseSec: number };

export interface SnapcastRemote {
	/** Where it comes from and what it is, as the queue shows them: «Oración», «Rosario». */
	artist: string;
	album: string;
	items: SnapcastRemoteItem[];
}

/** The music on Snapcast: what its mpv is doing. Sent to every open page whenever it changes. */
export interface SnapcastState {
	/** Its mpv is waiting and the app is connected to it. */
	available: boolean;
	/** Something is loaded (playing or paused). */
	active: boolean;
	track: MusicTrack | null;
	/** A station instead of a track. */
	radio: RadioStream | null;
	/** An episode's audio instead of a track. */
	episode: SnapcastEpisode | null;
	/** What the station says is on now (its ICY title), when it says so. */
	nowPlaying: string | null;
	paused: boolean;
	positionSec: number | null;
	durationSec: number | null;
	/** From 1. */
	playlistPos: number | null;
	playlistCount: number | null;
	/** The queue in random order. */
	shuffle: boolean;
	/** At the end, back to the start: of the queue, or of the track with `single`. */
	repeat: boolean;
	/** Only the track that is on: it stops at its end, or starts again with `repeat`. */
	single: boolean;
	/** Snapserver's clients, connected or not; null while its control API cannot be reached. */
	speakers: Speaker[] | null;
	/** In Modo DJ: songs at random, and the DJ between them. */
	dj: boolean;
	/** «Para al acabar esta canción» (the voice): it stops at the end of the track that is on. */
	stopAfterTrack: boolean;
	/** «Para dentro de media hora»: when (Date.now()), then at the end of the song on; or null. */
	stopAt: number | null;
}

export type SnapcastAction =
	/** `startSec`: that far into the first one (#700, the phone's queue going on at home). */
	| { action: 'play'; trackIds: number[]; start: number; startSec?: number }
	| { action: 'append'; trackIds: number[] }
	| { action: 'radio'; uuid: string }
	| { action: 'episode'; episodeId: number; startSec: number | null; where: SnapcastWhere }
	| { action: 'pause'; value: boolean }
	| { action: 'seekTo'; value: number }
	| { action: 'next' }
	| { action: 'previous' }
	| { action: 'stop' }
	| { action: 'shuffle'; value: boolean }
	| { action: 'repeat'; value: boolean }
	| { action: 'single'; value: boolean }
	/** «Para al acabar esta canción»; false, no longer. */
	| { action: 'stopAfterTrack'; value: boolean }
	/** «Para dentro de media hora», at the end of the song on then; 0, no longer. */
	| { action: 'stopIn'; minutes: number }
	| { action: 'volume'; speakerId: string; value: number }
	| { action: 'mute'; speakerId: string; value: boolean }
	| { action: 'masterVolume'; value: number }
	| { action: 'masterMute'; value: boolean }
	| { action: 'rename'; speakerId: string; name: string }
	/** Música → Cola on Snapcast: that entry of mpv's queue now, out of it, or dragged before another. */
	| { action: 'jump'; entryId: number }
	| { action: 'removeEntry'; entryId: number }
	| { action: 'moveEntry'; entryId: number; beforeId: number | null };

/**
 * Snapcast's queue as mpv has it now, for Música → Cola: each entry by its id in mpv's playlist,
 * as a track (a station or an episode's audio too, with `src` so that it is not saved in a list),
 * and the one on.
 */
export interface SnapcastQueue {
	items: { itemId: number; track: MusicTrack }[];
	/** Index in `items`; -1, nothing on. */
	index: number;
	radio: boolean;
}

/** What a browser saves of what it plays (music_queue), to go on with it on any device. */
export interface QueueSave {
	/** In the order they sound. */
	trackIds: number[];
	index: number;
	positionSec: number;
	shuffle: boolean;
	repeat: boolean;
	single: boolean;
	/** A station instead of the tracks. */
	radio: string | null;
	/** A podcast episode instead of the tracks. */
	podcast: number | null;
	/** Where it was saved from, as it is shown: «la TV», «el móvil». */
	changedBy: string;
	/** Sounding when saved, not paused (#700); unset from players before it. */
	playing?: boolean;
	/** The queue is Modo DJ's, as it was started: it goes on so when brought back or taken home. */
	dj?: DjOptions | null;
	/**
	 * With songs of Seilide's «Tu música» in it (#700): every song in order, the house's by its id
	 * and Seilide's as `{ own: id }`, and the one on among them. Only then: `trackIds` has the
	 * house's alone, as always.
	 */
	entries?: QueueEntry[];
	entryIndex?: number;
}

export type QueueEntry = number | { own: number };

const isEntry = (e: unknown): e is QueueEntry =>
	Number.isInteger(e) ||
	(typeof e === 'object' && e !== null && Number.isInteger((e as { own?: unknown }).own));

/**
 * A song for the house to put on (#700): its own by id, or one of Seilide's by its title and artist,
 * if it has it too (the same song in the family's bucket and in its folder).
 */
export type HouseSong = number | { title: string; artist: string; durationSec: number | null };

/** The saved queue, as the page gets it back: the tracks that are still there. */
export interface SavedQueue extends Omit<QueueSave, 'trackIds'> {
	tracks: MusicTrack[];
	updatedAt: string;
}

/** A save from a page, only if it is well formed; the index within the queue. */
export function parseQueueSave(body: unknown): QueueSave | null {
	if (!body || typeof body !== 'object') return null;
	const b = body as Record<string, unknown>;
	const { trackIds, index, positionSec, radio, changedBy } = b;
	const podcast = b.podcast ?? null;
	if (!Array.isArray(trackIds) || trackIds.length > 5000) return null;
	if (!trackIds.every((id) => Number.isInteger(id))) return null;
	if (!Number.isInteger(index) || typeof positionSec !== 'number' || !Number.isFinite(positionSec))
		return null;
	if (radio !== null && typeof radio !== 'string') return null;
	if (podcast !== null && !Number.isInteger(podcast)) return null;
	const entries =
		Array.isArray(b.entries) && b.entries.length <= 5000 && b.entries.every(isEntry)
			? (b.entries as QueueEntry[])
			: null;
	if (!trackIds.length && !entries?.length && radio === null && podcast === null) return null;
	if (typeof changedBy !== 'string' || !changedBy.trim()) return null;
	// One not well formed is left out: the songs go on, without the DJ.
	const dj = b.dj == null ? null : parseDjOptions(b.dj);
	return {
		trackIds,
		index: trackIds.length ? Math.min(Math.max(index as number, 0), trackIds.length - 1) : 0,
		positionSec: Math.max(positionSec, 0),
		shuffle: b.shuffle === true,
		repeat: b.repeat === true,
		single: b.single === true,
		radio,
		podcast: podcast as number | null,
		changedBy: changedBy.trim().slice(0, 50),
		...(typeof b.playing === 'boolean' ? { playing: b.playing } : {}),
		...(dj ? { dj } : {}),
		...(entries?.length
			? {
					entries,
					entryIndex: Number.isInteger(b.entryIndex)
						? Math.min(Math.max(b.entryIndex as number, 0), entries.length - 1)
						: 0
				}
			: {})
	};
}

/** The bars' notice of «para dentro de media hora»: «a las 23:30». */
export const stopTime = (at: number) =>
	`a las ${new Date(at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;

/**
 * Long audios without an album (a podcast downloaded, a talk) go on where they were left, on any
 * device; songs and albums start from the beginning, as always.
 */
export const RESUME_MIN_SEC = 10 * 60;
/** This close to the end, it was heard: the next time it starts again. */
export const RESUME_END_SEC = 30;

export function resumable(t: MusicTrack) {
	return t.albumId === 0 && !t.clip && !t.src && (t.durationSec ?? 0) >= RESUME_MIN_SEC;
}

/** Where a long audio was left (0: heard, or started again). */
export interface ProgressSave {
	trackId: number;
	positionSec: number;
}

export function parseProgressSave(body: unknown): ProgressSave | null {
	if (!body || typeof body !== 'object') return null;
	const { trackId, positionSec } = body as Record<string, unknown>;
	if (!Number.isInteger(trackId) || (trackId as number) <= 0) return null;
	if (typeof positionSec !== 'number' || !Number.isFinite(positionSec)) return null;
	return { trackId: trackId as number, positionSec: Math.max(positionSec, 0) };
}
