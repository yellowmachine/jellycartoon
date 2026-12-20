import { describe, expect, test } from 'bun:test';
import { cleanRelative, insideUploads, uploadTarget } from './upload-paths.ts';

describe('cleanRelative', () => {
	test('keeps a folder and its file', () => {
		expect(cleanRelative('Queen/A Night at the Opera/01 Death on Two Legs.flac')).toBe(
			'Queen/A Night at the Opera/01 Death on Two Legs.flac'
		);
	});
	test('never leaves Subidas', () => {
		expect(cleanRelative('../../etc/passwd')).toBe('etc/passwd');
		expect(cleanRelative('/a/./b//c.mp3')).toBe('a/b/c.mp3');
	});
	test('no names hidden by a dot, no control characters nor backslashes', () => {
		expect(cleanRelative('.parciales/x.mp3')).toBe('parciales/x.mp3');
		expect(cleanRelative('a\\b\u0000c.mp3')).toBe('abc.mp3');
	});
	test('nothing left', () => {
		expect(cleanRelative('/../.')).toBeNull();
	});
});

describe('uploadTarget', () => {
	test('inside the folder chosen', () => {
		expect(uploadTarget({ folder: 'Rock', path: 'Queen/01.flac' })).toBe(
			'Subidas/Rock/Queen/01.flac'
		);
		expect(uploadTarget({ folder: '', path: 'suelta.MP3' })).toBe('Subidas/suelta.MP3');
	});
	test('only music', () => {
		expect(uploadTarget({ folder: '', path: 'Queen/cover.jpg' })).toBeNull();
		expect(uploadTarget({})).toBeNull();
	});
});

describe('insideUploads', () => {
	test('only what is inside Subidas', () => {
		expect(insideUploads('Subidas/Queen')).toBe('Subidas/Queen');
		expect(insideUploads('Subidas/Queen/01.flac')).toBe('Subidas/Queen/01.flac');
		expect(insideUploads('Subidas')).toBeNull();
		expect(insideUploads('Rock/Queen')).toBeNull();
		expect(insideUploads('Subidas/../Rock')).toBe('Subidas/Rock');
	});
});
