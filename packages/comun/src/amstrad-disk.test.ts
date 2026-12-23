import { describe, expect, test } from 'bun:test';
import { diskFiles, fileToRun } from 'comun/amstrad-disk.ts';

/** A disk with these files: `NAME.EXT`, a `*` for a hidden one, `3:` for another user's. */
function disk(files: string[], first = 0xc1) {
	const track = 256 + 9 * 512;
	const d = new Uint8Array(256 + 4 * track).fill(0xe5);
	d.set(new TextEncoder().encode('MV - CPCEMU Disk-File\r\n'));
	for (let t = 0; t < 4; t++) {
		const at = 256 + t * track;
		d.fill(0, at, at + 256);
		d[at + 0x15] = 9;
		// Interleaved, as a real one's.
		[0, 5, 1, 6, 2, 7, 3, 8, 4].forEach((n, s) => d.set([t, 0, first + n, 2], at + 0x18 + s * 8));
	}
	const at = 256 + (first === 0x41 ? 2 : 0) * track + 256;
	files.forEach((file, i) => {
		const [, user, name, ext, hidden] = /^(?:(\d+):)?(\w+)\.(\w*)(\*?)$/.exec(file)!;
		// Sixteen in each sector: the first two are the first and third written.
		const entry = at + (i >> 4) * 2 * 512 + (i & 15) * 32;
		d.fill(0, entry, entry + 32);
		d[entry] = Number(user ?? 0);
		d.set(new TextEncoder().encode(name!.padEnd(8) + ext!.padEnd(3)), entry + 1);
		if (hidden) d[entry + 10]! |= 0x80;
	});
	return d;
}
const names = (d: Uint8Array) => diskFiles(d)?.map((f) => `${f.name}.${f.ext}`);
const chosen = (...files: string[]) => {
	const d = disk(files);
	const at = fileToRun(d);
	return at === null ? null : names(d)![at];
};

describe('diskFiles', () => {
	test('in the order of the list: without extension, BAS, BIN and the rest', () => {
		expect(names(disk(['A.SCR', 'B.BIN', 'C.BAS', 'D.']))).toEqual([
			'D.',
			'C.BAS',
			'B.BIN',
			'A.SCR'
		]);
	});
	test('a long file once, in several sectors, and on a system disk', () => {
		const many = Array.from({ length: 20 }, (_, i) => `F${i}.SCR`);
		expect(names(disk(['A.BIN', 'A.BIN', ...many]))).toHaveLength(21);
		expect(names(disk(['A.BIN', 'B.BAS'], 0x41))).toEqual(['B.BAS', 'A.BIN']);
	});
	test('nothing of what is not a disk, or is cut or odd', () => {
		expect(diskFiles(new Uint8Array(4000))).toBeNull();
		expect(diskFiles(disk(['A.BAS']).subarray(0, 300))).toBeNull();
		const odd = disk(['A.BAS']);
		odd[256 + 256 + 1] = 7;
		expect(diskFiles(odd)).toBeNull();
	});
});

describe('fileToRun', () => {
	test('the only one, the only BAS, or the only one that can be run', () => {
		expect(chosen('DATA.SCR')).toBe('DATA.SCR');
		expect(chosen('GAME1.BIN', 'GAME.BAS', 'GAME2.BIN')).toBe('GAME.BAS');
		expect(chosen('COBRA.BI1', 'COBRA.BI2', 'COBRA.BIN')).toBe('COBRA.BIN');
		expect(chosen('POPEYE.CHA', 'POPEYE.')).toBe('POPEYE.');
	});
	test('none with several to choose from, or with none', () => {
		expect(chosen('ANNAE.BAS', 'ANNAG.BAS')).toBeNull();
		expect(chosen('PAPERB2.', 'PAPERB2.BIN')).toBeNull();
		expect(chosen('ROBOCOP.', 'VIE.BAS')).toBeNull();
		expect(chosen('A.SCR', 'B.SCR')).toBeNull();
		expect(chosen()).toBeNull();
	});
	test('hidden ones and other users’ do not count, but keep their place', () => {
		expect(chosen('SECRET.BAS*', '3:OTHER.BAS', 'GAME.BAS')).toBe('GAME.BAS');
		expect(fileToRun(disk(['SECRET.BAS*', '3:OTHER.BAS', 'GAME.BAS']))).toBe(2);
	});
});
