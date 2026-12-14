import { expect, test } from 'bun:test';
import type { HouseCall, HouseCallResult } from '../../packages/comun/src/house-call.ts';
import { createHouseCalls } from './house-call.ts';

/** The music house through the satellite (#762): its fetch faked. */
function setup(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
	const asked: { url: string; init: RequestInit }[] = [];
	const answers: HouseCallResult[] = [];
	const calls = createHouseCalls({
		answer: async (r) => void answers.push(r),
		log: () => {},
		fetch: (async (url: string, init: RequestInit) => {
			asked.push({ url, init });
			return respond(url, init);
		}) as unknown as typeof fetch
	});
	return { calls, asked, answers };
}

const call = (over: Partial<HouseCall> = {}): HouseCall => ({
	id: 'c1',
	url: 'https://jelly.example.test',
	key: 'casita_abc',
	method: 'POST',
	path: '/api/v1/avisos',
	body: { id: 7 },
	headers: { 'x-persona': 'ana@example.test', cookie: 'no' } as Record<string, string>,
	timeoutMs: 5000,
	...over
});

test('calls the house with its key and the person, and gives back its answer', async () => {
	const { calls, asked, answers } = setup(() => Response.json({ where: 'Dormitorio' }));
	await calls.doCalls([call()]);
	expect(asked).toHaveLength(1);
	expect(asked[0]!.url).toBe('https://jelly.example.test/api/v1/avisos');
	const headers = asked[0]!.init.headers as Record<string, string>;
	expect(headers['x-api-key']).toBe('casita_abc');
	expect(headers['x-persona']).toBe('ana@example.test');
	// Only the person's headers pass.
	expect(headers.cookie).toBeUndefined();
	expect(asked[0]!.init.body).toBe('{"id":7}');
	expect(answers).toEqual([{ id: 'c1', status: 200, body: { where: 'Dormitorio' } }]);
});

test('each call once, though the notices bring it again', async () => {
	const { calls, asked } = setup(() => Response.json({}));
	await calls.doCalls([call()]);
	await calls.doCalls([call()]);
	expect(asked).toHaveLength(1);
});

test('its errors as they are: the status and its words', async () => {
	const { calls, answers } = setup(() =>
		Response.json({ message: 'No está en la música de casa' }, { status: 404 })
	);
	await calls.doCalls([call()]);
	expect(answers[0]).toEqual({
		id: 'c1',
		status: 404,
		body: { message: 'No está en la música de casa' }
	});
});

test('a house that does not answer: why, without a status', async () => {
	const { calls, answers } = setup(() => {
		throw new Error('ECONNREFUSED');
	});
	await calls.doCalls([call()]);
	expect(answers[0]!.status).toBeUndefined();
	expect(answers[0]!.problem).toContain('no contesta');
});

test('only the house API, at a plain address', async () => {
	const { calls, asked, answers } = setup(() => Response.json({}));
	await calls.doCalls([
		call({ id: 'a', path: '/admin' }),
		call({ id: 'b', path: '/api/v1/../admin' }),
		call({ id: 'c', url: 'https://jelly.example.test/otra' }),
		call({ id: 'd', url: 'file:///etc/passwd' }),
		call({ id: 'e', method: 'DELETE' as 'GET' })
	]);
	expect(asked).toHaveLength(0);
	expect(answers.map((a) => a.problem)).toEqual(Array(5).fill('Esa llamada no se hace'));
});
