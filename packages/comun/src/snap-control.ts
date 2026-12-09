/**
 * Altavoces through a satellite (#751, phase 1): a snapserver of the home's network, whichever it
 * is (the house's, one on a satellite, another Raspberry), read and ordered by the satellite, which
 * is inside that network as Seilide is not. Shared by the satellite (which copies this file: no
 * other imports) and Seilide.
 *
 * Its control API (JSON-RPC, https://github.com/snapcast/snapcast/blob/develop/doc/json_rpc_api/control.md)
 * asks no password, and some of its methods make the server start a program (Stream.AddStream with
 * a control script): so the satellite does only the orders below, each as one fixed call.
 */

/** A source of the snapserver: what it plays, and what can be asked of it. */
export interface SnapStream {
	id: string;
	/** Sound coming in now (`status` «playing»); «idle», nothing. */
	playing: boolean;
	/** Its player, if it says (a control script): «playing», «paused», «stopped». */
	playback: 'playing' | 'paused' | 'stopped' | null;
	/** What it lets be done (its `can…` properties): a pipe, such as the house's, nothing. */
	can: { play: boolean; pause: boolean; next: boolean; previous: boolean; stop: boolean };
	/** What it says it plays, if it says (a control script's metadata). */
	meta: { title?: string; artist?: string; album?: string; artUrl?: string } | null;
}

/** A speaker: a snapclient. */
export interface SnapClient {
	id: string;
	/** Its name in Snapcast, or its machine's. */
	name: string;
	connected: boolean;
	/** 0–100. */
	volume: number;
	muted: boolean;
}

/** Speakers that play the same source together, muted together. */
export interface SnapGroup {
	id: string;
	name: string;
	streamId: string;
	muted: boolean;
	clients: SnapClient[];
}

/** What the snapserver plays, and where. */
export interface SnapStatus {
	streams: SnapStream[];
	groups: SnapGroup[];
}

/**
 * The house's source on its snapserver (deploy/snapserver.conf): with its control script (#751,
 * phase 2) it says what plays, but its cover is at the snapserver's own address, only at home.
 */
export const HOUSE_STREAM = 'JellyCartoon';

/** The commands of Stream.Control asked from Seilide: seeking is not among them. */
export const SNAP_COMMANDS = ['play', 'pause', 'next', 'previous', 'stop'] as const;
export type SnapCommand = (typeof SNAP_COMMANDS)[number];

/** What Seilide may ask a satellite to do on its snapserver; nothing else. */
export type SnapOrder =
	/** Its player, if the source lets it (`can`): play, pause, next, previous, stop. */
	| { id: string; kind: 'control'; streamId: string; command: SnapCommand }
	/** A group's speakers silent, or back. */
	| { id: string; kind: 'silencio'; groupId: string; muted: boolean }
	/** A speaker's volume, 0–100. */
	| { id: string; kind: 'volumen'; clientId: string; percent: number };

export interface SnapOrderResult {
	id: string;
	/** What went wrong (the server's words); none, done. */
	problem?: string;
}

/** Its ids are short: anything longer is not one. */
const MAX_ID = 200;
const isId = (v: unknown): v is string =>
	typeof v === 'string' && v.length > 0 && v.length <= MAX_ID;

/**
 * The one call an order makes, checked: null if it is not one of them, or is not well made. The
 * satellite sends nothing else to its snapserver.
 */
export function rpcOf(order: unknown): { method: string; params: object } | null {
	if (!order || typeof order !== 'object') return null;
	const o = order as Record<string, unknown>;
	switch (o.kind) {
		case 'control':
			if (!isId(o.streamId) || !SNAP_COMMANDS.includes(o.command as SnapCommand)) return null;
			return {
				method: 'Stream.Control',
				params: { id: o.streamId, command: o.command, params: {} }
			};
		case 'silencio':
			if (!isId(o.groupId) || typeof o.muted !== 'boolean') return null;
			return { method: 'Group.SetMute', params: { id: o.groupId, mute: o.muted } };
		case 'volumen': {
			const p = o.percent;
			if (!isId(o.clientId) || typeof p !== 'number' || !Number.isInteger(p) || p < 0 || p > 100)
				return null;
			return { method: 'Client.SetVolume', params: { id: o.clientId, volume: { percent: p } } };
		}
		default:
			return null;
	}
}

const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const optional = (v: unknown, max = 300) =>
	typeof v === 'string' && v ? v.slice(0, max) : undefined;
/** «artist» is a list of names in its metadata. */
const names = (v: unknown) =>
	Array.isArray(v) ? optional(v.filter((x) => typeof x === 'string').join(', ')) : optional(v);

