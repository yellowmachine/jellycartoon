import { dayName } from 'comun/agenda.ts';
import type { LngLat } from 'comun/road.ts';
import type { Tool } from '#lib/server/openrouter.ts';

/**
 * A trip proposed in Preguntar: «crea un viaje para el miércoles a las 9 a la ITV de Vélez-Rubio».
 * The AI only proposes, with the place it found; the trip is made (Viajes → Próximos, with its way
 * by car and in the Agenda) when the card is tapped.
 */
export interface TripPlace {
	name: string;
	at: LngLat;
	address: string | null;
}

export interface TripCard {
	kind: 'viaje';
	name: string;
	from: TripPlace;
	to: TripPlace;
	/** The way there: its day (YYYY-MM-DD) and when it sets off (HH:MM). */
	day: string;
	time: string;
	/** The way back, if said. */
	back: { day: string; time: string } | null;
	/** The trip once made; null, not yet. */
	tripId: number | null;
}

export const PROPOSE_TRIP: Tool = {
	type: 'function',
	function: {
		name: 'propose_trip',
		description:
			'Enseña una tarjeta para crear un viaje en Viajes («crea un viaje el miércoles a las 9 a la ITV de Vélez-Rubio», «apúntame un viaje a Murcia el sábado, salgo a las 10 y vuelvo a las 7»): el destino se busca en el mapa (o entre sus sitios guardados) y sale desde su sitio «Casa» o donde vive la familia, salvo que diga desde dónde. La persona lo crea con un toque: se calcula el camino en coche y sale en la Agenda. Si no está claro el día o la hora de salida, pregunta antes en una frase.',
		parameters: {
			type: 'object',
			properties: {
				name: {
					type: 'string',
					description: 'El nombre del viaje, corto y con mayúscula: «ITV en Vélez-Rubio».'
				},
				to: {
					type: 'string',
					description:
						'Adónde, como para buscarlo en un mapa: el sitio y el pueblo («ITV Vélez-Rubio»), o uno de sus sitios guardados por su nombre.'
				},
				from: {
					type: 'string',
					description: 'Desde dónde, solo si lo dice; si no, desde casa.'
				},
				day: { type: 'string', description: 'El día de ida, YYYY-MM-DD, calculado desde hoy.' },
				time: { type: 'string', description: 'La hora de salida, HH:MM en 24 horas.' },
				back_day: {
					type: 'string',
					description: 'Si dice que vuelve: el día de vuelta, YYYY-MM-DD.'
				},
				back_time: { type: 'string', description: 'Si dice que vuelve: la hora de vuelta, HH:MM.' }
			},
			required: ['name', 'to', 'day', 'time'],
			additionalProperties: false
		}
	}
};

/** «el miércoles 9 de diciembre a las 09:00». */
export const tripWhen = (day: string, time: string) => `el ${dayName(day, true)} a las ${time}`;

/** What the AI is told of the card later. */
export const tripLine = (c: TripCard) =>
	`[Tarjeta de viaje «${c.name}»: de ${c.from.name} a ${c.to.name}${c.to.address ? ` (${c.to.address})` : ''}, ida ${tripWhen(c.day, c.time)}${c.back ? `, vuelta ${tripWhen(c.back.day, c.back.time)}` : ''}. ${c.tripId ? 'Creado en Viajes.' : 'Sin crear aún.'}]`;
