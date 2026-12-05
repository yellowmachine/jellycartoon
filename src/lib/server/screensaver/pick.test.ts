import { describe, expect, test } from 'bun:test';
import { captionOf, parseSegments, segmentAt } from './pick.ts';

const playlist = `#EXTM3U
#EXT-X-VERSION:7
#EXT-X-TARGETDURATION:10
#EXT-X-MAP:URI="init_0.mp4"
#EXTINF:10.0,
seg_00000.m4s
#EXTINF:10.0,
seg_00001.m4s
#EXTINF:10.0,
seg_00002.m4s
#EXTINF:10.0,
seg_00003.m4s
#EXT-X-ENDLIST
`;

describe('screensaver frames (#706)', () => {
	test('the segments of an HLS playlist, with where each starts', () => {
		const s = parseSegments(playlist)!;
		expect(s.init).toBe('init_0.mp4');
		expect(s.total).toBe(40);
		expect(s.segments[2]).toEqual({ file: 'seg_00002.m4s', start: 20, duration: 10 });
		expect(parseSegments('#EXTM3U\n')).toBeNull();
	});

	test('a segment between the opening and the credits', () => {
		const s = parseSegments(playlist)!;
		expect(segmentAt(s, 0).file).toBe('seg_00000.m4s'); // 4 s
		expect(segmentAt(s, 0.5).file).toBe('seg_00001.m4s'); // 19 s
		expect(segmentAt(s, 1).file).toBe('seg_00003.m4s'); // 34 s
	});

	test('what it is, small beside the time', () => {
		expect(captionOf({ series: 'Dragon Ball Z', season: 2, number: 14 })).toBe(
			'Dragon Ball Z · T2 E14'
		);
		expect(captionOf({ film: 'Mi vecino Totoro', year: 1988 })).toBe('Mi vecino Totoro (1988)');
		expect(captionOf({ film: 'Coco', year: null })).toBe('Coco');
	});
});
