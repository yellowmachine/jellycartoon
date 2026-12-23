/**
 * «Terremotos cerca» (#795), for the server and the banner. Never a warning before it: the IGN
 * publishes each one minutes after. It says whether what was felt was one.
 */
export interface Earthquake {
	/** The IGN's own id: the same earthquake when it corrects its magnitude. */
	id: string;
	magnitude: number;
	/** «Al sur de Cacín». */
	zone: string;
	/** When (ms). */
	at: number;
	/** From the family's home. */
	km: number;
	/** Its page at the IGN. */
	url: string;
}

/** How long it is shown. */
export const SHOWN_MS = 12 * 3600_000;

/**
 * From which magnitude and how near one is likely to be felt. By the last four years (2023-2026),
 * about four days a year with one in Granada or Málaga, one or two in Murcia, none in Madrid.
 */
const FELT = [
	{ magnitude: 5, km: 300 },
	{ magnitude: 4, km: 100 },
	{ magnitude: 3, km: 30 }
];

export const likelyFelt = (magnitude: number, km: number) =>
	FELT.some((f) => magnitude >= f.magnitude && km <= f.km);

/** The one to name when there are several (a swarm): the strongest, the latest if equal. */
export const strongest = (all: Earthquake[]) =>
	[...all].sort((a, b) => b.magnitude - a.magnitude || b.at - a.at)[0] ?? null;

/** «3,8». */
export const magnitudeText = (m: number) =>
	m.toLocaleString('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** «A 22 km»; under 5 km, the place is no more exact than that. */
export const kmText = (km: number) => (km < 5 ? 'a menos de 5 km' : `a ${Math.round(km)} km`);
