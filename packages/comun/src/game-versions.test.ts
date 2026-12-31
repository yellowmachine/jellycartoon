import { describe, expect, test } from 'bun:test';
import { nameOf, titleOf } from 'comun/game-systems.ts';
import { onceEach, versionsOf, versionsWith } from 'comun/game-versions.ts';

const games = (...files: string[]) => files.map((file) => ({ file, title: titleOf(nameOf(file)) }));
const chosen = (system: string, ...files: string[]) =>
	onceEach(system, games(...files)).map((g) => g.file);

describe('onceEach', () => {
	test('the one without marks, then without protection, then another copy', () => {
		const [plain, cracked, copy, cheats, bad] = [
			'Xenon (1988)(Melbourne House).zip',
			'Xenon (1988)(Melbourne House)[cr X].zip',
			'Xenon (1988)(Melbourne House)[a].zip',
			'Xenon (1988)(Melbourne House)[cr X][t +2 X].zip',
			'Xenon (1988)(Melbourne House)[b].zip'
		] as const;
		expect(chosen('amstrad', bad, cheats, copy, cracked, plain)).toEqual([plain]);
		expect(chosen('amstrad', bad, cheats, copy, cracked)).toEqual([cracked]);
		expect(chosen('amstrad', bad, cheats, copy)).toEqual([copy]);
	});
	test('in Spanish rather than in none, and in none rather than in French', () => {
		const files = ['A (1986)(X)(fr).zip', 'A (1986)(X).zip', 'A (1986)(X)(es).zip'];
		expect(chosen('amstrad', ...files)).toEqual([files[2]!]);
		expect(chosen('amstrad', files[0]!, files[1]!)).toEqual([files[1]!]);
	});
	test('whole rather than by disks, and of those the first', () => {
		const [one, two, whole] = [
			'B (1987)(X)(Disk 1 of 2).zip',
			'B (1987)(X)(Disk 2 of 2).zip',
			'B (1987)(X)[cr Y].zip'
		] as const;
		expect(chosen('amstrad', two, one)).toEqual([one]);
		expect(chosen('amstrad', two, one, whole)).toEqual([whole]);
	});
	test('a computer’s games of the same title and another publisher, apart and told', () => {
		expect(
			onceEach(
				'amstrad',
				games(
					'Barbarian (1987)(Palace Software).zip',
					'Barbarian (1988)(Melbourne House).zip',
					'Jammin (1985)(Taskset - Amsoft).zip',
					'Jammin (1984)(Taskset).zip'
				)
			).map((g) => [g.title, g.detail])
		).toEqual([
			['Barbarian', 'Palace Software'],
			['Barbarian', 'Melbourne House'],
			['Jammin', undefined]
		]);
	});
	test('a console’s, together; the original before one made from it', () => {
		const files = [
			'Pac-Man (Pac-Man Hack) (2006) (Rubixcube).bin',
			'Pac-Man (1983) (CCE).bin',
			'Pac-Man (1982) (Atari) (Prototype).bin'
		];
		expect(chosen('atari2600', ...files)).toEqual([files[1]!]);
		expect(chosen('megadrive', 'S (Japan).md', 'S (USA).md', 'S (Europe).md')).toEqual([
			'S (Europe).md'
		]);
	});
	test('keeps the order', () => {
		expect(chosen('snes', 'A.sfc', 'B.sfc', 'A (Japan).sfc', 'C.sfc')).toEqual([
			'A.sfc',
			'B.sfc',
			'C.sfc'
		]);
	});
});

describe('versionsOf', () => {
	const all = games(
		'A (1986)(X)(fr)(Disk 2 of 2)[cr Y][t +3].zip',
		'A (1986)(X).zip',
		'A (1986)(X)(es)[a2].zip',
		'A (1986)(Otra).zip'
	);
	test('the rest, in plain words, and which have saved games', () => {
		expect(versionsOf('amstrad', all, all[1]!.file, new Set([all[2]!.file]))).toEqual({
			version: 'Normal',
			versions: [
				{
					file: all[2]!.file,
					label: 'Español · Otra copia',
					name: 'A (1986)(X)(es)[a2]',
					saves: true
				},
				{
					file: all[0]!.file,
					label: 'Francés · Disco 2 de 2 · Sin protección · Con trucos',
					name: 'A (1986)(X)(fr)(Disk 2 of 2)[cr Y][t +3]',
					saves: false
				}
			]
		});
	});
	test('nothing for a game with only one', () => {
		expect(versionsOf('amstrad', all, all[3]!.file)).toEqual({ version: null, versions: [] });
		expect(versionsOf('amstrad', all, 'no.zip').versions).toEqual([]);
	});
});

describe('versionsWith', () => {
	const all = games(
		'Xenon (1988)(Melbourne House)[cr X].zip',
		'Xenon (1988)(Melbourne House).zip',
		'Barbarian (1987)(Palace Software).zip',
		'Barbarian (1988)(Melbourne House).zip'
	);
	const found = (...files: string[]) =>
		versionsWith('amstrad', all, new Set(files)).map((v) => v.map((g) => g.file));

	test('all the versions of a game by any of them, the one of the list first', () => {
		const xenon = [all[1]!.file, all[0]!.file];
		expect(found(all[0]!.file)).toEqual([xenon]);
		expect(found(all[0]!.file, all[1]!.file)).toEqual([xenon]);
	});
	test('not another game of the same title, nor a file that is gone', () => {
		expect(found(all[2]!.file)).toEqual([[all[2]!.file]]);
		expect(found('Gone (1988)(X).zip')).toEqual([]);
		expect(found()).toEqual([]);
	});
});
