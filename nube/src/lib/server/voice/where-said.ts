import { KITCHEN_TOOLS } from './command.ts';

/**
 * What changes with where an order is said, for runVoiceCommand: what is not offered there and why,
 * told to the AI. The satellites' route (api/voice/command), Hablar's and the car's (api/voz/orden),
 * and the evals (scripts/evals/voz.ts), which ask as they do.
 */

/** What a satellite cannot do: it has no screen, no kitchen, and «cuando hierva» needs one. */
export const SATELLITE_NOT_HERE = [
	'prepare_timer',
	...KITCHEN_TOOLS,
	'search_video',
	'series_episodes',
	'play_video',
	'send_clip'
];

/**
 * What the cloud does not do yet: video. Its timers, kept here (command.ts, `cloudTimer`), or with
 * the kitchen on (#60), the browser's.
 */
export const CLOUD_NOT_HERE = ['search_video', 'series_episodes', 'play_video', 'send_clip'];

/** How its timers go, for the AI: the person's, or the kitchen's (#60). */
const TIMERS =
	'Con el modo cocina (o cocinando una receta), los temporizadores suenan en este aparato, también los preparados («cuando hierva»); si no, avisan en su móvil';

/** Away from the car, said to the AI: why those are not offered. */
export const AWAY = `[Desde Seilide (Hablar): aquí no hay vídeo (series, películas, canales); eso está en jellycartoon, en casa. Si lo pide, díselo así, corto. ${TIMERS}, o suenan en casa si lo dice.]`;

/** The same without a house: nothing of it to send to. */
export const AWAY_WITHOUT_HOUSE = `[Desde Seilide (Hablar): ${TIMERS}.]`;
