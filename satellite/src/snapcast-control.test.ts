import { expect, test } from 'bun:test';
import type { SnapStatus } from '../../packages/comun/src/snap-control.ts';
import { createSnapControl } from './snapcast-control.ts';

/** Altavoces through the satellite (#751): its snapserver's WebSocket and POST, faked. */
class FakeSocket extends EventTarget {
	readyState = WebSocket.CONNECTING;
	sent: { id: number; method: string; params?: unknown }[] = [];
	/** What it answers to an order, by its method; none, nothing. */
	answers: Record<string, object> = {};
	constructor(readonly url: string) {
		super();
	}
	send(data: string) {
		const msg = JSON.parse(data);
		this.sent.push(msg);
		const answer = this.answers[msg.method];
		if (answer) queueMicrotask(() => this.says({ id: msg.id, jsonrpc: '2.0', ...answer }));
	}
	close() {
		this.readyState = WebSocket.CLOSED;
		this.dispatchEvent(new Event('close'));
	}
	opened() {
		this.readyState = WebSocket.OPEN;
		this.dispatchEvent(new Event('open'));
	}
	says(msg: object) {
		this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(msg) }));
	}
}

const server = (playing: boolean) => ({
	streams: [{ id: 'Casa', status: playing ? 'playing' : 'idle', properties: {} }],
	groups: [
		{
			id: 'g1',
			name: '',
			muted: false,
			stream_id: 'Casa',
			clients: [
				{
					id: 'salon',
					connected: true,
					config: { name: 'Salón', volume: { muted: false, percent: 70 } },
					host: { name: 'pc', ip: '192.168.68.56' }
				}
			]
		}
	]
});

function setUp() {
	const sockets: FakeSocket[] = [];
	const reports: { snapserver: string; status: SnapStatus }[] = [];
	const answers: unknown[] = [];
	const control = createSnapControl({
		report: async (snapserver, status) => void reports.push({ snapserver, status }),
		answer: async (r) => void answers.push(r),
		log: () => {},
		connect: (url) => {
			const s = new FakeSocket(url);
			sockets.push(s);
			return s as unknown as WebSocket;
		}
	});
	return { control, sockets, reports, answers };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('mira el snapserver que dice Seilide y le cuenta lo que suena, solo cuando cambia', async () => {
	const { control, sockets, reports } = setUp();
	control.follow('192.168.68.56:1704');
	const ws = sockets[0]!;
	expect(ws.url).toBe('ws://192.168.68.56:1780/jsonrpc');
	ws.opened();
	expect(ws.sent.at(-1)!.method).toBe('Server.GetStatus');
	ws.says({ id: ws.sent.at(-1)!.id, jsonrpc: '2.0', result: { server: server(true) } });
	expect(reports).toHaveLength(1);
	expect(reports[0]!.snapserver).toBe('192.168.68.56:1704');
	expect(reports[0]!.status.streams[0]!.playing).toBe(true);
	expect(JSON.stringify(reports)).not.toContain('192.168.68.56"');
	// A notice: asked again (once for several), and told only if something changed.
	ws.says({ jsonrpc: '2.0', method: 'Group.OnMute', params: { id: 'g1', mute: false } });
	ws.says({ jsonrpc: '2.0', method: 'Client.OnVolumeChanged', params: {} });
	await wait(500);
	expect(ws.sent.filter((m) => m.method === 'Server.GetStatus')).toHaveLength(2);
	ws.says({ id: ws.sent.at(-1)!.id, jsonrpc: '2.0', result: { server: server(true) } });
	expect(reports).toHaveLength(1);
	ws.says({ jsonrpc: '2.0', method: 'Stream.OnUpdate', params: {} });
	await wait(500);
	ws.says({ id: ws.sent.at(-1)!.id, jsonrpc: '2.0', result: { server: server(false) } });
	expect(reports).toHaveLength(2);
	expect(reports[1]!.status.streams[0]!.playing).toBe(false);
	control.stop();
});

test('las órdenes: por su WebSocket, solo las de la lista, una vez cada una, con lo que diga el snapserver', async () => {
	const { control, sockets, answers } = setUp();
	control.follow('salon.local');
	const ws = sockets[0]!;
	ws.answers = {
		'Group.SetMute': { result: { mute: true } },
		'Stream.Control': { error: { code: 7, message: 'Stream property canControl is false' } }
	};
	// Not connected yet: said so.
	await control.doOrders([{ id: 'z', kind: 'silencio', groupId: 'g1', muted: true }]);
	ws.opened();
	await control.doOrders([
		{ id: 'a', kind: 'silencio', groupId: 'g1', muted: true },
		{ id: 'b', kind: 'control', streamId: 'Casa', command: 'stop' },
		{ id: 'c', kind: 'añadir', streamUri: 'process:///bin/sh' } as never
	]);
	// The same again: not done twice.
	await control.doOrders([{ id: 'a', kind: 'silencio', groupId: 'g1', muted: true }]);
	expect(ws.sent.filter((m) => m.method !== 'Server.GetStatus').map((m) => m.method)).toEqual([
		'Group.SetMute',
		'Stream.Control'
	]);
	expect(answers).toEqual([
		{ id: 'z', problem: 'El snapserver no contesta' },
		{ id: 'a' },
		{ id: 'b', problem: 'El snapserver dice: Stream property canControl is false' },
		{ id: 'c', problem: 'Esa orden no se hace' }
	]);
	control.stop();
});
