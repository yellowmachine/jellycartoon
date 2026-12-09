import { beforeEach, expect, mock, test } from 'bun:test';
import { addDays, localDay } from 'comun/agenda.ts';
import type { Kitchen } from '#lib/server/fridge.ts';

/** A trip proposed in Preguntar: the place found, from home, and made once when tapped. */
let kept: { id: number; name: string; at: [number, number]; address: string | null }[] = [];
let home: { name: string; lat: number; lon: number } | null = null;
let found: { label: string; at: [number, number] }[] = [];
const searched: { text: string; near: unknown }[] = [];
let routeFails = false;
const legs: { tripId: number; day: string; time: string; stops: { name: string }[] }[] = [];
const trips: { name: string; people: string[] }[] = [];
const deleted: number[] = [];

mock.module('./places.ts', () => ({ listSavedPlaces: async () => kept }));
mock.module('#lib/server/family-settings.ts', () => ({ familyPlace: async () => home }));
mock.module('#lib/server/agenda/agenda.ts', () => ({ personOf: async () => '7' }));
mock.module('#lib/server/road/ors.ts', () => ({
	orsFor: () => ({
		searchPlaces: async (text: string, near: unknown) => {
			searched.push({ text, near });
			return found;
		},
		orsMessage: (err: unknown, what: string) => `No se pudo ${what}: ${String(err)}`
	})
}));
mock.module('./planned.ts', () => ({
	saveTrip: async (_k: Kitchen, t: { name: string; people: string[] }) => {
		trips.push(t);
		return 41;
	},
	addLeg: async (
		_k: Kitchen,
		tripId: number,
		leg: { day: string; time: string; stops: { name: string }[] }
	) => {
		if (routeFails) throw new Error('410');
		legs.push({ tripId, ...leg });
		return true;
	},
	deleteTrip: async (_k: Kitchen, id: number) => {
		deleted.push(id);
		return true;
	}
}));
const { makeTripFromCard, proposeTrip } = await import('./trip-card.ts');

const k = { familyId: 'A', userId: 'ana', run: async () => null } as unknown as Kitchen;
const wednesday = addDays(localDay(), 2);

beforeEach(() => {
	kept = [];
	home = { name: 'Vélez-Rubio', lat: 37.65, lon: -2.07 };
	found = [{ label: 'ITV Vélez-Rubio, Carretera de Granada, Vélez-Rubio', at: [-2.08, 37.64] }];
	searched.length = legs.length = trips.length = deleted.length = 0;
	routeFails = false;
});

test('from where the family lives to the place found near home, with the way back', async () => {
	const { result, card } = await proposeTrip(k, {
		name: 'ITV en Vélez-Rubio',
		to: 'ITV Vélez-Rubio',
		day: wednesday,
		time: '09:00',
		back_time: '11:30'
	});
	expect(card).toEqual({
		kind: 'viaje',
		name: 'ITV en Vélez-Rubio',
		from: { name: 'Casa', at: [-2.07, 37.65], address: 'Vélez-Rubio' },
		to: {
			name: 'ITV Vélez-Rubio',
			at: [-2.08, 37.64],
			address: 'ITV Vélez-Rubio, Carretera de Granada, Vélez-Rubio'
		},
		day: wednesday,
		time: '09:00',
		back: { day: wednesday, time: '11:30' },
		tripId: null
	});
	expect(searched).toEqual([{ text: 'ITV Vélez-Rubio', near: [-2.07, 37.65] }]);
	expect(result).toContain('no digas que está creado');
	expect(trips).toEqual([]);
});

test('their kept «Casa» and kept places by name, not searched', async () => {
	kept = [
		{ id: 1, name: 'Casa', at: [-2.06, 37.66], address: 'Calle Mayor 1' },
		{ id: 2, name: 'Casa de la abuela', at: [-1.13, 37.98], address: 'Murcia' }
	];
	const { card } = await proposeTrip(k, {
		name: 'A ver a la abuela',
		to: 'casa de la abuela',
		day: wednesday,
		time: '10:00'
	});
	expect(card?.from.address).toBe('Calle Mayor 1');
	expect(card?.to.name).toBe('Casa de la abuela');
	expect(searched).toEqual([]);
});

test('a kept place said their way, with its town; «Casa del pueblo» is not where it sets off', async () => {
	kept = [
		{ id: 1, name: 'Casa del pueblo', at: [-2.06, 37.66], address: null },
		{ id: 2, name: 'Casa de mis tíos', at: [-0.48, 38.35], address: 'Alicante' }
	];
	home = { name: 'Murcia', lat: 37.98, lon: -1.13 };
	searched.length = 0;
	const { card } = await proposeTrip(k, {
		name: 'A ver a los tíos',
		to: 'la casa de mis tíos en Alicante',
		day: wednesday,
		time: '10:00'
	});
	expect(card?.to.name).toBe('Casa de mis tíos');
	expect(card?.from).toMatchObject({ name: 'Casa', address: 'Murcia' });
	expect(searched).toEqual([]);
});

test('without a day, a time, a place found or a home: asked, no card', async () => {
	const base = { name: 'ITV', to: 'ITV Vélez-Rubio', day: wednesday, time: '09:00' };
	expect((await proposeTrip(k, { ...base, time: 'a las 9' })).card).toBeUndefined();
	expect((await proposeTrip(k, { ...base, day: addDays(localDay(), -1) })).card).toBeUndefined();
	expect((await proposeTrip(k, { ...base, back_day: wednesday })).result).toContain(
		'hora de vuelta'
	);
	expect((await proposeTrip(k, { ...base, back_time: '08:00' })).result).toContain(
		'antes que la ida'
	);
	found = [];
	expect((await proposeTrip(k, base)).result).toContain('No encuentro');
	home = null;
	expect((await proposeTrip(k, base)).result).toContain('desde dónde');
});

test('made once, with who speaks and both legs; its way failing, nothing left', async () => {
	const { card } = await proposeTrip(k, {
		name: 'ITV',
		to: 'ITV Vélez-Rubio',
		day: wednesday,
		time: '09:00',
		back_time: '11:30'
	});
	const made = await makeTripFromCard(k, card!);
	expect(made).toEqual({ card: { ...card!, tripId: 41 } });
	expect(trips).toEqual([{ id: null, name: 'ITV', private: false, people: ['7'] }] as never);
	expect(legs.map((l) => [l.time, l.stops.map((s) => s.name)])).toEqual([
		['09:00', ['Casa', 'ITV Vélez-Rubio']],
		['11:30', ['ITV Vélez-Rubio', 'Casa']]
	]);
	expect(await makeTripFromCard(k, (made as { card: typeof card }).card!)).toMatchObject({
		card: { tripId: 41 }
	});
	expect(trips).toHaveLength(1);
	routeFails = true;
	expect(await makeTripFromCard(k, card!)).toEqual({
		problem: 'No se pudo calcular la ruta: Error: 410'
	});
	expect(deleted).toEqual([41]);
});
