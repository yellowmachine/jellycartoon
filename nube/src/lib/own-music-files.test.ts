import { describe, expect, test } from 'bun:test';
import { uploadable } from './own-music-files.ts';

const paths = (list: string[]) => uploadable(list.map((path) => ({ path }))).map((f) => f.path);

describe('uploadable', () => {
	test('songs and their folder’s cover, covers first', () => {
		expect(
			paths(['Q/01.flac', 'Q/02.flac', 'Q/cover.jpg', 'Q/back.jpg', 'Q/disco.cue', 'Q/x.log'])
		).toEqual(['Q/cover.jpg', 'Q/01.flac', 'Q/02.flac']);
	});
	test('not the pictures of a folder without songs', () => {
		expect(paths(['Q/01.mp3', 'Q/Artwork/folder.jpg'])).toEqual(['Q/01.mp3']);
	});
	test('a cover alone, for a folder already there', () => {
		expect(paths(['cover.jpg'])).toEqual(['cover.jpg']);
	});
	test('not hidden files', () => {
		expect(paths(['Q/._01.mp3', '.DS_Store'])).toEqual([]);
	});
});
