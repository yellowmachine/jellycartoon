import { expect, test } from 'bun:test';
import { addOffer, inUse, removeOffer, waitingName } from './simulation-offers.ts';

/** Simulación's four offers (#669): the first free one, waiting with the four in use. */

const octopus = { nombre: 'Octopus', tipo: 'fijo', precio: '0,12', pp1: '0,08', pp2: '0,08' };

test('to the first free one: the page-filled fields do not take it', () => {
	// A empty but for what the page fills in: free.
	expect(addOffer('a_tipo=fijo&a_pp1=0,07&a_pp2=0,002&mover=20', octopus)).toEqual({
		query: 'mover=20&a_nombre=Octopus&a_tipo=fijo&a_precio=0%2C12&a_pp1=0%2C08&a_pp2=0%2C08',
		slot: 'a_'
	});
	expect(addOffer('a_precio=0,1&guardada=4', octopus).slot).toBe('b_');
	expect(addOffer('', { precio: '0,1', vacio: '' })).toEqual({
		query: 'a_precio=0%2C1',
		slot: 'a_'
	});
});

test('the four in use: it waits; taking one off, it goes in its place', () => {
	const four = 'a_precio=1&b_precio=2&c_precio=3&d_precio=4';
	const added = addOffer(four, octopus);
	expect(added.slot).toBeNull();
	const q = new URLSearchParams(added.query);
	expect(waitingName(q)).toBe('Octopus');
	expect(inUse(q, 'd_')).toBe(true);
	const removed = new URLSearchParams(removeOffer(added.query, 'b_'));
	expect(waitingName(removed)).toBeNull();
	expect(removed.get('b_nombre')).toBe('Octopus');
	expect(removed.get('b_precio')).toBe('0,12');
	expect(removed.get('c_precio')).toBe('3');
	// Nothing waiting: only taken off.
	expect(removeOffer('a_precio=1&a_tipo=fijo&mover=5', 'a_')).toBe('mover=5');
});
