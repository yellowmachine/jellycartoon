import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { turnstile } from './turnstile.ts';

const KEYS = { siteKey: 'sitio', secret: 'secreto' };

function form(token?: string) {
	const data = new FormData();
	if (token !== undefined) data.set('cf-turnstile-response', token);
	return data;
}

const answering = (body: unknown) =>
	mock(async (_url: string, _init: RequestInit) => Response.json(body));

const quiet: { mockRestore: () => void }[] = [];
beforeEach(() => {
	quiet.push(spyOn(console, 'warn').mockImplementation(() => {}));
	quiet.push(spyOn(console, 'error').mockImplementation(() => {}));
});
afterEach(() => {
	for (const q of quiet.splice(0)) q.mockRestore();
});

describe('turnstile', () => {
	test('a token Cloudflare takes', async () => {
		const ask = answering({ success: true });
		expect(await turnstile(KEYS, ask).passes(form('t'))).toBe(true);
		const [url, init] = ask.mock.calls[0]!;
		expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
		expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
			secret: 'secreto',
			response: 't'
		});
	});

	test('without a token, or one too long, Cloudflare is not even asked', async () => {
		const ask = answering({ success: true });
		const t = turnstile(KEYS, ask);
		expect(await t.passes(form())).toBe(false);
		expect(await t.passes(form(''))).toBe(false);
		expect(await t.passes(form('x'.repeat(2049)))).toBe(false);
		expect(ask).not.toHaveBeenCalled();
		expect(await t.passes(form('x'.repeat(2048)))).toBe(true);
	});

	test('one it refuses', async () => {
		const ask = answering({ success: false, 'error-codes': ['timeout-or-duplicate'] });
		expect(await turnstile(KEYS, ask).passes(form('t'))).toBe(false);
	});

	test('Cloudflare down, or answering something else', async () => {
		const down = mock(async () => {
			throw new Error('timeout');
		});
		const odd = mock(async () => new Response('<html>', { status: 502 }));
		expect(await turnstile(KEYS, down).passes(form('t'))).toBe(false);
		expect(await turnstile(KEYS, odd).passes(form('t'))).toBe(false);
	});

	test('with a key missing, nothing is asked for', async () => {
		const ask = answering({ success: false });
		for (const keys of [{ siteKey: 'sitio' }, { secret: 'secreto' }, {}]) {
			const t = turnstile(keys, ask);
			expect(t.on).toBe(false);
			expect(await t.passes(form())).toBe(true);
		}
		expect(ask).not.toHaveBeenCalled();
	});
});
