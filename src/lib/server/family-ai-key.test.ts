import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { familyWithoutAiKey, forgetFamilyAiKey, hasAiKeyAt } from './family-ai-key.ts';

/** Seilide connected, or not: as kitchen.ts' `cloudLink`, without mocking it for every test. */
let link: { url: string; key: string } | null = { url: 'https://seilide.test', key: 'casa' };
const familyHasAiKey = () => hasAiKeyAt(link);

const realFetch = globalThis.fetch;
/** Each question to Seilide, and what it answers. */
let asked: { url: string; key: string | null }[] = [];
let answer: () => Response = () => new Response('{}');
beforeEach(() => {
	link = { url: 'https://seilide.test', key: 'casa' };
	asked = [];
	forgetFamilyAiKey();
	globalThis.fetch = (async (url: string, init: RequestInit) => {
		asked.push({ url, key: new Headers(init.headers).get('x-api-key') });
		return answer();
	}) as typeof fetch;
});
afterEach(() => (globalThis.fetch = realFetch));

const noKey = () =>
	Response.json(
		{ error: { message: 'Tu familia no tiene clave de OpenRouter: ponla en Ajustes de Seilide' } },
		{ status: 403 }
	);

describe('familyHasAiKey', () => {
	test('asks Seilide’s gateway with the house’s key, and keeps the answer', async () => {
		answer = () => new Response('{}');
		expect(await familyHasAiKey()).toBe(true);
		expect(await familyHasAiKey()).toBe(true);
		expect(asked).toEqual([{ url: 'https://seilide.test/api/casa/ia/v1/key', key: 'casa' }]);
	});

	test('a 403 is no key', async () => {
		answer = noKey;
		expect(await familyHasAiKey()).toBe(false);
	});

	test('Seilide not answering: it has one, nothing hidden', async () => {
		globalThis.fetch = (async () => {
			throw new Error('ECONNREFUSED');
		}) as unknown as typeof fetch;
		expect(await familyHasAiKey()).toBe(true);
	});

	test('without Seilide connected, none, and nothing asked', async () => {
		link = null;
		expect(await familyHasAiKey()).toBe(false);
		expect(asked).toEqual([]);
	});

	test('told by a request that there is none: none from then on', async () => {
		answer = () => new Response('{}');
		expect(await familyHasAiKey()).toBe(true);
		familyWithoutAiKey();
		expect(await familyHasAiKey()).toBe(false);
		expect(asked.length).toBe(1);
	});

	test('another Seilide: asked again', async () => {
		answer = () => new Response('{}');
		await familyHasAiKey();
		link = { url: 'https://otra.test', key: 'casa' };
		answer = noKey;
		expect(await familyHasAiKey()).toBe(false);
		expect(asked.length).toBe(2);
	});
});
