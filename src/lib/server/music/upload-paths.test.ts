import { describe, expect, test } from 'bun:test';
import { cleanRelative } from 'comun/upload-names.ts';
import { folderAsIs, insideUploads, newFolder, uploadTarget } from './upload-paths.ts';

describe('cleanRelative', () => {
	test('keeps a folder and its file', () => {
		expect(cleanRelative('Queen/A Night at the Opera/01 Death on Two Legs.flac')).toBe(
			'Queen/A Night at the Opera/01 Death on Two Legs.flac'
		);
	});
	test('never leaves the folder', () => {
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

describe('folderAsIs', () => {
	test('as it is on the disk', () => {
		expect(folderAsIs('AC-DC/Back in Black ')).toBe('AC-DC/Back in Black ');
		expect(folderAsIs('')).toBe('');
	});
	test('never out of the music, nor hidden', () => {
		expect(folderAsIs('../otra')).toBeNull();
		expect(folderAsIs('Rock/../..')).toBeNull();
		expect(folderAsIs('.parciales')).toBeNull();
	});
});

describe('uploadTarget', () => {
	test('inside the folder chosen', () => {
		expect(uploadTarget({ folder: 'Rock', path: 'Queen/01.flac' }, '')).toBe('Rock/Queen/01.flac');
		expect(uploadTarget({ folder: '', path: 'suelta.MP3' }, '')).toBe('suelta.MP3');
	});
	test('only in Subidas with an old compose', () => {
		expect(uploadTarget({ folder: 'Rock', path: 'a.mp3' }, 'Subidas')).toBe('Subidas/Rock/a.mp3');
	});
	test('only music, and only inside', () => {
		expect(uploadTarget({ folder: '', path: 'Queen/cover.jpg' }, '')).toBeNull();
		expect(uploadTarget({ folder: '../x', path: 'a.mp3' }, '')).toBeNull();
		expect(uploadTarget({}, '')).toBeNull();
	});
});

describe('newFolder', () => {
	test('inside its parent, the name cleaned', () => {
		expect(newFolder('Rock', ' Queen ')).toBe('Rock/Queen');
		expect(newFolder('', 'Queen')).toBe('Queen');
		expect(newFolder('Rock', '..')).toBeNull();
		expect(newFolder('..', 'Queen')).toBeNull();
	});
});

describe('insideUploads', () => {
	test('only what is inside Subidas', () => {
		expect(insideUploads('Subidas/Queen')).toBe(true);
		expect(insideUploads('Subidas')).toBe(false);
		expect(insideUploads('Rock/Queen')).toBe(false);
		expect(insideUploads('Subidas/../Rock')).toBe(false);
	});
});
