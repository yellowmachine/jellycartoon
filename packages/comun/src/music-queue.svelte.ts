import { onMount, untrack } from 'svelte';
import { page } from '$app/state';
import { shownDeviceName } from './device-name.svelte.ts';
import type { MusicTrack, QueueSave, SavedQueue } from './music.ts';
import { dj } from './dj.svelte.ts';
import { music } from './music-player.svelte.ts';
import type { PodcastPlaying } from './podcasts.ts';
import type { RadioStream } from './radio.ts';

/**
 * What this browser plays, kept on the server (/api/music/queue) to go on with it after closing
 * the app, here or on another device. Only a browser that has played saves: one that only
 * brought the queue back, paused, does not overwrite what another device is playing.
 */

/** While it plays, the position is saved this often; on pause and on leaving, at once. */
const EVERY_MS = 15_000;

/** Once per page load: going between the TV view and the rest does not bring it back again. */
let restoredOnce = false;

/**
 * A copy on this device too, for each person: Seilide keeps no queue, and the house may not be
 * reached. A page reloaded (Android discards a silent tab: on a walk without coverage) brings it
 * back from here, with no network.
 */
const localKey = () => {
	const id = (page.data as { user?: { id?: string } | null }).user?.id;
	return id ? `cola-musica:${id}` : null;
};

/** What plays now, as the house would give it back: its tracks themselves, not their ids. */
function keepHere(queue: QueueSave) {
	const key = localKey();
	if (!key) return;
	// The DJ's words are not kept: they are made again.
	const tracks = music.queue.filter((t) => !t.clip);
	const saved: SavedQueue = {
		...queue,
		tracks,
		index: music.queue.slice(0, music.index).filter((t) => !t.clip).length,
		updatedAt: new Date().toISOString()
	};
	try {
		localStorage.setItem(key, JSON.stringify(saved));
	} catch {
		// Full, or not allowed: the server's, if any.
	}
}

function forgetHere() {
	const key = localKey();
	if (key) localStorage.removeItem(key);
}

function savedHere(): SavedQueue | null {
	const key = localKey();
	if (!key) return null;
	try {
		const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as SavedQueue | null;
		return saved && Array.isArray(saved.tracks) && Number.isInteger(saved.index) ? saved : null;
	} catch {
		return null;
	}
}

/** As the queue says where it was saved from: «Sonaba en la TV», or the name given in Ajustes. */
function deviceName() {
	return shownDeviceName(page.url.pathname === '/tv' || page.url.pathname.startsWith('/tv/'));
}

/**
 * The saved queue, paused, if nothing is on; when the server saved it, if it was brought back from
 * there.
 */
async function restore() {
	// The server's (the house's: maybe from another device); without one, or no network, this one's.
	const fromServer: SavedQueue | null = await fetch('/api/music/queue')
		.then((res) => (res.ok ? res.json() : null))
		.catch(() => null);
	const saved = fromServer ?? savedHere();
	// Something started while it was being asked for: that one.
	if (!saved || music.current || music.radio || music.podcast || music.listening) return null;
	let radio: RadioStream | null = null;
	if (saved.radio) {
		radio = await fetch(`/api/radio/${saved.radio}`)
			.then((res) => (res.ok ? res.json() : null))
			.catch(() => null);
		if (!radio) return null;
	}
	let podcast: PodcastPlaying | null = null;
	if (saved.podcast) {
		podcast = await fetch(`/api/podcasts/episodes/${saved.podcast}`)
			.then((res) => (res.ok ? res.json() : null))
			.catch(() => null);
		if (!podcast) return null;
	}
	if (music.current || music.radio || music.podcast || music.listening) return null;
	music.restore(saved, radio, podcast);
	if (saved.dj && saved.tracks.length && !radio && !podcast) dj.resume(saved.dj);
	// Only the server's is cleared there when the player closes.
	return fromServer ? saved.updatedAt : null;
}

