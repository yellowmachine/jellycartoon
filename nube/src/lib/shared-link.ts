/**
 * «¿Qué hago con este enlace?» (#633): what to offer, the likeliest first. Each place a link may go
 * says here when it is the likely one; a new one is one more here and its card on the page.
 * Mensajes, always, after them.
 */
export const LINK_PLACES = ['podcast', 'receta', 'deseos', 'notas', 'envio'] as const;
export type LinkPlace = (typeof LINK_PLACES)[number];

export function linkOrder(is: {
	/** A known shop's, or a product with its price read by the bookmark. */
	wish: boolean;
	recipe: boolean;
	podcast: boolean;
	/** In some list of wishes they write in; Notas is the grown-ups'. */
	canWish: boolean;
	canNote: boolean;
	/** A carrier's page (lib/tracking.ts): an order's tracking. Optional, as before it. */
	tracking?: boolean;
	/** Something bought to follow: a grown-up's (a child does not buy). */
	canTrack?: boolean;
}): LinkPlace[] {
	const can: Record<LinkPlace, boolean> = {
		podcast: is.podcast,
		receta: true,
		deseos: is.canWish,
		notas: is.canNote,
		envio: Boolean(is.canTrack)
	};
	const first: LinkPlace =
		is.tracking && is.canTrack
			? 'envio'
			: is.podcast
				? 'podcast'
				: is.recipe
					? 'receta'
					: is.wish && is.canWish
						? 'deseos'
						: is.canNote
							? 'notas'
							: 'receta';
	return [first, ...LINK_PLACES.filter((p) => p !== first)].filter((p) => can[p]);
}

/**
 * Spanish light companies' sites (Energía → Simulación): one of theirs, maybe an offer. Each by the
 * end of its address, so its subdomains too.
 */
const LIGHT_COMPANIES = [
	'iberdrola.es',
	'endesa.com',
	'naturgy.es',
	'totalenergies.es',
	'repsol.es',
	'octopusenergy.es',
	'holaluz.com',
	'somenergia.coop',
	'pepeenergy.com',
	'lucera.es',
	'imaginaenergia.com',
	'factorenergia.com',
	'audaxrenovables.es',
	'energiaxxi.com',
	'curenergia.es',
	'eniplenitude.es',
	'nexusenergia.com',
	'ganaenergia.com',
	'aldroenergia.com',
	'visalia.es',
	'podoenergia.com',
	'escandinavaelectricidad.es',
	'bassols.es'
];

export const isLightCompany = (host: string) =>
	LIGHT_COMPANIES.some((d) => host === d || host.endsWith(`.${d}`));

/** A light offer: from a company's site, or a page that gives prices per kWh and the power's. */
export function looksLikeLightOffer(host: string, text: string | null) {
	if (isLightCompany(host)) return true;
	return Boolean(text && /kWh/i.test(text) && /potencia/i.test(text) && /€/.test(text));
}
