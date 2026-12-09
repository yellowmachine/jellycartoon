import { expect, mock, test } from 'bun:test';
import type { Place } from 'comun/weather.ts';
import type { SavedPlace } from 'comun/saved-places.ts';
import type { Kitchen } from './fridge.ts';

/** The weather's place by name: their places kept in Viajes first, then towns (Open-Meteo faked). */
const saved: SavedPlace[] = [
	{ id: 1, name: 'Casa del pueblo', at: [-2.07, 37.64], address: null },
	{ id: 2, name: 'Trabajo', at: [-1.13, 37.98], address: null }
];
const towns: Record<string, Place[]> = {
	Toledo: [
		{ name: 'Toledo', region: 'Ohio', country: 'Estados Unidos', lat: 41.66, lon: -83.55 },
		{ name: 'Toledo', region: 'Castilla-La Mancha', country: 'España', lat: 39.86, lon: -4.03 }
	]
};
const searched: string[] = [];
mock.module('#lib/server/family-settings.ts', () => ({ orsKey: async () => null }));
mock.module('#lib/server/road/ors.ts', () => ({ orsFor: () => ({}) }));
mock.module('#lib/server/trips/places.ts', () => ({ listSavedPlaces: async () => saved }));
const looked: number[] = [];
mock.module('#lib/server/trips/place-use.ts', () => ({
	lookedAtWeather: async (_k: Kitchen, id: number) => void looked.push(id)
}));
mock.module('comun/weather.ts', () => ({
	findPlaces: async (name: string) => (searched.push(name), towns[name] ?? [])
}));
const { findWeatherPlace } = await import('./places.ts');

const me = { familyId: 'A', userId: 'u1' } as Kitchen;

test('uno de sus sitios guardados, por su nombre dicho de cualquier manera, con su punto', async () => {
	expect(await findWeatherPlace(me, 'la casa del pueblo')).toEqual({
		name: 'Casa del pueblo',
		region: null,
		country: null,
		lat: 37.64,
		lon: -2.07,
		exact: true
	});
	expect((await findWeatherPlace(me, 'el trabajo'))?.name).toBe('Trabajo');
	expect(searched).toEqual([]);
	// Each one counts, for El tiempo's order.
	expect(looked).toEqual([1, 2]);
});

test('si no es uno de los suyos, el pueblo, el de España primero', async () => {
	expect(await findWeatherPlace(me, 'Toledo')).toMatchObject({ region: 'Castilla-La Mancha' });
	expect(await findWeatherPlace(me, 'Atlantis')).toBeNull();
});

test('sin saber quién habla, solo pueblos', async () => {
	searched.length = 0;
	expect(await findWeatherPlace({ familyId: 'A', userId: null } as Kitchen, 'Trabajo')).toBeNull();
	expect(searched).toEqual(['Trabajo']);
});
