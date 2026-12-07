import { expect, test } from 'bun:test';
import { chosenFirst, placeDraftOf } from './shared-place.ts';

const q = (s: string) => new URLSearchParams(s);

test('the last chosen first; none yet, going there first', () => {
	expect(chosenFirst(null)).toEqual(['carretera', 'sitios']);
	expect(chosenFirst('carretera')).toEqual(['carretera', 'sitios']);
	expect(chosenFirst('sitios')).toEqual(['sitios', 'carretera']);
});

test('Viajes opened to keep a shared place: name, point and address', () => {
	expect(placeDraftOf(q('nombre=Bar'))).toBeNull();
	expect(
		placeDraftOf(q('sitio=nuevo&nombre=Bar La Plaza&destino=-2.07,37.65&direccion=Vélez-Rubio'))
	).toEqual({ name: 'Bar La Plaza', at: [-2.07, 37.65], address: 'Vélez-Rubio', search: null });
	// Not found: what to search there; a wrong point, none.
	expect(placeDraftOf(q('sitio=nuevo&nombre=Bar&direccion=Calle&buscar=Bar, Calle Mayor'))).toEqual(
		{
			name: 'Bar',
			at: null,
			address: null,
			search: 'Bar, Calle Mayor'
		}
	);
	expect(placeDraftOf(q('sitio=nuevo&nombre=Bar&destino=500,10'))!.at).toBeNull();
	expect(placeDraftOf(q('sitio=nuevo&nombre=Bar&destino=abc'))!.at).toBeNull();
	expect(placeDraftOf(q(`sitio=nuevo&nombre=${'x'.repeat(90)}`))!.name).toHaveLength(60);
});