/** Call it while the component with the `<audio>` (MusicBar) is being created. */
export function keepQueue() {
	/** This browser has played since it was opened: what it has is what to save. */
	let owner = false;
	/**
	 * It has had a queue since it was opened (played, or brought back): one emptied then was closed
	 * or ended, and this device's copy goes too. Not before: the page opens empty, and its copy is
	 * still to be brought back.
	 */
	let hadQueue = false;
	/**
	 * When its last save was made, or the one it brought back: closing the player clears only that
	 * one, so that it does not come back the next time.
	 */
	let savedAt: string | null = null;

	function snapshot(): QueueSave {
		// The DJ's words are not songs, nor what is not the library's (a prayer): left out, and so
		// is Modo DJ.
		const isSong = (t: MusicTrack) => !t.clip && !t.src;
		const songs = music.queue.filter(isSong);
		// Seilide's «Tu música» too, apart (#700): by its id there, for the house to look for it.
		const isEntry = (t: MusicTrack) => isSong(t) || (t.own === true && !t.clip);
		const hasOwn = music.queue.some((t) => t.own === true);
		return {
			trackIds: songs.map((t) => t.id),
			index: music.queue.slice(0, music.index).filter(isSong).length,
			positionSec: untrack(() => music.positionSec),
			shuffle: music.shuffle,
			repeat: music.repeat,
			single: music.single,
			radio: music.radio?.uuid ?? null,
			podcast: music.podcast?.id ?? null,
			changedBy: untrack(deviceName),
			playing: music.playing,
			dj: dj.on ? $state.snapshot(dj.options) : null,
			...(hasOwn
				? {
						entries: music.queue.filter(isEntry).map((t) => (t.own ? { own: t.id } : t.id)),
						entryIndex: music.queue.slice(0, music.index).filter(isEntry).length
					}
				: {})
		};
	}

	/** Saves sent so far: only the last one's answer says when the server's copy was saved. */
	let sent = 0;

	/** The last save, until it is answered: clearing waits for it (see clear). */
	let saving: Promise<void> = Promise.resolve();

	function save(queue: QueueSave) {
		keepHere(queue);
		saving = send(queue);
		return saving;
	}

	// keepalive: the last one, from pagehide, still arrives after the page has gone.
	async function send(queue: QueueSave) {
		const mine = ++sent;
		const res = await fetch('/api/music/queue', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(queue),
			keepalive: true
		}).catch(() => null);
		// An older one answering late would leave a savedAt that is no longer the server's: closing
		// the player would then not clear the queue, and it would come back (#45).
		const answer = res?.ok ? await res.json().catch(() => ({})) : null;
		if (answer && mine === sent) savedAt = answer.savedAt;
		// It goes on in Seilide, on the phone (#801): the house's answer, only.
		if (answer?.pause === true) music.pause();
	}

	/**
	 * After the save that is on its way, if there is one: at the end of an episode or of the queue,
	 * the pause is saved a moment before it closes, and clearing with the savedAt from before left
	 * that save on the server, to come back the next time.
	 */
	function clear() {
		void saving.then(() => {
			const at = savedAt;
			savedAt = null;
			if (at)
				void fetch(`/api/music/queue?savedAt=${encodeURIComponent(at)}`, {
					method: 'DELETE',
					keepalive: true
				}).catch(() => {});
		});
	}

	onMount(() => {
		if (!restoredOnce && !music.current && !music.radio && !music.podcast && !music.listening) {
			restoredOnce = true;
			void restore().then((at) => {
				if (at) savedAt = at;
			});
		}
		const leave = () => {
			if (music.playing) void save(untrack(snapshot));
		};
		addEventListener('pagehide', leave);
		return () => removeEventListener('pagehide', leave);
	});

	// Whenever what is on changes, and on pause, with where it was.
	$effect(() => {
		const queue = snapshot();
		const playing = music.playing;
		if (playing) owner = true;
		if (!queue.trackIds.length && !queue.entries?.length && !queue.radio && !queue.podcast) {
			// Closed, or at the end of the queue.
			owner = false;
			if (hadQueue) forgetHere();
			hadQueue = false;
			clear();
			return;
		}
		hadQueue = true;
		if (!owner) return;
		void save(queue);
		if (!playing) return;
		const timer = setInterval(() => void save(untrack(snapshot)), EVERY_MS);
		return () => clearInterval(timer);
	});
}
