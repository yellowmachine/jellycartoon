/** Not allowed in the names of NTFS and exFAT disks: written as their look-alikes, as yt-dlp does. */
const WIDE: Record<string, string> = {
	'?': '？',
	'"': '＂',
	'/': '⧸',
	'*': '＊',
	'<': '＜',
	'>': '＞',
	':': '：',
	'|': '｜'
};
const NARROW = Object.fromEntries(Object.entries(WIDE).map(([a, b]) => [b, a]));

/** A title, to be part of a file's name. */
export const toFileName = (title: string) => title.replace(/[?"/*<>:|]/g, (c) => WIDE[c]);
/** And back. */
export const fromFileName = (name: string) => name.replace(/[？＂⧸＊＜＞：｜]/g, (c) => NARROW[c]);

/** Its beginning, in at most so many bytes: a file's name has room for 255. */
export function cutBytes(text: string, max: number) {
	const encoder = new TextEncoder();
	let bytes = 0;
	let short = '';
	for (const c of text) {
		bytes += encoder.encode(c).length;
		if (bytes > max) break;
		short += c;
	}
	return short;
}

/**
 * A name from the browser, as a path inside the folder it goes to: no `..`, no names hidden by a dot (the scan
 * would not see them), no control characters nor backslashes. Null if nothing is left.
 */
export function cleanRelative(value: string): string | null {
	const parts = value
		.split('/')
		.map((p) =>
			p
				// eslint-disable-next-line no-control-regex
				.replace(/[\u0000-\u001f\u007f\\]/g, '')
				.trim()
				.replace(/^\.+/, '')
				.trim()
				.slice(0, 200)
		)
		.filter(Boolean);
	return parts.length ? parts.join('/') : null;
}
