import { describe, expect, test } from 'bun:test';
import { OWN_WORDS, ownWords, VOICE_LANGUAGES } from './own-words.ts';
import { SAID_KEY_EXPIRED, SAID_NO_CREDIT } from './voice.ts';

describe('lo que el satélite dice por su cuenta (#647)', () => {
	test('en español, como antes', () => {
		expect(OWN_WORDS.es.ringing(['la pasta', 'el pan'])).toBe('Aviso: la pasta y el pan.');
		expect(OWN_WORDS.es.noticeFor(['Ana', 'Luis'])).toBe('Aviso para Ana y Luis: ');
		expect(OWN_WORDS.es.noticeFor([])).toBe('Aviso: ');
		expect(OWN_WORDS.es.noCredit).toBe(SAID_NO_CREDIT);
		expect(OWN_WORDS.es.keyExpired).toBe(SAID_KEY_EXPIRED);
	});

	test('en cada idioma, su «y»', () => {
		expect(OWN_WORDS.en.ringing(['pasta'])).toBe('Reminder: pasta.');
		expect(OWN_WORDS.en.ringing(['a', 'b', 'c'])).toBe('Reminder: a, b and c.');
		expect(OWN_WORDS.fr.noticeFor(['Ana', 'Luis'])).toBe('Rappel pour Ana et Luis : ');
		expect(OWN_WORDS.it.ringing(['la pasta', 'il pane'])).toBe('Promemoria: la pasta e il pane.');
	});

	test('todas las frases, en todos, y distintas', () => {
		for (const l of VOICE_LANGUAGES) {
			const w = OWN_WORDS[l];
			const texts = [w.offline, w.noCredit, w.keyExpired, w.noVoice, w.noVoiceNothingDone];
			expect(new Set(texts).size).toBe(texts.length);
			if (l !== 'es') expect(w.offline).not.toBe(OWN_WORDS.es.offline);
		}
	});

	test('un idioma que no conoce (o ninguno), español', () => {
		expect(ownWords(undefined)).toBe(OWN_WORDS.es);
		expect(ownWords('de')).toBe(OWN_WORDS.es);
		expect(ownWords('fr')).toBe(OWN_WORDS.fr);
	});
});
