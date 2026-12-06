import { expect, test } from 'bun:test';
import { SAID_KEY_EXPIRED, SAID_NO_CREDIT } from '../../packages/comun/src/voice.ts';
import { fallbackFor, refusedFallback } from './fallback.ts';
import { ServerError } from './server.ts';

test('a no for the AI account says its phrase, in any request: hearing too (a 503 with our words)', () => {
	const transcribe = new ServerError(
		'/api/voice/transcribe: 503 {"status":503,"message":"El saldo de OpenRouter no llega para esto"}',
		503
	);
	expect(refusedFallback(transcribe)).toBe('noCredit');
	expect(refusedFallback(new ServerError('/api/voice/command: 402 x', 402))).toBe('noCredit');
	expect(refusedFallback(new ServerError(`/api/voice/command: 401 ${SAID_KEY_EXPIRED}`, 401))).toBe(
		'keyExpired'
	);
	expect(refusedFallback(new ServerError('/api/voice/transcribe: 500 boom', 500))).toBeNull();
	expect(refusedFallback(new Error('fetch failed'))).toBeNull();
	// The answer's own words, and what was done when it could not be said.
	expect(fallbackFor(SAID_NO_CREDIT, 0, null)).toBe('noCredit');
	expect(fallbackFor('Hecho', 1, new Error('x'))).toBe('noVoice');
	expect(fallbackFor('Hecho', 0, transcribe)).toBe('noCredit');
});
