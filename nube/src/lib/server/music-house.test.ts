import { beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import type { HouseCall } from 'comun/house-call.ts';
import * as schema from './db/schema.ts';
import { alarm, family, musicHouse, voiceSatellite } from './db/schema.ts';
import { familyOnlyScope, familyScope } from './family-scope.ts';
import type { Kitchen } from './fridge.ts';
import { appRole } from './test-roles.ts';

/**
 * The music house (#762), on a real Postgres (PGlite) as the app's role: Seilide's calls to it go
 * to a connected satellite of its snapserver, which answers for it (faked here); an alarm with its
 * songs rings through it, and stops there; and one that no house plays, its satellites say.
 */
const db = drizzle(new PGlite(), { schema });
const asFamily = familyOnlyScope(db, { role: 'app_user' });
const withFamily = familyScope(db, { role: 'app_user' });

let here: string[] = [];
mock.module('#lib/server/db/index.ts', () => ({ db }));
mock.module('#lib/server/family.ts', () => ({ asFamily, withFamily }));
mock.module('#lib/server/family-secret.ts', () => ({
	sealFor: async (_: string, text: string) => text,
	openFor: async (_: string, text: string) => text
}));
mock.module('#lib/server/satellite-live.ts', () => ({
	nudgeSatellite: () => {},
	presenceOf: (ids: string[]) => ({ here: ids.filter((id) => here.includes(id)), canAsk: [] })
}));

class HouseProblem extends Error {
	constructor(
		message: string,
		readonly status: number | null = null,
		readonly unreachable = false
	) {
		super(message);
	}
}
/** The house (the living room): off, unless a test says otherwise. */
let houseRings: (path: string, body: unknown) => Promise<unknown> = async () => {
	throw new HouseProblem('La casa no contesta', null, true);
};
const houseAsked: { path: string; body: unknown }[] = [];
mock.module('#lib/server/house.ts', () => ({
	HouseProblem,
	houseAsleep: (e: unknown) => e instanceof HouseProblem && e.unreachable,
	tellHouse: async (_: string, path: string, body: unknown) => {
		houseAsked.push({ path, body });
		return houseRings(path, body);
	},
	familyHasHouse: async () => true,
	personHeaders: async () => ({ 'x-nombre': 'Ana' }),
	askHouse: async () => ({})
}));
mock.module('#lib/server/satellites.ts', () => ({
	snapclientIdOf: (id: string) => `satelite-${id.slice(0, 8)}`,
	familySatellites: async () => [{ id: 'dormitorio', name: 'Dormitorio' }],
	snapserverOf: async () => '192.168.1.50'
}));
mock.module('#lib/server/own-music.ts', () => ({
	bucketOf: async () => null,
	ownTracks: async () => []
}));
mock.module('#lib/server/radio.ts', () => ({ streamFor: async () => null }));
mock.module('#lib/server/push.ts', () => ({ notify: async () => {} }));
mock.module('#lib/server/inbox.ts', () => ({ tell: async () => {} }));
mock.module('#lib/server/agenda/agenda.ts', () => ({ toldOf: async () => [] }));

const greeted: string[] = [];
mock.module('#lib/server/alarms/briefing.ts', () => ({
	goodMorning: async (_: unknown, a: { label: string }) => void greeted.push(a.label)
}));

const { houseCallAnswered, houseCallsFor, musicHousePlace, tellMusicHouse } =
	await import('./music-house.ts');
const { houseOffers, pauseHouse } = await import('./house-queue.ts');
const { ringDue, ringingFor, stopRingingAt } = await import('./alarms/alarms.ts');

const k: Kitchen = { familyId: 'A', userId: null, run: (fn) => asFamily('A', (tx) => fn(tx)) };

/** The next call the satellite is given, answered by `reply`; the call. */
async function satelliteAnswers(
	satelliteId: string,
	reply: (call: HouseCall) => { status?: number; body?: unknown; problem?: string }
) {
	for (let i = 0; i < 500; i++) {
		const [call] = houseCallsFor(satelliteId);
		if (call) {
			expect(houseCallAnswered(satelliteId, { id: call.id, ...reply(call) })).toBe(true);
			return call;
		}
		await Bun.sleep(2);
	}
	throw new Error('El satélite no recibió nada');
}

async function until(check: () => Promise<boolean>) {
	for (let i = 0; i < 500; i++) {
		if (await check()) return;
		await Bun.sleep(2);
	}
	throw new Error('No llegó');
}

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../drizzle` });
	await appRole(db);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await db.insert(voiceSatellite).values([
		// The bedroom plays from the music house's snapserver; the kitchen from the house's.
		{
			id: 'dormitorio',
			familyId: 'A',
			name: 'Dormitorio',
			hash: 'h1',
			start: 's1',
			snapserver: '192.168.1.50'
		},
		{
			id: 'cocina',
			familyId: 'A',
			name: 'Cocina',
			hash: 'h2',
			start: 's2',
			snapserver: '192.168.1.56'
		},
		{
			id: 'otra',
			familyId: 'B',
			name: 'Otra',
			hash: 'h3',
			start: 's3',
			snapserver: '192.168.1.50'
		}
	]);
	await db.insert(musicHouse).values({
		familyId: 'A',
		url: 'https://musica.example.test',
		key: 'casita_clave',
		snapserver: '192.168.1.50'
	});
});

beforeEach(() => {
	here = ['dormitorio', 'cocina', 'otra'];
	houseAsked.length = 0;
});

describe('calls to the music house', () => {
	test('where it plays: the rooms of its snapserver, only its family', async () => {
		expect(await musicHousePlace('A', 'satelite:dormitorio')).toBe(true);
		expect(await musicHousePlace('A', 'satelite:cocina')).toBe(false);
		expect(await musicHousePlace('A', 'casa')).toBe(false);
		// Another family with the same snapserver's address, but no music house.
		expect(await musicHousePlace('B', 'satelite:otra')).toBe(false);
	});

	test('through a connected satellite of its snapserver, in a person’s name', async () => {
		const asked = tellMusicHouse<{ albums: string[] }>('A', '/musica/catalogo', {
			method: 'GET',
			person: { userId: 'u1', email: 'ana@example.test' }
		});
		const call = await satelliteAnswers('dormitorio', () => ({
			status: 200,
			body: { albums: ['Oxygène'] }
		}));
		expect(await asked).toEqual({ albums: ['Oxygène'] });
		expect(call).toMatchObject({
			url: 'https://musica.example.test',
			key: 'casita_clave',
			method: 'GET',
			path: '/api/v1/musica/catalogo',
			headers: { 'x-persona': 'ana@example.test', 'x-nombre': 'Ana' }
		});
		// Never the kitchen's, which plays from another snapserver.
		expect(houseCallsFor('cocina')).toEqual([]);
	});

	test('its own refusal, in its words', async () => {
		const asked = tellMusicHouse('A', '/musica/cancion', { body: { song: 'nada' } });
		await satelliteAnswers('dormitorio', () => ({
			status: 404,
			body: { message: 'No está en la música de casa' }
		}));
		const problem = (await asked.catch((e: unknown) => e)) as HouseProblem;
		expect(problem).toBeInstanceOf(HouseProblem);
		expect(problem.status).toBe(404);
		expect(problem.message).toBe('No está en la música de casa');
	});

	test('no satellite of its connected: not reached', async () => {
		here = ['cocina'];
		const problem = (await tellMusicHouse('A', '/musica/catalogo').catch(
			(e: unknown) => e
		)) as HouseProblem;
		expect(problem.unreachable).toBe(true);
	});
});

describe('«Seguir aquí» from the music house (#801)', () => {
	const ana = { id: 'u1', email: 'ana@example.test' };

	test('its speakers paused, and on again, in the person’s name', async () => {
		for (const [action, value] of [
			['pause', true],
			['resume', false]
		] as const) {
			const told = pauseHouse(ana, 'A', { home: 'musica', where: 'altavoces' }, action);
			const call = await satelliteAnswers('dormitorio', () => ({ status: 200, body: {} }));
			expect(await told).toBeNull();
			expect(call).toMatchObject({
				method: 'POST',
				path: '/api/v1/musica/snapcast',
				body: { action: 'pause', value },
				headers: { 'x-persona': ana.email }
			});
		}
	});

	test('from before this, without satellites, or without one: nothing', async () => {
		const asked = houseOffers(ana, 'A', 'musica');
		const call = await satelliteAnswers('dormitorio', () => ({ status: 404, body: {} }));
		expect(call).toMatchObject({ method: 'GET', path: '/api/v1/musica/cola' });
		expect(await asked).toEqual([]);
		here = [];
		expect(await houseOffers(ana, 'A', 'musica')).toEqual([]);
		expect(await houseOffers(ana, 'B', 'musica')).toEqual([]);
	});
});

describe('alarms with its songs', () => {
	const music = { trackIds: [11, 12], title: 'Oxygène, de Jean-Michel Jarre' };

	async function due(label: string, place: string, house?: 'musica') {
		await db.insert(alarm).values({
			familyId: 'A',
			label,
			time: '07:00',
			startDay: '2026-12-14',
			nextAt: new Date(Date.now() - 1000),
			action: 'musica',
			music: house ? { ...music, house } : music,
			place
		});
	}

	test('rings through the music house in its room, and stops there', async () => {
		await due('Oxígeno', 'satelite:dormitorio', 'musica');
		await ringDue(k);
		const ring = await satelliteAnswers('dormitorio', () => ({
			status: 200,
			body: { where: 'Dormitorio', music: true }
		}));
		expect(ring.path).toBe('/api/v1/avisos');
		expect(ring.body).toMatchObject({
			label: 'Oxígeno',
			action: 'musica',
			trackIds: [11, 12],
			speakerId: 'satelite-dormitor'
		});
		// Not the house, which is off: the music house plays it, the satellite only stops it.
		expect(houseAsked).toEqual([]);
		await until(async () => (await ringingFor(k, 'dormitorio')).ringing.includes('Oxígeno'));
		expect(await ringingFor(k, 'dormitorio')).toEqual({ ringing: ['Oxígeno'], play: [] });

		expect(await stopRingingAt(k, 'satelite:dormitorio')).toBe(1);
		const stop = await satelliteAnswers('dormitorio', () => ({ status: 200, body: {} }));
		expect(stop.path).toBe('/api/v1/avisos/parar');
		expect(houseAsked).toEqual([]);
	});

	/** Waking with its music since `minutes` ago, with a «buenos días». */
	async function waking(label: string, minutes: number) {
		await due(label, 'satelite:dormitorio', 'musica');
		const [row] = await db
			.update(alarm)
			.set({
				nextAt: null,
				ringingSince: new Date(Date.now() - minutes * 60_000),
				briefing: true
			})
			.where(eq(alarm.label, label))
			.returning({ id: alarm.id });
		return row!.id;
	}
	const rings = async (id: number) =>
		(await db.select().from(alarm).where(eq(alarm.id, id)))[0]!.ringingSince !== null;

	test('its music over: stopped by itself, with its «buenos días»', async () => {
		const id = await waking('Se acaba', 5);
		await ringDue(k);
		const asked = await satelliteAnswers('dormitorio', () => ({
			status: 200,
			body: { sounds: false }
		}));
		expect(asked).toMatchObject({ method: 'GET', path: `/api/v1/avisos/${id}` });
		await until(async () => !(await rings(id)));
		// Its speakers go back to what they had.
		const stop = await satelliteAnswers('dormitorio', () => ({ status: 200, body: {} }));
		expect(stop).toMatchObject({ path: '/api/v1/avisos/parar', body: { id } });
		await until(async () => greeted.includes('Se acaba'));
	});

	test('its music still on, or a music house from before: it goes on', async () => {
		for (const reply of [
			{ status: 200, body: { sounds: true } },
			{ status: 404, body: {} }
		]) {
			const id = await waking(`Sigue ${reply.status}`, 5);
			await ringDue(k);
			await satelliteAnswers('dormitorio', () => reply);
			await Bun.sleep(30);
			expect(await rings(id)).toBe(true);
			await db.delete(alarm).where(eq(alarm.id, id));
		}
	});

	test('known to be over hours later: stopped, too late for its «buenos días»', async () => {
		const id = await waking('De madrugada', 300);
		await ringDue(k);
		await satelliteAnswers('dormitorio', () => ({ status: 200, body: { sounds: false } }));
		await until(async () => !(await rings(id)));
		await satelliteAnswers('dormitorio', () => ({ status: 200, body: {} }));
		await Bun.sleep(30);
		expect(greeted).not.toContain('De madrugada');
	});

	test('its songs not there: the satellite says it itself', async () => {
		await due('Sin disco', 'satelite:dormitorio', 'musica');
		await ringDue(k);
		await satelliteAnswers('dormitorio', () => ({
			status: 200,
			body: { where: 'Dormitorio', music: false }
		}));
		await until(async () => (await ringingFor(k, 'dormitorio')).play.includes('Sin disco'));
		await stopRingingAt(k, 'satelite:dormitorio');
		await satelliteAnswers('dormitorio', () => ({ status: 200, body: {} }));
	});

	test('the music house not reached: the satellite says it itself', async () => {
		await due('Sin casa de música', 'satelite:dormitorio', 'musica');
		await ringDue(k);
		await satelliteAnswers('dormitorio', () => ({ problem: 'La casa de música no contesta' }));
		await until(async () =>
			(await ringingFor(k, 'dormitorio')).play.includes('Sin casa de música')
		);
		await stopRingingAt(k, 'satelite:dormitorio');
	});

	test('the house’s songs with the house off: the satellite says it itself', async () => {
		// As before #762: the house plays it, and it is off (the salon PC at night).
		await due('Del salón', 'satelite:dormitorio');
		await ringDue(k);
		await until(async () => (await ringingFor(k, 'dormitorio')).play.includes('Del salón'));
		expect(houseAsked.map((a) => a.path)).toEqual(['/avisos']);
		await stopRingingAt(k, 'satelite:dormitorio');
	});

	test('the whole house’s, with the house off: said in every satellite', async () => {
		await due('Toda la casa', 'casa');
		await ringDue(k);
		await until(async () => (await ringingFor(k, 'cocina')).play.includes('Toda la casa'));
		expect((await ringingFor(k, 'dormitorio')).play).toContain('Toda la casa');
		await stopRingingAt(k, 'casa');
	});

	test('the whole house’s, with the house on: only through Snapcast, as before', async () => {
		houseRings = async () => ({ where: 'toda la casa', music: true });
		await due('Con la casa', 'casa');
		await ringDue(k);
		await until(async () => (await ringingFor(k, 'cocina')).ringing.includes('Con la casa'));
		await Bun.sleep(20);
		expect(await ringingFor(k, 'cocina')).toEqual({ ringing: ['Con la casa'], play: [] });
		// The bedroom plays from the music house's snapserver: the house's Snapcast does not reach
		// it, so it says it itself.
		expect(await ringingFor(k, 'dormitorio')).toEqual({
			ringing: ['Con la casa'],
			play: ['Con la casa']
		});
		const [row] = await db.select().from(alarm).where(eq(alarm.label, 'Con la casa'));
		expect(row!.ringingSince).not.toBeNull();
	});
});
