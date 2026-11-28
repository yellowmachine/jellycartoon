import { describe, expect, test } from 'bun:test';
import {
	DEFAULT_FILLERS_IN,
	DEFAULT_VOICES,
	SATELLITE_VOICES,
	speaks,
	VOICE_LANGUAGES,
	voicesFor
} from './ai-voice.ts';

describe('the satellites voices by language (#647)', () => {
	test('each language offers those that speak it, Microsoft only its own', () => {
		const fr = voicesFor('fr').map((v) => v.id);
		expect(fr).toContain('mai:fr-soleil');
		expect(fr).toContain('eleven:jessica');
		expect(fr).toContain('Kore');
		expect(fr).not.toContain('mai:valeria');
		expect(voicesFor('es').map((v) => v.id)).not.toContain('mai:en-olivia');
		// The fast ones first, as in the list.
		expect(voicesFor('it').findIndex((v) => !v.fast)).toBeGreaterThan(
			voicesFor('it').findLastIndex((v) => v.fast)
		);
	});

	test('every language has fast ones, its default speaks it, and its own phrases', () => {
		for (const l of VOICE_LANGUAGES) {
			expect(voicesFor(l).some((v) => v.fast)).toBe(true);
			expect(speaks(DEFAULT_VOICES[l], l)).toBe(true);
			expect(DEFAULT_FILLERS_IN[l].length).toBeGreaterThan(0);
		}
	});

	test('ids are unique', () => {
		const ids = SATELLITE_VOICES.map((v) => v.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
