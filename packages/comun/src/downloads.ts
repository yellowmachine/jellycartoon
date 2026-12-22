/**
 * What yt-dlp downloads, by its name: after the video, with its 11-character id,
 * `Song [ix5Ntnavdgg].opus`. The house's music and Seilide's «Tu música» treat it alike.
 */
const VIDEO_ID = /\s*\[[\w-]{11}\]$/;

/** A path's or a key's file name, without its extension. */
const nameOf = (file: string) => {
	const base = file.slice(file.lastIndexOf('/') + 1);
	const dot = base.lastIndexOf('.');
	return dot > 0 ? base.slice(0, dot) : base;
};

/**
 * Never an album, whatever its tags say (a folder of songs from many videos is not one): only in
 * Música → Carpetas.
 */
export const isDownload = (file: string) => VIDEO_ID.test(nameOf(file));

/** A file's name as a title: without its extension, nor the video's id. */
export const fileTitle = (file: string) => {
	const name = nameOf(file);
	return name.replace(VIDEO_ID, '').trim() || name;
};
