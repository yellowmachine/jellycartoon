import { expect, test } from 'bun:test';
import { createPlugin } from '../../../../deploy/snapserver-plugin.ts';

/** The control script on the house's source (#751, phase 2), with a house faked. */
function setUp(house: (url: string, init?: RequestInit) => Response | Promise<Response>) {
	const lines: {
		id?: number;
		method?: string;
		params?: Record<string, unknown>;
		result?: unknown;
		error?: { message: string };
	}[] = [];
	const asked: { url: string; key: string | null; body?: unknown }[] = [];
	const plugin = createPlugin({
		write: (line) => lines.push(JSON.parse(line)),
		readKey: async () => 'clave',
		casa: 'http://127.0.0.1:3000',
		fetch: (async (url: string, init?: RequestInit) => {
			const headers = new Headers(init?.headers);
			asked.push({
				url,
				key: headers.get('x-snapserver-clave'),
				body: init?.body ? JSON.parse(String(init.body)) : undefined
			});
			return house(url, init);
		}) as typeof fetch
	});
	return { plugin, lines, asked };
}

const sse = (...events: object[]) =>
	new Response(
		new ReadableStream({
			start(c) {
				for (const e of events)
					c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`));
				// Kept open, as the house's.
			}
		})
	);

test('se presenta, sigue a la casa y le cuenta a snapserver lo que suena', async () => {
	const playing = {
		properties: { playbackStatus: 'playing', canControl: true, canPause: true },
		metadata: { title: 'Soul Town' }
	};
	const { plugin, lines, asked } = setUp(() =>
		sse(playing, { properties: { playbackStatus: 'paused', canControl: true } })
	);
	plugin.start();
	await new Promise((r) => setTimeout(r, 20));
	expect(lines[0]).toEqual({ jsonrpc: '2.0', method: 'Plugin.Stream.Ready' } as never);
	expect(asked[0]).toMatchObject({
		url: 'http://127.0.0.1:3000/api/v1/snapserver/eventos',
		key: 'clave'
	});
	const told = lines.filter((l) => l.method === 'Plugin.Stream.Player.Properties');
	expect(told[0]!.params).toEqual({ ...playing.properties, metadata: { title: 'Soul Town' } });
	expect(told[1]!.params).toEqual({ playbackStatus: 'paused', canControl: true });
	// Asked: the last, with the last metadata.
	await plugin.received(
		JSON.stringify({ id: 4, jsonrpc: '2.0', method: 'Plugin.Stream.Player.GetProperties' })
	);
	expect(lines.at(-1)).toMatchObject({
		id: 4,
		result: { playbackStatus: 'paused', metadata: { title: 'Soul Town' } }
	});
	plugin.stop();
});

test('pasa las órdenes a la casa y contesta con lo que dice', async () => {
	const { plugin, lines, asked } = setUp((url, init) => {
		if (url.endsWith('/eventos')) return sse();
		const body = JSON.parse(String(init!.body));
		return Response.json(
			body.params.command === 'next' ? { problem: 'Es la última' } : { ok: true }
		);
	});
	await plugin.received(
		JSON.stringify({
			id: 1,
			jsonrpc: '2.0',
			method: 'Plugin.Stream.Player.Control',
			params: { command: 'pause', params: {} }
		})
	);
	await plugin.received(
		JSON.stringify({
			id: 2,
			jsonrpc: '2.0',
			method: 'Plugin.Stream.Player.Control',
			params: { command: 'next', params: {} }
		})
	);
	await plugin.received(JSON.stringify({ id: 3, jsonrpc: '2.0', method: 'Otra.Cosa' }));
	expect(asked.map((a) => a.url)).toEqual([
		'http://127.0.0.1:3000/api/v1/snapserver/orden',
		'http://127.0.0.1:3000/api/v1/snapserver/orden'
	]);
	expect(asked[0]!.body).toEqual({
		method: 'Plugin.Stream.Player.Control',
		params: { command: 'pause', params: {} }
	});
	expect(lines).toEqual([
		{ jsonrpc: '2.0', id: 1, result: 'ok' },
		{
			jsonrpc: '2.0',
			id: 2,
			error: { code: -32000, message: 'Es la última', data: 'Es la última' }
		},
		{
			jsonrpc: '2.0',
			id: 3,
			error: { code: -32601, message: 'Method not found', data: 'Method not found' }
		}
	] as never);
});
