import { expect, test } from 'bun:test';
import type { MusicTrack, SnapcastState } from 'comun/music.ts';
import { pluginChanges, pluginCommand, pluginView } from './snapserver-props.ts';

/** The house's music as its snapserver is told it (#751, phase 2). */
const track = (over: Partial<MusicTrack> = {}): MusicTrack => ({
	id: 7,
	title: 'Soul Town',
	artist: 'Passport',
	number: 6,
	durationSec: 305,
	albumId: 3,
	album: 'Doldinger',
	hasCover: true,
	...over
});

const state = (over: Partial<SnapcastState> = {}): SnapcastState => ({
	available: true,
	active: true,
	track: track(),
	radio: null,
	episode: null,
	nowPlaying: null,
	paused: false,
	positionSec: 72.5,
	durationSec: 305,
	playlistPos: 2,
	playlistCount: 5,
	shuffle: false,
	repeat: false,
	single: false,
	speakers: null,
	dj: false,
	stopAfterTrack: false,
	stopAt: null,
	...over
});

test('una canción de la biblioteca: lo que suena, su carátula y lo que se puede pedir', () => {
	expect(pluginView(state())).toEqual({
		properties: {
			playbackStatus: 'playing',
			loopStatus: 'none',
			shuffle: false,
			position: 72.5,
			canControl: true,
			canPlay: true,
			canPause: true,
			canGoNext: true,
			canGoPrevious: true,
			canSeek: true
		},
		metadata: { title: 'Soul Town', artist: ['Passport'], album: 'Doldinger', duration: 305 },
		coverAlbumId: 3
	});
	// The last of the list: no next (in Modo DJ, always one more).
	expect(pluginView(state({ playlistPos: 5 })).properties.canGoNext).toBe(false);
	expect(pluginView(state({ playlistPos: 5, dj: true })).properties.canGoNext).toBe(true);
	expect(pluginView(state({ repeat: true, single: true })).properties.loopStatus).toBe('track');
});

test('la radio, un episodio y nada', () => {
	const radio = pluginView(
		state({
			track: null,
			radio: { uuid: 'u', name: 'Radio 3', url: 'x', favicon: 'https://r3.es/logo.png' } as never,
			nowPlaying: 'Siniestro Total - Bailaré sobre tu tumba'
		})
	);
	expect(radio.metadata).toEqual({
		title: 'Siniestro Total - Bailaré sobre tu tumba',
		artist: ['Radio 3'],
		artUrl: 'https://r3.es/logo.png'
	});
	expect(radio.properties).toMatchObject({
		canGoNext: false,
		canGoPrevious: false,
		canSeek: false,
		canPause: true
	});
	const episode = pluginView(
		state({
			track: null,
			episode: {
				id: 1,
				title: 'El de la boda',
				subtitle: 'Friends · T1 E2',
				seriesId: 1,
				durationSec: 1300
			},
			durationSec: 1300
		})
	);
	expect(episode.metadata).toEqual({
		title: 'El de la boda',
		album: 'Friends · T1 E2',
		duration: 1300
	});
	const nothing = pluginView(state({ active: false, track: null }));
	expect(nothing.properties).toMatchObject({
		playbackStatus: 'stopped',
		canPlay: false,
		canControl: true
	});
	expect(nothing.metadata).toEqual({});
	// Its mpv not there: nothing can be asked.
	expect(pluginView(state({ available: false })).properties.canControl).toBe(false);
});

test('solo cuando cambia algo más que la posición; los datos de la canción, solo si cambian', () => {
	const changes = pluginChanges();
	expect(changes(pluginView(state()))).toHaveProperty('metadata');
	expect(changes(pluginView(state({ positionSec: 80 })))).toBeNull();
	const paused = changes(pluginView(state({ paused: true, positionSec: 81 })))!;
	expect(paused.properties).toMatchObject({ playbackStatus: 'paused', position: 81 });
	expect(paused).not.toHaveProperty('metadata');
	expect(
		changes(pluginView(state({ paused: true, track: track({ id: 8, title: 'Otra' }) })))!.metadata
	).toMatchObject({
		title: 'Otra'
	});
});

test('lo que pide snapserver, como órdenes de la casa; lo demás, no', () => {
	const now = state({ positionSec: 50, paused: true });
	const control = (command: string, params = {}) =>
		pluginCommand('Plugin.Stream.Player.Control', { command, params }, now);
	expect(control('play')).toEqual({ action: 'pause', value: false });
	expect(control('pause')).toEqual({ action: 'pause', value: true });
	expect(control('playPause')).toEqual({ action: 'pause', value: false });
	expect(control('next')).toEqual({ action: 'next' });
	expect(control('stop')).toEqual({ action: 'stop' });
	expect(control('seek', { offset: -60 })).toEqual({ action: 'seekTo', value: 0 });
	expect(control('setPosition', { position: 12.5 })).toEqual({ action: 'seekTo', value: 12.5 });
	expect(control('setPosition', { position: 'x' })).toBeNull();
	expect(control('borrar')).toBeNull();
	expect(
		pluginCommand('Plugin.Stream.Player.SetProperty', { loopStatus: 'playlist' }, now)
	).toEqual({
		action: 'loop',
		repeat: true,
		single: false
	});
	expect(pluginCommand('Plugin.Stream.Player.SetProperty', { volume: 30 }, now)).toBeNull();
	expect(pluginCommand('Stream.AddStream', {}, now)).toBeNull();
});
