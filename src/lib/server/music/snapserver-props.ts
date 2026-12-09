import type { SnapcastState } from 'comun/music.ts';

/**
 * The house's music as its snapserver is told it (#751, phase 2), by the control script on its
 * source (deploy/snapserver-plugin.ts): what plays, and what can be asked of it, in Snapcast's own
 * words (https://github.com/snapcast/snapcast/blob/develop/doc/json_rpc_api/stream_plugin.md).
 * Then anything that watches the snapserver (a satellite, Snapweb) sees its title and cover, and
 * pauses, skips and stops it by the standard way. Nothing here reads files or the network.
 */

export interface PluginProperties {
	playbackStatus: 'playing' | 'paused' | 'stopped';
	loopStatus: 'none' | 'track' | 'playlist';
	shuffle: boolean;
	/** Seconds. */
	position: number;
	canControl: boolean;
	canPlay: boolean;
	canPause: boolean;
	canGoNext: boolean;
	canGoPrevious: boolean;
	canSeek: boolean;
}

export interface PluginMetadata {
	title?: string;
	artist?: string[];
	album?: string;
	/** Seconds. */
	duration?: number;
	/** A web address: a station's logo. */
	artUrl?: string;
	/** The image itself: snapserver keeps it and gives it its own address. */
	artData?: { data: string; extension: string };
}

/** What it says now: the cover, by the album whose file goes in `artData`. */
export interface PluginView {
	properties: PluginProperties;
	metadata: Omit<PluginMetadata, 'artData'>;
	/** The library album whose cover goes with it; null, none. */
	coverAlbumId: number | null;
}

export function pluginView(s: SnapcastState): PluginView {
	const on = s.available && s.active && Boolean(s.track || s.radio || s.episode);
	const listed = on && !s.radio;
	const properties: PluginProperties = {
		playbackStatus: !on ? 'stopped' : s.paused ? 'paused' : 'playing',
		loopStatus: s.repeat ? (s.single ? 'track' : 'playlist') : 'none',
		shuffle: s.shuffle,
		position: Math.max(0, s.positionSec ?? 0),
		canControl: s.available,
		canPlay: on,
		canPause: on,
		canGoNext:
			listed &&
			Boolean(s.track) &&
			(s.dj ||
				(s.playlistPos !== null && s.playlistCount !== null && s.playlistPos < s.playlistCount)),
		// Back to the start of the track, or the one before.
		canGoPrevious: listed,
		canSeek: listed && (s.durationSec ?? 0) > 0
	};
	if (!on) return { properties, metadata: {}, coverAlbumId: null };
	if (s.track) {
		const t = s.track;
		return {
			properties,
			metadata: {
				title: t.clip ? 'Modo DJ' : t.title,
				artist: t.artist ? [t.artist] : undefined,
				album: t.album || undefined,
				duration: s.durationSec ?? t.durationSec ?? undefined,
				// Seilide's own songs bring their cover by address; the library's, by file.
				artUrl: t.cover && /^https:\/\//.test(t.cover) ? t.cover : undefined
			},
			coverAlbumId: !t.src && !t.own && t.hasCover && t.albumId > 0 ? t.albumId : null
		};
	}
	if (s.radio) {
		const r = s.radio;
		return {
			properties,
			metadata: {
				title: s.nowPlaying || r.name,
				artist: s.nowPlaying ? [r.name] : undefined,
				artUrl: r.favicon && /^https:\/\//.test(r.favicon) ? r.favicon : undefined
			},
			coverAlbumId: null
		};
	}
	const e = s.episode!;
	return {
		properties,
		metadata: {
			title: e.title,
			album: e.subtitle,
			duration: s.durationSec ?? e.durationSec ?? undefined
		},
		coverAlbumId: null
	};
}

/**
 * What to tell the snapserver, only when it changes: not for the position alone (it moves every
 * second; snapserver counts it on its own while it plays). The metadata only when it changed: it
 * keeps the last one otherwise.
 */
export function pluginChanges() {
	let lastProps = '';
	let lastMeta = '';
	return (
		view: PluginView
	): { properties: PluginProperties; metadata?: PluginView['metadata'] } | null => {
		const { position: _, ...rest } = view.properties;
		const props = JSON.stringify(rest);
		const meta = JSON.stringify([view.metadata, view.coverAlbumId]);
		if (props === lastProps && meta === lastMeta) return null;
		lastProps = props;
		const metaChanged = meta !== lastMeta;
		lastMeta = meta;
		return metaChanged
			? { properties: view.properties, metadata: view.metadata }
			: { properties: view.properties };
	};
}

/** Snapserver's commands (Plugin.Stream.Player.Control) as the house's own. */
export type PluginCommand =
	| { action: 'pause'; value: boolean }
	| { action: 'stop' }
	| { action: 'next' }
	| { action: 'previous' }
	| { action: 'seekTo'; value: number }
	| { action: 'shuffle'; value: boolean }
	| { action: 'loop'; repeat: boolean; single: boolean };

/**
 * What snapserver asks, as the house's order: null, not one of them (or not with these
 * values). `now`, what plays, for «playPause» and «seek» (by an offset).
 */
export function pluginCommand(
	method: unknown,
	params: unknown,
	now: SnapcastState
): PluginCommand | null {
	const p = (params && typeof params === 'object' ? params : {}) as Record<string, unknown>;
	if (method === 'Plugin.Stream.Player.Control') {
		const args = (p.params && typeof p.params === 'object' ? p.params : {}) as Record<
			string,
			unknown
		>;
		switch (p.command) {
			case 'play':
				return { action: 'pause', value: false };
			case 'pause':
				return { action: 'pause', value: true };
			case 'playPause':
				return { action: 'pause', value: !now.paused };
			case 'stop':
			case 'next':
			case 'previous':
				return { action: p.command };
			case 'seek': {
				const offset = Number(args.offset);
				if (!Number.isFinite(offset)) return null;
				return { action: 'seekTo', value: Math.max(0, (now.positionSec ?? 0) + offset) };
			}
			case 'setPosition': {
				const position = Number(args.position);
				if (!Number.isFinite(position) || position < 0) return null;
				return { action: 'seekTo', value: position };
			}
			default:
				return null;
		}
	}
	if (method === 'Plugin.Stream.Player.SetProperty') {
		if (typeof p.shuffle === 'boolean') return { action: 'shuffle', value: p.shuffle };
		if (p.loopStatus === 'none') return { action: 'loop', repeat: false, single: false };
		if (p.loopStatus === 'track') return { action: 'loop', repeat: true, single: true };
		if (p.loopStatus === 'playlist') return { action: 'loop', repeat: true, single: false };
	}
	return null;
}
