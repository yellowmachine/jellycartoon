import { expect, test } from 'bun:test';
import { parseProtonSummary, protonSummary } from './protondb.ts';
import { steamApp } from '#lib/wishes.ts';

const answer = (status: number, body: unknown) => {
	const asked: string[] = [];
	const get = (async (url: string) => {
		asked.push(url);
		return new Response(JSON.stringify(body), { status });
	}) as unknown as typeof fetch;
	return { get, asked };
};

test('ProtonDB’s summary (#711): its tier and how many reported, checked', () => {
	expect(parseProtonSummary({ tier: 'gold', total: 120, score: 0.7 })).toEqual({
		tier: 'gold',
		reports: 120
	});
	// «pending» and the like: not rated yet.
	expect(parseProtonSummary({ tier: 'pending', total: 2 })).toEqual({ tier: null, reports: 2 });
	expect(parseProtonSummary('<html>')).toBeNull();
	expect(parseProtonSummary({})).toBeNull();
});

test('ProtonDB asked by app id only, digits; kept a day; not there or failing, none', async () => {
	const ok = answer(200, { tier: 'platinum', total: 900 });
	expect(await protonSummary('1145360', ok.get)).toEqual({ tier: 'platinum', reports: 900 });
	expect(await protonSummary('1145360', ok.get)).toEqual({ tier: 'platinum', reports: 900 });
	expect(ok.asked).toEqual(['https://www.protondb.com/api/v1/reports/summaries/1145360.json']);
	const never = answer(200, {});
	expect(await protonSummary('../etc', never.get)).toBeNull();
	expect(await protonSummary('12 34', never.get)).toBeNull();
	expect(never.asked).toEqual([]);
	const missing = answer(404, {});
	expect(await protonSummary('42', missing.get)).toBeNull();
	const down = answer(503, {});
	expect(await protonSummary('43', down.get)).toBeNull();
	// A failure is not kept: asked again next time.
	expect(await protonSummary('43', ok.get)).toEqual({ tier: 'platinum', reports: 900 });
});

test('a Steam page’s app id, only from Steam’s store', () => {
	expect(steamApp('https://store.steampowered.com/app/1145360/Hades/')).toBe('1145360');
	expect(steamApp('https://store.steampowered.com/app/620')).toBe('620');
	expect(steamApp('https://store.steampowered.com.evil.es/app/620/')).toBeNull();
	expect(steamApp('https://www.amazon.es/dp/B0')).toBeNull();
});
