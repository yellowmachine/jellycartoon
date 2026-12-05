/**
 * The house's browsers playing now (#708), for what sounds in the house (sounding.ts): every
 * position a browser of the house's app saves (watch-time.ts), whoever's, by its session. On its
 * own, with no imports: watch-time.ts and mpv.ts import each other already.
 */

export type Target =
	{ episodeId: number } | { movieId: number } | { channelId: string } | { shortcutId: number };

/** Without news for longer, a browser is no longer playing. */
const STALE_MS = 60_000;
/** Without moving for longer, it is paused. */
const STILL_MS = 20_000;

interface Playing {
	target: Target;
	positionSec: number;
	device: string;
	at: number;
	movedAt: number;
}

/** Each browser playing, by its session (a source of watch-time.ts), in memory. */
const browsers = new Map<string, Playing>();

/**
 * Every position a browser of the house's app saves (watch-time.ts), whoever's. A phone, said so
 * by its page («el móvil»: no name given in Ajustes), left out: it may be out of the house.
 */
export function notePlaying(source: string, target: Target, positionSec: number, device: string) {
	if (device === 'el móvil') {
		browsers.delete(source);
		return;
	}
	const now = Date.now();
	const before = browsers.get(source);
	const moved =
		!before ||
		JSON.stringify(before.target) !== JSON.stringify(target) ||
		before.positionSec !== positionSec;
	browsers.set(source, {
		target,
		positionSec,
		device,
		at: now,
		movedAt: moved ? now : (before?.movedAt ?? now)
	});
}

/** Those still playing (sent lately and moving): paused, left out. */
export function browsersPlaying(now = Date.now()) {
	for (const [source, p] of browsers) if (now - p.at >= STALE_MS) browsers.delete(source);
	return [...browsers.values()].filter((p) => now - p.movedAt < STILL_MS);
}
