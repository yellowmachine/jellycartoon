/**
 * «Tu música» (#534), the bucket's files by their names: which are audios and what the browser is
 * asked about each, and which picture is a folder's cover. For its index (server/own-music-index.ts)
 * and for what is uploaded to it (#786), here and in the browser.
 */

/** Audio files by their extension, and the type the browser is asked about (`canPlayType`). */
export const AUDIO_TYPES: Record<string, string> = {
	mp3: 'audio/mpeg',
	m4a: 'audio/mp4',
	aac: 'audio/aac',
	flac: 'audio/flac',
	ogg: 'audio/ogg',
	oga: 'audio/ogg',
	opus: 'audio/ogg; codecs="opus"',
	wav: 'audio/wav',
	wma: 'audio/x-ms-wma'
};

const extOf = (key: string) => key.slice(key.lastIndexOf('.') + 1).toLowerCase();

/** The type of an audio file, by its extension; null, not one. */
export function audioType(key: string) {
	const name = key.slice(key.lastIndexOf('/') + 1);
	if (name.startsWith('.') || !name.includes('.')) return null;
	return AUDIO_TYPES[extOf(key)] ?? null;
}

const COVER_NAMES = ['cover', 'folder', 'front', 'album', 'albumart', 'portada'];
const PICTURE_TYPES: Record<string, string> = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp'
};

export const pictureType = (key: string) => PICTURE_TYPES[extOf(key)] ?? null;

/** A folder's key, with its `/`: `Música/Queen/A Night/`. */
export const folderOf = (key: string) => key.slice(0, key.lastIndexOf('/') + 1);

/**
 * Each folder's cover, of the pictures listed: `cover.jpg`, `folder.jpg`… in that order of names;
 * none of those, the only picture in it if there is just one.
 */
export function folderCovers(keys: string[]) {
	const pictures = new Map<string, string[]>();
	for (const key of keys) {
		if (!pictureType(key)) continue;
		const folder = folderOf(key);
		pictures.set(folder, [...(pictures.get(folder) ?? []), key]);
	}
	const covers = new Map<string, string>();
	for (const [folder, list] of pictures) {
		const named = (key: string) => {
			const name = key.slice(folder.length, key.lastIndexOf('.')).toLowerCase();
			const at = COVER_NAMES.indexOf(name);
			return at === -1 ? Infinity : at;
		};
		const best = [...list].sort((a, b) => named(a) - named(b))[0]!;
		if (named(best) !== Infinity || list.length === 1) covers.set(folder, best);
	}
	return covers;
}

/**
 * Of what was chosen to upload (#786), what goes up: the audios, and the cover of each folder with
 * some, as the index will choose it (not the booklet's twenty scans). Covers first: read with their
 * songs, no other is looked for.
 */
export function uploadable<T extends { path: string }>(chosen: T[]) {
	const audios = chosen.filter((f) => audioType(f.path));
	const folders = new Set(audios.map((f) => folderOf(f.path)));
	const covers = folderCovers(chosen.map((f) => f.path));
	// Pictures alone: for a folder already there.
	const wanted = new Set(
		[...covers].filter(([folder]) => !audios.length || folders.has(folder)).map(([, key]) => key)
	);
	return [...chosen.filter((f) => wanted.has(f.path)), ...audios];
}
