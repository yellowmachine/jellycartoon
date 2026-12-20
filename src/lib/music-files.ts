/**
 * The music files catalogued, and their type: CD rips in FLAC, Opus, like what yt-dlp gets from
 * YouTube with `-x --audio-format opus` (Ogg), and MP3. Here, without Node, for the upload page
 * too (#776): it leaves out the rest of a folder before sending it.
 */
export const AUDIO_TYPES: Record<string, string> = {
	'.flac': 'audio/flac',
	'.opus': 'audio/ogg',
	'.mp3': 'audio/mpeg'
};

/** `.flac`, from a name or a path; '' without one. */
export const extensionOf = (name: string) => {
	const base = name.slice(name.lastIndexOf('/') + 1);
	const dot = base.lastIndexOf('.');
	return dot > 0 ? base.slice(dot).toLowerCase() : '';
};

export const isAudioName = (name: string) => extensionOf(name) in AUDIO_TYPES;
