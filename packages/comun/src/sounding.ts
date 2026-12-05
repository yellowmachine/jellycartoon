/**
 * What sounds in the house now (#708), as the house tells Seilide (GET /api/v1/ahora), for a rule's
 * «salvo que haya algo sonando»: music (a song, a station, a podcast on the speakers) or the TV
 * (a series, a film, a channel, a game), each said in words, «suena «Friends» en el salón».
 */

export const SOUNDING = ['cualquiera', 'musica', 'tele'] as const;
export type SoundingWhat = (typeof SOUNDING)[number];

export interface Sounding {
	what: Exclude<SoundingWhat, 'cualquiera'>;
	/** «suena «Bohemian Rhapsody» por los altavoces», «se está viendo «Friends» en el salón». */
	said: string;
}

export interface SoundingNow {
	sounding: Sounding[];
}
