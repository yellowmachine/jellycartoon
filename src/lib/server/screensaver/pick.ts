/**
 * Where a screensaver frame is taken from (#706), apart from the server's (frames.ts), to be
 * tested: a segment of an episode's HLS video, between the opening and the credits.
 */

/** Past the opening, before the credits. */
export const FROM = 0.1;
export const TO = 0.85;

export interface Segments {
	/** The init segment (EXT-X-MAP). */
	init: string;
	segments: { file: string; start: number; duration: number }[];
	total: number;
}

/** An HLS media playlist's segments, with where each starts; null if it has none or no init. */
export function parseSegments(playlist: string): Segments | null {
	const init = /#EXT-X-MAP:URI="([^"]+)"/.exec(playlist)?.[1];
	if (!init) return null;
	const segments: Segments['segments'] = [];
	let duration: number | null = null;
	let total = 0;
	for (const raw of playlist.split('\n')) {
		const line = raw.trim();
		const inf = /^#EXTINF:([\d.]+)/.exec(line);
		if (inf) duration = Number(inf[1]);
		else if (line && !line.startsWith('#') && duration !== null) {
			segments.push({ file: line, start: total, duration });
			total += duration;
			duration = null;
		}
	}
	return segments.length ? { init, segments, total } : null;
}

/** The segment where the moment `r` (0–1) of the part between FROM and TO falls. */
export function segmentAt({ segments, total }: Segments, r: number) {
	const at = total * (FROM + (TO - FROM) * r);
	return segments.find((s) => at < s.start + s.duration) ?? segments.at(-1)!;
}

/** «Dragon Ball Z · T2 E14»; a film, «Mi vecino Totoro (1988)». */
export function captionOf(
	item: { series: string; season: number; number: number } | { film: string; year: number | null }
) {
	return 'series' in item
		? `${item.series} · T${item.season} E${item.number}`
		: `${item.film}${item.year ? ` (${item.year})` : ''}`;
}
