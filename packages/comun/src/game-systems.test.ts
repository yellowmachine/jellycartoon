import { expect, test } from 'bun:test';
import { mayBeGame } from './game-systems.ts';

test('a console’s folder: any file but pictures, lists and hidden ones', () => {
	expect(mayBeGame('Super Mario World (Europe).sfc', 'snes')).toBe(true);
	expect(mayBeGame('Super Mario World (Europe).zip')).toBe(true);
	expect(mayBeGame('cover.png', 'snes')).toBe(false);
	expect(mayBeGame('.hidden.sfc', 'snes')).toBe(false);
});

test('a computer’s folder: only what its emulator opens', () => {
	const spectrum = [
		'Manic Miner (1983)(Bug-Byte).tap',
		'Manic Miner (1983)(Bug-Byte).TZX',
		'Manic Miner (1983)(Bug-Byte).z80',
		'Manic Miner.zip'
	];
	for (const file of spectrum) expect(mayBeGame(file, 'spectrum')).toBe(true);
	// Cheats, a +3's disk, a snapshot Fuse does not open, TR-DOS's disks.
	for (const ext of ['pok', 'dsk', 'sna', 'scl', 'trd', 'sp', 'mgt'])
		expect(mayBeGame(`Manic Miner (1983)(Bug-Byte).${ext}`, 'spectrum')).toBe(false);
	expect(mayBeGame('Mutant Monty (1984)(Artic Computing - Amsoft).dsk', 'amstrad')).toBe(true);
	expect(mayBeGame('Mutant Monty (1984)(Artic Computing - Amsoft).zip', 'amstrad')).toBe(true);
	expect(mayBeGame('Mutant Monty.cdt', 'amstrad')).toBe(false);
	expect(mayBeGame('Mutant Monty', 'amstrad')).toBe(false);
});
