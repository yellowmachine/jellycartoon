import { EXPENSE_CATEGORIES } from 'comun/expenses.ts';
import { SOUNDING } from 'comun/sounding.ts';
import {
	ACTIONS,
	ASK_RETURNS,
	CONDITIONS,
	PLACE_MOMENTS,
	PLUG_MOMENTS,
	SOLAR_CHECKS,
	TRIGGERS,
	WEATHERS,
	WEEKDAYS,
	type Condition,
	type ConditionKind,
	type RuleAct,
	type RuleAction,
	type RuleNotice
} from '#lib/rules.ts';

/**
 * Pizca (#711), what its text and a rule's tree (#710) share: which field each condition and each
 * action keeps, the keys each may have and of what kind, and what is left out when it is as usual.
 */

/** `minutesBefore` ↔ `minutes_before`: Pizca writes as Ruby does. */
export const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
export const camel = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** A name Pizca writes bare: `casa_suena`, `:lunes`, `medico`. */
export const IDENT = /^[a-z_][a-z0-9_]*$/;

export const KEYWORDS = new Set([
	'rule',
	'on',
	'if',
	'elsif',
	'else',
	'end',
	'do',
	'then',
	'not',
	'and',
	'ask',
	'supervised',
	'expand',
	'begin',
	'rescue',
	'retry',
	'true',
	'false',
	'nil'
]);

/** What a value may be: its kinds, and for a word from a list, the list. */
export interface KeyType {
	types: readonly ('string' | 'number' | 'boolean' | 'nil' | 'strings' | 'numbers' | 'hash')[];
	oneOf?: readonly string[];
	/** For a hash: its own keys. */
	keys?: Record<string, KeyType>;
}
const str: KeyType = { types: ['string'] };
const num: KeyType = { types: ['number'] };
const bool: KeyType = { types: ['boolean'] };
const strOrNil: KeyType = { types: ['string', 'nil'] };
const oneOf = (list: readonly string[]): KeyType => ({ types: ['string'], oneOf: list });

const WEATHER_KEYS: Record<string, KeyType> = {
	what: oneOf(WEATHERS),
	hours: num,
	// nil: each one's usual (WEATHER_THRESHOLD), as the AI may say it.
	threshold: { types: ['number', 'nil'] },
	where: oneOf(['casa', 'donde_este'])
};

/**
 * The field a condition keeps of its own: an object, its keys written in its call
 * (`tiempo(what: :lluvia, hours: 6, …)`), or one word of a list (`casa_suena(:musica)`).
 */
export const CONDITION_FIELD: Partial<
	Record<
		ConditionKind,
		{ field: keyof Condition } & ({ keys: Record<string, KeyType> } | { oneOf: readonly string[] })
	>
> = {
	tiempo: { field: 'weather', keys: WEATHER_KEYS },
	temperatura: {
		field: 'temperature',
		keys: { sensorId: strOrNil, name: strOrNil, below: bool, degrees: num }
	},
	franja: {
		field: 'window',
		keys: { from: strOrNil, to: strOrNil, days: { types: ['strings'], oneOf: WEEKDAYS } }
	},
	respuesta: {
		field: 'answer',
		keys: {
			name: str,
			compare: oneOf(['si', 'mas_de', 'menos_de', 'es']),
			value: { types: ['string', 'number', 'nil'] }
		}
	},
	placas: { field: 'solar', oneOf: SOLAR_CHECKS },
	casa_suena: { field: 'sounding', oneOf: SOUNDING }
};

/** What an action keeps of its own, its keys written in its call (`temporizador(minutes: 60, …)`). */
export const ACT_FIELD: Partial<
	Record<RuleAction, { field: keyof RuleAct; keys: Record<string, KeyType> }>
> = {
	deducir: { field: 'deduce', keys: { text: str, days: num } },
	temporizador: { field: 'timer', keys: { minutes: num, label: str } },
	enchufe: {
		field: 'plug',
		keys: {
			// The AI knows a plug by its name: its id, found from it.
			plugId: strOrNil,
			name: str,
			on: bool,
			minutes: { types: ['number', 'nil'] },
			pause: { types: ['boolean', 'nil'] }
		}
	},
	// Other rules by their numbers (#741): the tree keeps how they read too.
	pausar_reglas: { field: 'rules', keys: { ids: { types: ['numbers'] } } },
	reanudar_reglas: { field: 'rules', keys: { ids: { types: ['numbers'] } } },
	gasto: {
		field: 'expense',
		// In euros, as said: the tree keeps cents (`total`).
		keys: { amount: num, store: str, category: oneOf(EXPENSE_CATEGORIES) }
	}
};

export const NOTICE_KEYS: Record<keyof RuleNotice, KeyType> = {
	to: oneOf(['yo', 'casa', 'personas']),
	userIds: { types: ['strings'] },
	names: { types: ['strings'] },
	text: str,
	level: oneOf(['normal', 'urgente'])
};
/** A notice as usual: what is not so, written. */
export const NOTICE_DEFAULT: RuleNotice = {
	to: 'yo',
	userIds: [],
	names: [],
	text: '',
	level: 'normal'
};

