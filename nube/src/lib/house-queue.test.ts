import { describe, expect, test } from 'bun:test';
import { homeName, placeNow, placeOf, type HouseOffer } from './house-queue.ts';

type Songs = HouseOffer['songs'];
const track = (id: number) => ({ id, mime: 'audio/flac' }) as NonNullable<Songs[number]['track']>;
/** Each 100 s long; null, not in the bucket. */
const songs = (...ids: (number | null)[]): Songs =>
	ids.map((id) => ({ track: id === null ? null : track(id), durationSec: 100 }));
const queue = (list: Songs, index = 0, positionSec = 0, repeat = false) => ({
	songs: list,
	index,
	positionSec,
	repeat
});
const ids = (p: ReturnType<typeof placeNow>) => p?.tracks.map((t) => t.id);

describe('placeNow (#801)', () => {
	test('the same song, where it was, with the time gone by since', () => {
		const p = placeNow(queue(songs(1, 2, 3), 1, 30), 5);
		expect(p).toMatchObject({ start: 1, startSec: 35, missing: 0 });
		expect(ids(p)).toEqual([1, 2, 3]);
	});

	test('the house on to the next ones meanwhile', () => {
		expect(placeNow(queue(songs(1, 2, 3), 0, 90), 115)).toMatchObject({ start: 2, startSec: 5 });
	});

	test('one not in the bucket: the next one that is, from its beginning', () => {
		expect(placeNow(queue(songs(1, null, 3), 1, 30), 0)).toMatchObject({
			start: 1,
			startSec: 0,
			missing: 1
		});
	});

	test('one the browser does not play is as if it were not there', () => {
		const p = placeNow(queue(songs(1, 2), 0, 30), 0, (t) => t.id !== 1);
		expect(p).toMatchObject({ start: 0, startSec: 0, missing: 1 });
		expect(ids(p)).toEqual([2]);
	});

	test('none after it: from the first', () => {
		expect(placeNow(queue(songs(1, 2, null), 2, 30), 0)).toMatchObject({ start: 0, startSec: 0 });
	});

	test('ended meanwhile, nothing; repeating, back to the start', () => {
		expect(placeNow(queue(songs(1, 2), 1, 90), 20)).toBeNull();
		expect(placeNow(queue(songs(1, 2), 1, 90, true), 20)).toMatchObject({
			start: 0,
			startSec: 10
		});
	});

	test('none in the bucket, nothing', () => {
		expect(placeNow(queue(songs(null, null)), 0)).toBeNull();
	});

	test('a song without its length is still on', () => {
		const list = [{ track: track(1), durationSec: null }, ...songs(2)];
		expect(placeNow(queue(list, 0, 10), 500)).toMatchObject({ start: 0, startSec: 510 });
	});
});

test('where it sounds, in words', () => {
	expect(placeOf({ home: 'casa', where: 'altavoces', device: null })).toBe('En casa');
	expect(placeOf({ home: 'casa', where: 'navegador', device: 'la TV' })).toBe('En la TV');
	expect(placeOf({ home: 'musica', where: 'altavoces', device: null })).toBe(
		'En la casa de música'
	);
	expect(homeName('musica')).toBe('en la casa de música');
});
