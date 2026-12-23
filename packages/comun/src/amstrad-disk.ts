/**
 * Which file of an Amstrad disk (`.dsk`) starts the game, when it is clear, so that CrocoDS' list
 * («Select file to run») does not have to be answered: the only one there is, the only `.BAS`, or
 * the only one that can be run. With several, null: they may be a game's parts or its languages.
 *
 * The list cannot be asked for, only moved along with the gamepad, so what counts is the place the
 * file has in it. The disk is read here the way CrocoDS does (its LireDiskMem, in
 * apps_autorun.c), its shortcuts included, and nothing is chosen if anything looks odd.
 */

type Entry = { name: string; ext: string; user: number; hidden: boolean };

const HEADER = 256;
const TRACK = 256;
/** What a track's header has room for. */
const MAX_SECTORS = 29;

/** Where a sector starts, counting the tracks before it; null if it is not there. */
function sectorAt(disk: Uint8Array, track: number, sector: number) {
	let at = HEADER;
	for (let t = 0; t <= track; t++) {
		const head = at;
		const sectors = disk[head + 0x15] ?? 0;
		if (!sectors || sectors > MAX_SECTORS) return null;
		at += TRACK;
		for (let s = 0; s < sectors; s++) {
			const info = head + 0x18 + s * 8;
			if (t === track && disk[info + 2] === sector) return at;
			const size = disk[info + 6]! | (disk[info + 7]! << 8);
			at += size || 128 << disk[info + 3]!;
		}
	}
	return null;
}

const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes.map((b) => b & 0x7f));
/** A name ends at its first space. */
const word = (bytes: Uint8Array) => ascii(bytes).split(/[ \0]/)[0]!;

/** CrocoDS' list, in its order; null if the disk is not one it is sure to read this way. */
export function diskFiles(disk: Uint8Array): Entry[] | null {
	const kind = ascii(disk.subarray(0, 8));
	if (kind !== 'MV - CPC' && kind !== 'EXTENDED') return null;
	const sectors = disk[HEADER + 0x15] ?? 0;
	if (!sectors || sectors > MAX_SECTORS) return null;
	const first = Math.min(
		...Array.from({ length: sectors }, (_, s) => disk[HEADER + 0x18 + s * 8 + 2]!)
	);
	// A system disk's directory is after its two tracks, an IBM one's after one.
	const track = first === 0x41 ? 2 : first === 1 ? 1 : 0;

	const files: Entry[] = [];
	for (let i = 0; i < 64; i++) {
		const at = sectorAt(disk, track, (i >> 4) + first);
		if (at === null) return null;
		const entry = disk.subarray(at + (i & 15) * 32, at + (i & 15) * 32 + 32);
		if (entry.length < 32) return null;
		const user = entry[0]!;
		const name = word(entry.subarray(1, 9));
		const ext = word(entry.subarray(9, 12));
		if (user === 0xe5 || !name) continue;
		if (/[^\x21-\x7e]/.test(name + ext)) return null;
		const hidden = entry[10]! > 0x7f;
		// A long file has several entries.
		const same = files.find(
			(f) =>
				f.name.toLowerCase() === name.toLowerCase() && f.ext.toLowerCase() === ext.toLowerCase()
		);
		if (same) Object.assign(same, { name, ext, user, hidden: same.hidden || hidden });
		else files.push({ name, ext, user, hidden });
	}
	// First those without an extension, then `.BAS` and `.BIN`: swapped, not sorted.
	let place = 0;
	for (const ext of ['', 'bas', 'bin'])
		for (let n = 0; n < files.length; n++)
			if (files[n]!.ext.toLowerCase() === ext) {
				[files[n], files[place]] = [files[place]!, files[n]!];
				place++;
			}
	return files;
}

/** The place in the list of the file that starts the game; null if the person has to choose. */
export function fileToRun(disk: Uint8Array): number | null {
	const files = diskFiles(disk);
	if (!files) return null;
	// `RUN` finds the others neither.
	const seen = files.filter((f) => f.user === 0 && !f.hidden);
	const having = (ext: string) => seen.filter((f) => f.ext.toLowerCase() === ext);
	// One without extension is as likely to be the game as a `.BAS`.
	const main = [...having(''), ...having('bas')];
	const only = seen.length === 1 ? seen : having('bas').length ? main : [...main, ...having('bin')];
	return only.length === 1 ? files.indexOf(only[0]!) : null;
}