export const TRIGGER_KEYS: Record<string, KeyType> = {
	minutesBefore: num,
	time: strOrNil,
	day: strOrNil,
	weather: { types: ['hash', 'nil'], keys: WEATHER_KEYS },
	minutesAfter: num,
	plug: oneOf(PLUG_MOMENTS),
	place: oneOf(PLACE_MOMENTS)
};
/** A trigger's as usual, left out. */
export const TRIGGER_DEFAULT = { minutesBefore: 0, time: null };

/** Keys whose words Pizca writes as symbols: `to: :casa`, `days: [:lunes]`. */
export const SYMBOL_KEYS = new Set([
	'to',
	'level',
	'what',
	'where',
	'compare',
	'plug',
	'place',
	'days',
	'category'
]);

export { ACTIONS, ASK_RETURNS, CONDITIONS, TRIGGERS };

/**
 * Pizca is written in English, as programming languages are; a rule's tree keeps its own names.
 * Each name, the tree's → Pizca's; what is said in it (a notice, a place, a sentence) stays as said.
 */
const both = <K extends string>(names: Record<K, string>) => ({
	out: names as Record<string, string>,
	in: Object.fromEntries(Object.entries(names).map(([k, v]) => [v, k])) as Record<string, string>
});

export const TRIGGER_NAMES = both<(typeof TRIGGERS)[number]>({
	agenda: 'event_starts',
	nevera: 'fridge',
	recuerdo: 'memory',
	dicho: 'heard',
	viaje_empieza: 'trip_starts',
	viaje_acaba: 'trip_ends',
	cada_dia: 'daily',
	tiempo: 'weather',
	toma_sin_marcar: 'dose_missed',
	compra: 'purchase',
	enchufe: 'plug',
	en_fecha: 'on_date',
	lugar: 'place',
	cita_hecha: 'event_done',
	anochecer: 'sunset'
});

export const CONDITION_NAMES = both<ConditionKind>({
	de_viaje: 'traveling',
	recuerdo: 'remembers',
	nevera: 'fridge_has',
	agenda_hoy: 'agenda_today',
	tiempo: 'weather',
	placas: 'solar',
	temperatura: 'temperature',
	casa_suena: 'home_playing',
	en_lugar: 'at_place',
	franja: 'time_window',
	de_noche: 'night',
	respuesta: 'answer'
});

export const ACTION_NAMES = both<RuleAction>({
	avisar: 'notify',
	deducir: 'deduce',
	temporizador: 'timer',
	enchufe: 'switch_plug',
	gasto: 'propose_expense',
	musica: 'music_home',
	pausar_reglas: 'pause_rules',
	reanudar_reglas: 'resume_rules'
});

/** A trigger's keys named otherwise in Pizca: `cycle: :ends`, `moment: :arrive`. */
export const TRIGGER_KEY_NAMES = both({ plug: 'cycle', place: 'moment' });

/** The words of each key's list, by the key (and a condition's own word, by its field). */
export const VALUE_NAMES: Record<string, ReturnType<typeof both>> = {
	to: both({ yo: 'me', casa: 'home', personas: 'people' }),
	level: both({ normal: 'normal', urgente: 'urgent' }),
	what: both({ lluvia: 'rain', helada: 'frost', calor: 'heat', viento: 'wind', nieve: 'snow' }),
	where: both({ casa: 'home', donde_este: 'where_they_are' }),
	compare: both({ si: 'yes', mas_de: 'more_than', menos_de: 'less_than', es: 'is' }),
	plug: both({ empieza: 'starts', termina: 'ends' }),
	place: both({ llega: 'arrive', sale: 'leave' }),
	days: both({
		lunes: 'monday',
		martes: 'tuesday',
		miercoles: 'wednesday',
		jueves: 'thursday',
		viernes: 'friday',
		sabado: 'saturday',
		domingo: 'sunday'
	}),
	returns: both({ si_no: 'yes_no', numero: 'number', opcion: 'choice' }),
	// What a `rescue` attends to (#711, phase 4), and what if its own steps fail.
	errors: both({
		ia_falla: 'ai_failed',
		sin_saber: 'unknown',
		desconectado: 'offline',
		no_deja: 'refused'
	}),
	onFailure: both({ parar: 'stop', seguir: 'continue' }),
	solar: both({
		sobra_sol: 'surplus_today',
		bateria_no_llega: 'battery_short',
		poco_sol_manana: 'low_sun_tomorrow'
	}),
	sounding: both({ cualquiera: 'any', musica: 'music', tele: 'tv' }),
	category: both({
		Supermercado: 'groceries',
		Restaurantes: 'restaurants',
		Gasolina: 'fuel',
		Coche: 'car',
		Casa: 'home',
		Facturas: 'bills',
		Seguros: 'insurance',
		Suscripciones: 'subscriptions',
		'Farmacia y salud': 'health',
		Ropa: 'clothes',
		Ocio: 'leisure',
		Niños: 'kids',
		Viajes: 'travel',
		Mascotas: 'pets',
		Otros: 'other'
	})
};

/** A value of `key` as Pizca writes it, and back. */
export const valueOut = (key: string, v: string) => VALUE_NAMES[key]?.out[v] ?? v;
export const valueIn = (key: string, v: string) => VALUE_NAMES[key]?.in[v] ?? v;
/** The words a key may have, as Pizca writes them: `:me, :home, :people`. */
export const wordsOut = (key: string, list: readonly string[]) =>
	list.map((v) => `:${valueOut(key, v)}`).join(', ');
