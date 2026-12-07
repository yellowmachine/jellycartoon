/**
 * A place shared from a map (/compartido/sitio): go there now or keep it in Viajes → Sitios. The last
 * one chosen on this device comes first.
 */
export const CHOICES = ['carretera', 'sitios'] as const;
export type PlaceChoice = (typeof CHOICES)[number];

export const LAST_CHOICE_KEY = 'seilide-sitio-compartido';

/** Both, the last chosen first; none chosen yet, going there first (as it was). */
export const chosenFirst = (last: PlaceChoice | null): PlaceChoice[] =>
	last === 'sitios' ? ['sitios', 'carretera'] : ['carretera', 'sitios'];

/**
 * What Viajes is opened with to keep a shared place (`?sitio=nuevo`): its name and, if found, where
 * it is and its address; if not, what to search for it. Null, not that.
 */
export function placeDraftOf(params: Pick<URLSearchParams, 'get'>) {
	if (params.get('sitio') !== 'nuevo') return null;
	const point = params.get('destino')?.split(',').map(Number);
	const at =
		point?.length === 2 &&
		point.every(Number.isFinite) &&
		Math.abs(point[0]!) <= 180 &&
		Math.abs(point[1]!) <= 90
			? ([point[0]!, point[1]!] as [number, number])
			: null;
	return {
		name: (params.get('nombre') ?? '').trim().slice(0, 60),
		at,
		address: at ? (params.get('direccion')?.trim().slice(0, 300) ?? null) || null : null,
		/** Not found where it was shared: what to search, at once, in the form's finder. */
		search: at ? null : (params.get('buscar')?.trim().slice(0, 300) ?? null) || null
	};
}
