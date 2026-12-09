import { expect, test } from 'bun:test';
import status from './fixtures/snapserver-status.json';
import { rpcOf, statusOf, summarize } from './snap-control.ts';

/** A real snapserver 0.31's answer (Debian 13's, as the satellites'): two speakers, two pipes playing. */
test('lo que dice un snapserver de verdad, resumido: fuentes, grupos y altavoces, sin sus IP ni MAC', () => {
	const s = summarize(status.result.server)!;
	expect(s.streams.map((x) => [x.id, x.playing])).toEqual([
		['default', true],
		['Casa', true],
		['Otra', false]
	]);
	// A pipe, as the house's: nothing can be asked of its player.
	expect(s.streams[1]).toEqual({
		id: 'Casa',
		playing: true,
		playback: null,
		can: { play: false, pause: false, next: false, previous: false, stop: false },
		meta: null
	});
	expect(s.groups).toHaveLength(2);
	expect(s.groups[0]!.clients[0]).toEqual({
		id: 'salon',
		name: expect.any(String),
		connected: true,
		volume: 100,
		muted: false
	});
	expect(JSON.stringify(s)).not.toContain('"ip"');
	// Checked again by Seilide, it is the same.
	expect(statusOf(JSON.parse(JSON.stringify(s)))).toEqual(s);
});

test('una fuente con su script: lo que suena y lo que deja hacer', () => {
	const s = summarize({
		groups: [],
		streams: [
			{
				id: 'Spotify',
				status: 'playing',
				properties: {
					canControl: true,
					canPause: true,
					canPlay: true,
					canGoNext: true,
					playbackStatus: 'playing',
					metadata: {
						title: 'Soul Town',
						artist: ['Klaus Doldinger', 'Nils Landgren'],
						album: 'Doldinger',
						artUrl: 'javascript:alert(1)'
					}
				}
			}
		]
	})!;
	expect(s.streams[0]).toMatchObject({
		playback: 'playing',
		can: { play: true, pause: true, next: true, previous: false, stop: true },
		meta: { title: 'Soul Town', artist: 'Klaus Doldinger, Nils Landgren', album: 'Doldinger' }
	});
	// Only a web address is an image.
	expect(s.streams[0]!.meta!.artUrl).toBeUndefined();
});

test('solo las órdenes de la lista, bien hechas, cada una su llamada', () => {
	expect(rpcOf({ kind: 'silencio', groupId: 'g1', muted: true })).toEqual({
		method: 'Group.SetMute',
		params: { id: 'g1', mute: true }
	});
	expect(rpcOf({ kind: 'volumen', clientId: 'salon', percent: 40 })).toEqual({
		method: 'Client.SetVolume',
		params: { id: 'salon', volume: { percent: 40 } }
	});
	expect(rpcOf({ kind: 'control', streamId: 'Spotify', command: 'next' })).toEqual({
		method: 'Stream.Control',
		params: { id: 'Spotify', command: 'next', params: {} }
	});
	for (const bad of [
		{ kind: 'control', streamId: 'x', command: 'seek' },
		{ kind: 'volumen', clientId: 'x', percent: 101 },
		{ kind: 'volumen', clientId: 'x', percent: 4.5 },
		{ kind: 'silencio', groupId: '', muted: true },
		{ kind: 'silencio', groupId: 'g', muted: 'sí' },
		{ kind: 'añadir', streamUri: 'process:///bin/sh' },
		{ method: 'Stream.AddStream' },
		null
	])
		expect(rpcOf(bad)).toBeNull();
});
