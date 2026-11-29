import { describe, expect, test } from 'bun:test';
import { deviceOf } from './session-device.ts';

describe('el aparato de una sesión (#657)', () => {
	test('navegador y sistema, en pocas palabras', () => {
		expect(
			deviceOf(
				'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
			)
		).toBe('Chrome en Android');
		expect(
			deviceOf(
				'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
			)
		).toBe('Safari en iPhone');
		expect(deviceOf('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe(
			'Firefox en Linux'
		);
		expect(
			deviceOf(
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
			)
		).toBe('Edge en Windows');
		expect(
			deviceOf(
				'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'
			)
		).toBe('Samsung Internet en Android');
	});

	test('sin saberlo, lo que se sepa', () => {
		expect(deviceOf(null)).toBe('Aparato desconocido');
		expect(deviceOf('curl/8.0')).toBe('Aparato desconocido');
		expect(deviceOf('algo (Android)')).toBe('Android');
	});
});