function streamOf(s: Record<string, unknown>): SnapStream | null {
	if (!isId(s.id)) return null;
	const p = (s.properties ?? {}) as Record<string, unknown>;
	const m = p.metadata as Record<string, unknown> | undefined;
	const meta = m
		? {
				title: optional(m.title),
				artist: names(m.artist),
				album: optional(m.album),
				// Only a web address: it is shown as an image.
				artUrl: /^https?:\/\//.test(str(m.artUrl, 1000)) ? str(m.artUrl, 1000) : undefined
			}
		: null;
	const playback = ['playing', 'paused', 'stopped'].includes(p.playbackStatus as string)
		? (p.playbackStatus as SnapStream['playback'])
		: null;
	return {
		id: s.id,
		playing: s.status === 'playing',
		playback,
		can: {
			play: p.canPlay === true,
			pause: p.canPause === true,
			next: p.canGoNext === true,
			previous: p.canGoPrevious === true,
			stop: p.canControl === true
		},
		meta: meta && Object.values(meta).some(Boolean) ? meta : null
	};
}

function clientOf(c: Record<string, unknown>): SnapClient | null {
	if (!isId(c.id)) return null;
	const config = (c.config ?? {}) as Record<string, unknown>;
	const volume = (config.volume ?? {}) as Record<string, unknown>;
	const host = (c.host ?? {}) as Record<string, unknown>;
	const percent = Number(volume.percent);
	return {
		id: c.id,
		name: str(config.name, 100) || str(host.name, 100) || c.id,
		connected: c.connected === true,
		volume: Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent))) : 0,
		muted: volume.muted === true
	};
}

/** A list of the server's, at most this long: more is not a home. */
const MAX_ITEMS = 50;
const list = (v: unknown) =>
	(Array.isArray(v) ? v : [])
		.slice(0, MAX_ITEMS)
		.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');

/** Server.GetStatus's `result.server`, as Seilide is told it; null, not one. */
export function summarize(server: unknown): SnapStatus | null {
	if (!server || typeof server !== 'object') return null;
	const s = server as Record<string, unknown>;
	if (!Array.isArray(s.streams) || !Array.isArray(s.groups)) return null;
	return {
		streams: list(s.streams).flatMap((x) => streamOf(x) ?? []),
		groups: list(s.groups).flatMap((g) => {
			if (!isId(g.id)) return [];
			return [
				{
					id: g.id,
					name: str(g.name, 100),
					streamId: str(g.stream_id, MAX_ID),
					muted: g.muted === true,
					clients: list(g.clients).flatMap((c) => clientOf(c) ?? [])
				}
			];
		})
	};
}

const bool = (v: unknown) => v === true;

/** A status as a satellite sends it (`summarize`'s), checked again by Seilide; null, not one. */
export function statusOf(v: unknown): SnapStatus | null {
	if (!v || typeof v !== 'object') return null;
	const s = v as Record<string, unknown>;
	if (!Array.isArray(s.streams) || !Array.isArray(s.groups)) return null;
	return {
		streams: list(s.streams).flatMap((x): SnapStream[] => {
			if (!isId(x.id)) return [];
			const can = (x.can ?? {}) as Record<string, unknown>;
			const m = x.meta as Record<string, unknown> | null | undefined;
			const meta =
				m && typeof m === 'object'
					? {
							title: optional(m.title),
							artist: optional(m.artist),
							album: optional(m.album),
							artUrl: /^https?:\/\//.test(str(m.artUrl, 1000)) ? str(m.artUrl, 1000) : undefined
						}
					: null;
			return [
				{
					id: x.id,
					playing: bool(x.playing),
					playback: ['playing', 'paused', 'stopped'].includes(x.playback as string)
						? (x.playback as SnapStream['playback'])
						: null,
					can: {
						play: bool(can.play),
						pause: bool(can.pause),
						next: bool(can.next),
						previous: bool(can.previous),
						stop: bool(can.stop)
					},
					meta: meta && Object.values(meta).some(Boolean) ? meta : null
				}
			];
		}),
		groups: list(s.groups).flatMap((g): SnapGroup[] => {
			if (!isId(g.id)) return [];
			return [
				{
					id: g.id,
					name: str(g.name, 100),
					streamId: str(g.streamId, MAX_ID),
					muted: bool(g.muted),
					clients: list(g.clients).flatMap((c): SnapClient[] => {
						if (!isId(c.id)) return [];
						const volume = Number(c.volume);
						return [
							{
								id: c.id,
								name: str(c.name, 100) || c.id,
								connected: bool(c.connected),
								volume: Number.isFinite(volume)
									? Math.max(0, Math.min(100, Math.round(volume)))
									: 0,
								muted: bool(c.muted)
							}
						];
					})
				}
			];
		})
	};
}
