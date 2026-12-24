import { expect, test } from 'bun:test';
import { clientIp } from './client-ip.ts';

const from = (forwarded?: string) =>
	clientIp({
		request: new Request('https://x.test', {
			headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded }
		}),
		getClientAddress: () => '10.0.0.1'
	});

test("the proxy's word, not the visitor's; without it, the connection's", () => {
	expect(from('1.1.1.1, 83.1.2.3')).toBe('83.1.2.3');
	expect(from('83.1.2.3')).toBe('83.1.2.3');
	expect(from('')).toBe('10.0.0.1');
	expect(from()).toBe('10.0.0.1');
});
