import { expect, test } from 'bun:test';
import { PROTONDB } from '#lib/pizca-sources.ts';
import { FetchError } from '#lib/server/public-fetch.ts';
import { readSource, SourceError } from './read.ts';

const getter = (answer: () => string) => {
	const asked: string[] = [];
	return {
		asked,
		get: async (url: string) => {
			asked.push(url);
			return answer();
		}
	};
};

test('a source read (#711): kept an hour; not there, none; not JSON or a bad value, why', async () => {
	const ok = getter(() => JSON.stringify({ tier: 'platinum', total: 900 }));
	expect(await readSource(PROTONDB, { app: '1145360' }, ok.get)).toEqual([
		{ tier: 'platinum', reports: 900 }
	]);
	await readSource(PROTONDB, { app: '1145360' }, ok.get);
	expect(ok.asked).toEqual(['https://www.protondb.com/api/v1/reports/summaries/1145360.json']);
	const missing = getter(() => {
		throw new FetchError(404);
	});
	expect(await readSource(PROTONDB, { app: '42' }, missing.get)).toEqual([]);
	const html = getter(() => '<html>');
	await expect(readSource(PROTONDB, { app: '43' }, html.get)).rejects.toThrow(SourceError);
	const big = getter(() => {
		throw new Error('La página es demasiado grande');
	});
	await expect(readSource(PROTONDB, { app: '44' }, big.get)).rejects.toThrow('pasa de 256 KB');
	const never = getter(() => '{}');
	await expect(readSource(PROTONDB, { app: '1 OR 1' }, never.get)).rejects.toThrow('no vale');
	expect(never.asked).toEqual([]);
});
