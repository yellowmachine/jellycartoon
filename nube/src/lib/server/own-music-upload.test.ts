import { describe, expect, test } from 'bun:test';
import { uploadKey } from './own-music-upload.ts';

const b = { prefix: 'musica/' };

describe('uploadKey', () => {
	test('inside the folder chosen, as it is in the bucket', () => {
		expect(uploadKey(b, { folder: 'Año 1', path: 'Queen/01 - Canción.FLAC' })).toBe(
			'musica/Año 1/Queen/01 - Canción.FLAC'
		);
		expect(uploadKey({ prefix: '' }, { folder: null, path: 'suelta.mp3' })).toBe('suelta.mp3');
	});
	test('a Mac’s accents, as the rest', () => {
		expect(uploadKey(b, { path: 'Cancio\u0301n.mp3' })).toBe('musica/Canci\u00f3n.mp3');
	});
	test('never out of the music’s folder', () => {
		expect(uploadKey(b, { folder: '../otra', path: 'a.mp3' })).toBeNull();
		expect(uploadKey(b, { folder: '', path: '../../a.mp3' })).toBe('musica/a.mp3');
	});
	test('only music and pictures', () => {
		expect(uploadKey(b, { path: 'a.exe' })).toBeNull();
		expect(uploadKey(b, { path: 'cover.jpg' })).toBe('musica/cover.jpg');
		expect(uploadKey(b, {})).toBeNull();
	});
	test('not longer than S3 takes', () => {
		const long = Array(8).fill('ñ'.repeat(100)).join('/');
		expect(uploadKey(b, { path: `${long}/a.mp3` })).toBeNull();
	});
});
