import { doOrder } from '#lib/server/pizca-seilide.ts';
import { listSources } from '#lib/server/sources/store.ts';
import { sourceHost, type SourceDef } from '#lib/pizca/source.ts';
import { musicSourceOf } from '../music-source.ts';
import { tickOffBought } from '#lib/server/expenses/bought-list.ts';
import { STATIONS, COUNTRIES } from 'comun/radio.ts';
import { parseRecipe } from 'comun/recipe.ts';
import { distanceText, type LngLat, type Place } from 'comun/road.ts';
import { durationText } from 'comun/road-eta.ts';
import { inTown, splitPlace } from './travel.ts';
import { isPoiKind, POI_KINDS, type FoundPlace } from 'comun/road/pois.ts';
import { AHEAD_UP_TO_METRES } from 'comun/road-guide.ts';
import { MAX_SNOOZE_MIN, SNOOZE_MIN, isAlarmPlace, type AlarmPlace } from 'comun/alarms.ts';
import { EXPENSE_CATEGORIES, euros, isCategory, type ExpenseLine } from 'comun/expenses.ts';
import { INCOME_CATEGORIES, isIncomeCategory, parseIncomeInput } from 'comun/income.ts';
import { isUntilWord, UNTIL_WORDS, untilDay, untilText } from 'comun/fridge.ts';
import { fold } from 'comun/music.ts';
import {
	endsAsking,
	MAX_STOP_LATER_MIN,
	MAX_TIMER_SEC,
	SAID_NO_CREDIT,
	type VoiceAction,
	type VoiceOption,
	type VoiceReply,
	type VoiceTarget
} from 'comun/voice.ts';
import type {
	HouseHandResult,
	HouseVoiceOrder,
	VoiceRoom,
	VoiceTiming
} from 'comun/house-voice.ts';
import {
	addItems,
	addNote,
	tickOffByName,
	toBuy,
	today,
	type Kitchen
} from '#lib/server/fridge.ts';
import { addExpense, favoriteExpenses } from '#lib/server/expenses/expenses.ts';
import { addIncome } from '#lib/server/expenses/income.ts';
import { getRecipe, importRecipe, listRecipes } from '#lib/server/recipes/import.ts';
import {
	isFavouritePage,
	listRecipeSites,
	refreshStale,
	searchRecipeSites
} from '#lib/server/recipes/sites.ts';
import { personOf } from '#lib/server/agenda/agenda.ts';
import {
	addEventByVoice,
	agendaByVoice,
	changeAlarmByVoice,
	daySoFarByVoice,
	noteOnEventByVoice,
	setAlarmByVoice
} from '#lib/server/agenda/voice.ts';
import {
	cancelTimers,
	cancelTimersAt,
	describeHouseTimers,
	describeAlarms,
	describeTimersOf,
	startTimer,
	startTimerAt
} from '#lib/server/alarms/alarms.ts';
import { tellHouse } from '#lib/server/house.ts';
import { orsFor } from '#lib/server/road/ors.ts';
import { listSavedPlaces, listSavedRoutes } from '#lib/server/trips/places.ts';
import { plannedTripsByVoice } from '#lib/server/trips/voice.ts';
import { asksForRoute, findByName } from 'comun/saved-places.ts';
import { familyPlace, openRouterKey } from '#lib/server/family-settings.ts';
import { chatWithTools, type Tool, type ToolChatMessage } from '#lib/server/openrouter.ts';
import { creditProblem } from '#lib/server/ai-block.ts';
import { inQuietHours, quietCheck } from './quiet-check.ts';
import { locationCheck } from './location-check.ts';
import { sharing } from '../trips/share.ts';
import {
	afterOrder,
	assumedNote,
	countHits,
	learnFrom,
	recallLearned,
	sharesWords
} from './learned.ts';
import { FALLBACK_VOICE_MODEL, personVoiceStyle, voiceSettings } from './settings.ts';
import { assistantNameOf, satelliteVoiceOf } from './satellite-voice.ts';
import { converse, CONVERSE_SENTENCES } from './converse.ts';
import { voiceFellBack } from './alarm.ts';
import { leakedCalls, onlyUsedTag, USED_TAG, withoutTags } from './leaked-calls.ts';
import { searchWeb, WEB_TOOL, webSearchTool } from './web-search.ts';
import { startingTools } from './slow.ts';
import { NEWS_TOOL, newsAnswer, newsTool, pickNews } from './news.ts';
import {
	pauseByVoice,
	plugPauseTool,
	plugSkipTool,
	plugsForVoice,
	plugSwitchTool,
	skipByVoice,
	switchByVoice
} from '#lib/server/plugs/voice.ts';
import {
	deviceEnrolTool,
	deviceManageTool,
	enrolByVoice,
	lockByVoice,
	manageByVoice,
	plugsLockTool
} from '#lib/server/plugs/setup.ts';
import { companionAway, companionOn } from '#lib/server/companion.ts';
import { calls } from '#lib/server/calls.ts';
import type { Callable } from '#lib/calls.ts';
import type { PlugView } from '#lib/plugs.ts';
import { forecast, placeName } from 'comun/weather.ts';
import { homeWeather } from './home-weather.ts';
import { rememberPrefix } from './warm.ts';
import { findWeatherPlace } from '#lib/server/places.ts';
import {
	describeMemories,
	forget,
	MAX_MEMORY,
	recallMemories,
	remember
} from '#lib/server/memory.ts';
import { addSaidNote, describeNotes } from '#lib/server/notes.ts';
import { MAX_NOTE_TEXT } from '#lib/notes.ts';
import { familyPeople } from '#lib/server/agenda/agenda.ts';
import { leaveMessage, MAX_MESSAGE } from '#lib/server/inbox.ts';
import { ruleEvent } from '#lib/server/rule-events.ts';
import { HEARD_MIN_CHARS } from '#lib/server/learn.ts';
import { keepHeard } from '#lib/server/heard.ts';
import {
	deleteRule,
	setRulePaused,
	describeErrands,
	listRules,
	moveErrand,
	saveRule,
	sameName,
	translateRule
} from '#lib/server/rules.ts';
import { doseText, sameDoseTime } from 'comun/medication.ts';
import { languagesOf } from '#lib/server/satellites.ts';
import { offerSaidRule } from '#lib/server/plugs/satellite-rules.ts';
import { closeSessionsByVoice, closeSessionsTool } from '#lib/server/voice/close-sessions.ts';
import {
	isSatelliteLanguage,
	languageLine,
	saidIn,
	withAnswerLanguage,
	type AnswerLanguage,
	type SatelliteLanguage
} from '#lib/satellite-language.ts';
import { dosesFor, listMedication, markDose } from '#lib/server/medication.ts';
import { MAX_RULE, ruleSaid } from '#lib/rules.ts';
import { localDay, localTime } from 'comun/agenda.ts';

/**
 * Voice commands (#33), the family's brain since #253: what was said in the house, to a model with
 * the actions as tools, and said back in a sentence to be read aloud. The family's own (the fridge,
 * the recipes, the expenses, the agenda and the alarms, the web) are done here;
 * the house's (its music and speakers, its videos, what each one watched, its satellites' timers…),
 * asked of the house (`HOUSE_TOOLS`, its /api/v1/voz), which sent the order with what only it knows
 * (comun/house-voice.ts).
 */

/**
 * Turns with the model before giving up: a search, an action and the answer are three; an episode
 * by its series and season, five.
 */
const MAX_ROUNDS = 7;
/**
 * Tools whose result tells the model nothing new when they do what they were asked (they leave
 * the device something to do). They take the answer too (`say`): with only these, it is read
 * without a second turn with the model (about a second less). Asked in the instructions instead,
 * the model wrote it only sometimes.
 */
const ONE_ROUND = new Set([
	'set_timer',
	'prepare_timer',
	'cancel_timer',
	'kitchen_mode',
	'control',
	'stop_later',
	'take_photo',
	'stop_navigation',
	'recipe_step',
	'end_recipe',
	'remember',
	'forget_memory',
	'take_note',
	'call_person',
	'call_phone'
]);
/** An order that already kept or forgot something itself: nothing more to learn from it (#331). */
const ASKED_TO_KEEP = new Set([
	'remember',
	'forget_memory',
	'take_note',
	'note_on_event',
	'create_rule',
	'delete_rule',
	'pause_rule',
	'resume_rule',
	'do_now',
	'move_errand',
	'leave_message'
]);
const SAY = {
	type: 'string',
	description:
		'La frase de respuesta, que se lee en voz alta si sale bien, p. ej. «Pongo un temporizador de un minuto».'
};

/** Whatever happens, the model is told in words: it explains it better than an error code. */
type ToolResult = string;

/** What the tools collect for the answer, as they run. */
interface Outcome {
	actions: VoiceAction[];
	options: VoiceOption[];
	/** `ask` was called: the answer is the question, and nothing more is done. */
	asked: string | null;
	/** Done here, by the server, as an action for the device would be: a satellite's timer (#241). */
	done: number;
	/** What was learned there that it went by (`used_learned`), not asking (learned.ts). */
	usedLearned: number[];
}

/** A speaker of the house (Snapcast), by its name: only there (#223). */
type Room = VoiceRoom;

/** Their names, but those of the other places: «here», «house», and for videos «salon» (the TV). */
const roomNames = (rooms: Room[], taken: string[]) =>
	[...new Set(rooms.map((r) => r.name))].filter((n) => !taken.includes(fold(n)));

const targets = (house: boolean, rooms: Room[]): string[] =>
	house
		? ['here', 'house', ...roomNames(rooms, ['here', 'house'])]
		: (['here'] satisfies VoiceTarget[]);

const ROOMS =
	' O el nombre de un altavoz de la casa: solo ahí, y los demás callan (p. ej. «en el dormitorio»).';

function tools(house: boolean, rooms: Room[], salon: boolean, clipMinutes: number): Tool[] {
	const where = {
		type: 'string',
		enum: targets(house, rooms),
		description: house
			? `«here»: el dispositivo desde el que se habla (por defecto). «house»: toda la casa (Snapcast).${rooms.length ? ROOMS : ''}`
			: '«here»: el dispositivo desde el que se habla.'
	};
	const fn = (name: string, description: string, properties: object, required: string[]) =>
		({
			type: 'function',
			function: {
				name,
				description,
				parameters: {
					type: 'object',
					properties: ONE_ROUND.has(name) ? { ...properties, say: SAY } : properties,
					required: ONE_ROUND.has(name) ? [...required, 'say'] : required,
					additionalProperties: false
				}
			}
		}) satisfies Tool;
	return [
		fn(
			'search_music',
			'Busca en la música por palabras, sin importar acentos ni mayúsculas: artistas, álbumes, listas y canciones. Para lo que no esté en la biblioteca de las instrucciones, o para encontrar una canción. Si no hay nada con todas las palabras, da lo que más se parece por cómo suena: si una de esas encaja con lo que pidió, ponla sin volver a buscar.',
			{ query: { type: 'string', description: 'Palabras del artista, álbum, lista o canción.' } },
			['query']
		),
		fn(
			'play_music',
			'Pone música, en lugar de lo que sonara en ese sitio.',
			{
				kind: { type: 'string', enum: ['artist', 'album', 'playlist', 'track'] },
				id: {
					type: 'string',
					description:
						'El id del álbum, la lista o la canción (el número); para un artista, su nombre tal como aparece.'
				},
				where,
				shuffle: {
					type: 'boolean',
					description: 'En orden aleatorio. Por defecto, sí para un artista y no para lo demás.'
				}
			},
			['kind', 'id', 'where']
		),
		fn(
			'play_radio',
			'Pone una emisora de radio de la lista de las instrucciones.',
			{ id: { type: 'string', description: 'El id de la emisora.' }, where },
			['id', 'where']
		),
		fn(
			'control',
			'Pausa, sigue, pasa a la siguiente o la anterior, o para lo que suena en un sitio.',
			{
				action: {
					type: 'string',
					enum: ['pause', 'resume', 'next', 'previous', 'stop', 'stopAfterTrack'],
					description:
						'«stopAfterTrack»: para al acabar la canción que suena («cuando acabe esta»).'
				},
				where
			},
			['action', 'where']
		),
		fn(
			'stop_later',
			'Para la música dentro de unos minutos («apaga la música en media hora», «para dentro de una hora»), al acabar la canción que suene entonces. 0 quita lo puesto.',
			{
				minutes: { type: 'number', description: `De 0 a ${MAX_STOP_LATER_MIN}.` },
				where
			},
			['minutes', 'where']
		),
		...(house
			? [
					fn(
						'set_volume',
						'Cambia el volumen de toda la casa (Snapcast). El del dispositivo se cambia con sus botones.',
						{
							change: { type: 'string', enum: ['up', 'down', 'set'] },
							value: { type: 'number', description: 'De 0 a 100, solo con «set».' }
						},
						['change']
					)
				]
			: []),
		fn(
			'get_weather',
			'El tiempo: ahora, los próximos siete días, y hoy y mañana por horas. Sin «place», donde está la casa (en el coche, donde está).',
			{
				place: {
					type: 'string',
					description:
						'Otro pueblo o ciudad, o uno de sus sitios guardados en Viajes por su nombre, si lo dice: «Toledo», «Benidorm», «la casa del pueblo». Vacío: aquí.'
				}
			},
			[]
		),
		fn(
			'navigate_to',
			'Modo carretera: traza la ruta en coche desde donde está hasta un sitio, en el mapa, con los pasos y su voz. «Llévame a…», «vamos a…», «¿cómo llego a…?». También sus sitios y rutas guardados, por su nombre: «llévame a casa», «la ruta del trabajo».',
			{
				destination: {
					type: 'string',
					description:
						'El sitio, como se diría a un navegador: «Plaza de Zocodover, Toledo», «Calle Mayor 5, Madrid». Uno de sus sitios o rutas guardados, tal cual lo dice: «casa», «ruta del trabajo».'
				}
			},
			['destination']
		),
		fn(
			'add_stop',
			'Modo carretera: una parada en el camino a donde va, que sigue siendo su destino; el mapa recalcula la ruta pasando por ella. «Para en…», «añade una parada en…», «de camino, pasa por…». «Vamos a…» o «llévame a…» no es una parada: es navigate_to, un destino nuevo.',
			{
				place: {
					type: 'string',
					description:
						'Dónde parar, como se diría a un navegador: «Totana», «Lorca, Murcia». Uno de sus sitios guardados, tal cual lo dice: «casa de los abuelos».'
				},
				reason: {
					type: 'string',
					description:
						'Para qué, si lo dice, corto y como iría tras «para»: «comprar pan casero», «comer». Vacío si no lo dice.'
				}
			},
			['place']
		),
		fn(
			'find_places',
			'Modo carretera: busca sitios de un tipo en un pueblo, una ciudad o donde está: «busca una panadería en Totana», «¿hay una farmacia por aquí?», «una gasolinera en Lorca». Para elegir uno y parar o ir allí.',
			{
				what: {
					type: 'string',
					enum: Object.keys(POI_KINDS),
					description: 'Qué tipo de sitio; el más parecido a lo que dice.'
				},
				place: {
					type: 'string',
					description: 'Dónde: «Totana», «Lorca, Murcia». Vacío: cerca de donde está.'
				}
			},
			['what']
		),
		fn(
			'find_on_route',
			'Modo carretera: busca sitios de un tipo junto a la ruta que lleva, por delante, el primero al que llega primero: «para en la próxima gasolinera», «un sitio para comer de camino», «¿hay un cajero en la ruta?». Para parar en uno.',
			{
				what: {
					type: 'string',
					enum: Object.keys(POI_KINDS),
					description: 'Qué tipo de sitio; el más parecido a lo que dice.'
				},
				within_km: {
					type: 'number',
					description: `En cuántos km por delante, si lo dice («en los próximos 20 km»), hasta ${AHEAD_UP_TO_METRES / 1000}. Sin él, ${ON_ROUTE_KM}.`
				}
			},
			['what']
		),
		fn(
			'remove_stop',
			'Modo carretera: quita una parada de la ruta (o todas), sin cambiar el destino. «Quita la parada de…», «ya no paramos en…», «sin paradas».',
			{
				stop: {
					type: 'string',
					description: 'La parada, por su nombre, como sale en la ruta. Vacío: todas.'
				}
			},
			[]
		),
		fn(
			'travel_time',
			'Cuánto se tarda en coche y cuántos km hay hasta un sitio, por openrouteservice: «¿cuánto tardo a Murcia?», «¿cuántos km hay de aquí a Granada?», «¿a qué hora llego al restaurante El Extremeño, en Sangonera la Seca, si salgo a las 5?». Desde donde está (en el coche, su GPS; si no, la casa de la familia) o desde el sitio que diga. Solo contesta: no traza la ruta (para ir, en el coche, navigate_to). Nunca lo busques en internet.',
			{
				to: {
					type: 'string',
					description:
						'Adónde: el sitio, una coma y su pueblo o ciudad si lo dice, siempre con la coma: «El Extremeño, Sangonera la Seca, Murcia»; un pueblo solo, sin más: «Granada». Uno de sus sitios guardados, tal cual lo dice: «casa de los abuelos».'
				},
				from: {
					type: 'string',
					description: 'Desde dónde, si lo dice («de Lorca a Murcia»). Vacío: desde donde está.'
				},
				leave_at: {
					type: 'string',
					description:
						'A qué hora sale, HH:MM en 24 horas, si lo dice («si salgo a las 5» por la tarde: 17:00). Vacío: ahora.'
				}
			},
			['to']
		),
		fn(
			'where_am_i',
			'Modo carretera: la dirección de donde está ahora, por su GPS. «¿Dónde estoy?», «¿por dónde vamos?».',
			{},
			[]
		),
		fn(
			'take_photo',
			'Modo carretera: hace una foto con la cámara de la tablet, hacia la carretera, y la guarda con dónde y cuándo. «Haz una foto», «foto», «guarda esto».',
			{},
			[]
		),
		fn(
			'stop_navigation',
			'Modo carretera: quita la ruta que hay. «Quita la ruta», «ya no hace falta», «cancela la navegación».',
			{},
			[]
		),
		fn(
			'send_clip',
			`Manda a Langua (su app de idiomas) el audio de los últimos minutos del capítulo o la película que está viendo, con lo que se dice (los subtítulos). No sirve para la radio ni los canales en directo, ni para la música.`,
			{
				minutes: {
					type: 'number',
					description: `Cuántos minutos hacia atrás, hasta ${clipMinutes}; 0.5 son 30 segundos.`
				},
				language: {
					type: 'string',
					description:
						'El idioma del audio, ISO 639-2 («eng», «spa»…), solo si lo pide; si no, el de sus ajustes.'
				}
			},
			['minutes']
		),
		fn(
			'search_video',
			'Busca series y películas por el título (también el original de las películas). Da sus ids y si cada película está vista o a medias. Busca por cómo suena: el reconocimiento de voz escribe mal los nombres.',
			{ query: { type: 'string', description: 'El título, o parte, p. ej. «friends».' } },
			['query']
		),
		fn(
			'series_episodes',
			'Las temporadas de una serie, con cuántos capítulos tiene cada una y cuántos ha visto; con «season», los capítulos de esa temporada, con sus ids y si los ha visto o los tiene a medias.',
			{
				series_id: { type: 'integer', description: 'De «search_video».' },
				season: { type: 'integer' }
			},
			['series_id']
		),
		fn(
			'play_video',
			`Pone un capítulo o una película. El id sale de «search_video», «series_episodes» o las herramientas de lo visto («[episodio 12]», «[película 3]»). ${salon ? 'Los capítulos, aquí (en el navegador del dispositivo) o en el salón (la tele); las películas, solo en el salón.' : 'Solo capítulos, aquí (en el navegador del dispositivo): no hay salón.'}`,
			{
				kind: { type: 'string', enum: ['episode', 'film'] },
				id: { type: 'integer' },
				start_minute: {
					type: 'number',
					description: 'Desde qué minuto; 0 es desde el principio. Sin él, sigue donde lo dejó.'
				},
				where: {
					type: 'string',
					enum: [
						'here',
						...(salon ? ['salon'] : []),
						...(house ? ['house', ...roomNames(rooms, ['here', 'house', 'salon'])] : [])
					],
					description: `«here»: el dispositivo desde el que se habla. ${salon ? '«salon»: la tele del salón. ' : ''}${house ? `Solo el audio de un capítulo, sin imagen (para oírlo o dormirse con él): «house», toda la casa (Snapcast).${rooms.length ? ROOMS : ''}` : ''}`
				}
			},
			['kind', 'id', 'where']
		),
		fn(
			'add_to_shopping_list',
			'Añade cosas a la lista de la compra de la casa (la de la nevera, que ven todos). «Añade leche y pan», «apunta huevos», «que no se nos olvide el detergente». A los demás les llega un aviso.',
			{
				items: {
					type: 'array',
					items: { type: 'string' },
					description: 'Cada cosa por separado, corta y en minúscula: ["leche", "pan"].'
				}
			},
			['items']
		),
		fn(
			'shopping_list',
			'Lo que queda por comprar en la lista de la compra de la casa. «¿Qué hay en la lista?», «¿qué falta por comprar?».',
			{},
			[]
		),
		fn(
			'tick_off_shopping',
			'Tacha algo de la lista de la compra: ya comprado, o ya no hace falta. «Ya tengo la leche», «quita el pan de la lista».',
			{ item: { type: 'string', description: 'Lo que se tacha, como está en la lista.' } },
			['item']
		),
		fn(
			'add_expense',
			'Apunta un gasto en los gastos de la casa (#194), que ven todos los adultos. «He gastado 40 euros en gasolina», «apunta 12,50 de la farmacia», «la cena ha sido 63 euros». Uno de sus favoritos, por su nombre: «apunta el café de siempre», «lo del súper de siempre, hoy 54 euros».',
			{
				favorite: {
					type: 'string',
					description:
						'Si es uno de los favoritos («de siempre», «como siempre»): su nombre, como lo dice («café»). Con él, «what» y «category» sobran, y «amount» solo si dice otro importe.'
				},
				amount: { type: 'number', description: 'Lo gastado, en euros: 12.5.' },
				what: {
					type: 'string',
					description:
						'Dónde o en qué, corto y con mayúscula, como se apuntaría: «Gasolina», «Farmacia», «Cena».'
				},
				category: {
					type: 'string',
					enum: [...EXPENSE_CATEGORIES],
					description: 'La categoría que mejor le va; Restaurantes es también bares y cafeterías.'
				}
			},
			[]
		),
		fn(
			'add_income',
			'Apunta un ingreso en Dinero (#384), lo que entra en casa, que ven todos los adultos. «Apunta un ingreso de 800 euros de la cosecha», «hoy me han pagado 1.200 de la nómina», «Hacienda me ha devuelto 230 euros». No es un gasto: lo que se cobra, no lo que se paga.',
			{
				amount: { type: 'number', description: 'Lo cobrado, en euros: 800.' },
				what: {
					type: 'string',
					description:
						'Qué fue, corto y con mayúscula, como se apuntaría: «Cosecha», «Nómina», «Devolución de Hacienda».'
				},
				category: {
					type: 'string',
					enum: [...INCOME_CATEGORIES],
					description: 'La categoría que mejor le va.'
				}
			},
			['amount', 'what']
		),
		fn(
			'add_event',
			'Apunta algo en la agenda de la casa (#200), que ven todos; lo de hoy sale en la nevera y en la tele. «Apunta el dentista de Lucía el jueves a las cinco», «el cumpleaños de Pablo es el 3 de marzo», «inglés los martes y jueves a las seis».',
			{
				title: {
					type: 'string',
					description: 'Qué es, corto y con mayúscula: «Dentista», «Cumpleaños de Pablo», «Inglés».'
				},
				day: {
					type: 'string',
					description: 'El día, YYYY-MM-DD, calculado desde hoy; si se repite, el primero.'
				},
				time: {
					type: 'string',
					description:
						'La hora, HH:MM en 24 horas («a las cinco» de la tarde: 17:00). Sin ella, todo el día.'
				},
				people: {
					type: 'array',
					items: { type: 'string' },
					description: 'Para quién es, por su nombre, si lo dicen; también los peques.'
				},
				repeat: {
					type: 'string',
					enum: ['no', 'semana', 'mes', 'año'],
					description: 'Si se repite: cada semana, cada mes o cada año (los cumpleaños).'
				},
				weekdays: {
					type: 'array',
					items: { type: 'integer' },
					description: 'Con «semana», qué días: 0 lunes … 6 domingo.'
				},
				remind: {
					type: 'string',
					enum: ['no', 'hora', 'dia'],
					description: 'Aviso al móvil, solo si lo piden: una hora antes, o el día antes.'
				}
			},
			['title', 'day']
		),
		fn(
			'agenda',
			'Lo que hay apuntado en la agenda de la casa, día a día: «¿qué tenemos mañana?», «¿qué hay esta semana?», «¿cuándo es el dentista?». Cada cita dice su aviso: una hora antes, el día antes (la víspera a las 20:00) o sin aviso. Los viajes, mejor con planned_trips.',
			{
				from: { type: 'string', description: 'El primer día, YYYY-MM-DD.' },
				to: {
					type: 'string',
					description: 'El último día, YYYY-MM-DD; como mucho, 31 días después.'
				}
			},
			['from']
		),
		fn(
			'day_so_far',
			'Lo que ha pasado hoy en la agenda y aún no se ha preguntado (#734): úsala cuando alguien llega o vuelve a casa («ya he vuelto», «ya estoy en casa», «hola, ya estoy aquí»), sin preguntar. Cada cita se da una sola vez: lo que devuelve, pregúntalo ahora o nunca. Si no hay nada, saluda corto.',
			{},
			[]
		),
		fn(
			'note_on_event',
			'Añade a las notas de una cita de la agenda lo que cuenta de ella, cuando acepta apuntarlo («sí, apunta que me ha mandado análisis»), con el número que dio day_so_far. Lo apuntado, corto y claro, en tercera persona o como lo diría una nota: «Le han mandado análisis de sangre».',
			{
				event: { type: 'integer', description: 'El número de la cita, el de day_so_far.' },
				text: { type: 'string', description: 'Lo que se apunta.' }
			},
			['event', 'text']
		),
		fn(
			'add_fridge_note',
			'Pega un post-it en la nevera de la casa, para que lo vean los demás (también en la tele del salón; les llega un aviso). «Deja un post-it: llamar al fontanero», «avisa a todos de que la cena está en el horno». Para cosas que comprar, add_to_shopping_list.',
			{
				text: {
					type: 'string',
					description: 'Lo que dice el post-it, corto y como lo diría la persona.'
				},
				until: {
					type: 'string',
					enum: [...UNTIL_WORDS],
					description:
						'Hasta cuándo se queda puesto, si lo dice («hasta el viernes»). Sin él, hasta que alguien lo quite.'
				}
			},
			['text']
		),
		fn(
			'set_timer',
			'Pone un temporizador en el dispositivo desde el que se habla: al acabar suena hasta que lo paren. Uno con el mismo nombre empieza de nuevo con el tiempo nuevo.',
			{
				minutes: {
					type: 'number',
					description: 'Cuántos minutos; 0.5 son 30 segundos, 90 es hora y media.'
				},
				label: {
					type: 'string',
					description:
						'Para qué es, corto y como lo diría: «la pasta», «el horno». Vacío si no lo dice, aunque ya haya otro del mismo tiempo: se llamará por su tiempo, «5 minutos», o «5 minutos (2)». El nombre de uno de la lista solo para volver a empezar ese.'
				}
			},
			['minutes']
		),
		fn(
			'prepare_timer',
			'Deja preparado un temporizador que arrancará cuando pase algo que dirá luego («cuando hierva», «cuando esté hecho el sofrito»). No arranca ahora: sale en la lista de temporizadores como preparado.',
			{
				minutes: { type: 'number', description: 'Cuántos minutos durará cuando arranque.' },
				label: {
					type: 'string',
					description:
						'Para qué es, corto: «la pasta», «el arroz». Si no lo dice, lo que se va a cocinar.'
				},
				trigger: {
					type: 'string',
					description:
						'Lo que espera, para completar «arranca cuando…»: «hierva el agua», «esté hecho el sofrito».'
				}
			},
			['minutes', 'label', 'trigger']
		),
		fn(
			'kitchen_mode',
			'Abre o cierra la Vista (antes «modo cocina») en el dispositivo desde el que se habla: la pantalla de casa a pantalla completa, con lo de hoy, la receta, la música y los temporizadores, y la pantalla no se apaga.',
			{ on: { type: 'boolean' } },
			['on']
		),
		fn(
			'cancel_timer',
			'Quita un temporizador de este dispositivo por su nombre, o todos: en marcha, preparados o el que está sonando. También uno de los de toda la casa (los que dicen «de toda la casa»), con house_timer.',
			{
				label: {
					type: 'string',
					description: 'El nombre de la lista de temporizadores; vacío: todos.'
				},
				house_timer: {
					type: 'boolean',
					description:
						'true si es uno de los temporizadores «de toda la casa» (el de una regla, uno puesto en casa): se quita en toda la casa.'
				}
			},
			[]
		),
		fn(
			'set_alarm',
			'Pone una alarma a una hora: una vez («mañana a las 8», «recuérdame a las 12 que llame al restaurante») o los días que se repite («de lunes a viernes a las 7:30»). Es también la forma de recordarle algo a una hora que ha dicho: ponla sin preguntar, con lo que hay que hacer como nombre. Nunca te inventes la hora: si es para cuando pase algo («cuando vuelva del viaje», «cuando llegue», «cuando acabe…»), no es una alarma, es create_rule. Suena en toda la casa o, si se habla desde un satélite, donde contesta, con un «din-don» y su nombre, hasta que la paren; o, si pide despertarse con una canción («despiértame con…»), con esa canción y su disco, subiendo poco a poco («song» y «artist»). Con «briefing», al pararla dice los buenos días (hora, tiempo, agenda y titulares); sin canción ni din-don si solo pide eso («a las 7:05 cuéntame las noticias», «dame los buenos días a las 7»). Para «avísame en 10 minutos», set_timer.',
			{
				time: { type: 'string', description: 'HH:MM, en 24 horas: «07:30», «20:00».' },
				days: {
					type: 'array',
					items: { type: 'integer' },
					description:
						'Los días que se repite, 0 el lunes y 6 el domingo: todos los días [0,1,2,3,4,5,6], de lunes a viernes [0,1,2,3,4]. Vacío: una vez.'
				},
				day: {
					type: 'string',
					description:
						'Una vez: el día, AAAA-MM-DD. Vacío: hoy si aún no ha pasado esa hora, si no mañana.'
				},
				label: {
					type: 'string',
					description: 'Para qué, corto y que se entienda al oírlo: «levantarse», «la pastilla».'
				},
				for: {
					type: 'string',
					description:
						'Para quién, si lo dice: su nombre, o «casa». Vacío: de quien habla (desde un satélite, de la casa).'
				},
				song: {
					type: 'string',
					description:
						'Si pide despertarse con una canción: su título tal como se llama («Titles»), sin el artista ni el disco. Vacío: suena el «din-don».'
				},
				artist: {
					type: 'string',
					description: 'Con «song», el artista si lo dice («Vangelis»); vacío si no.'
				},
				briefing: {
					type: 'boolean',
					description:
						'true si pide los buenos días, las noticias o un resumen del día al despertar; false si no.'
				}
			},
			['time']
		),
		fn(
			'change_alarm',
			'Cambia una alarma de la lista por su número: quitarla («delete»); que no suene unos días sin quitarla («skip»: sin «from», solo la próxima vez, «hoy ya me he levantado», «mañana no»; con «from» y «to», esos días, «el jueves no», «del 1 al 15 de agosto no»); que vuelva a sonar un día que se saltaba («unskip», «al final mañana sí»); cambiarle la hora, los días o el nombre sin quitarla («edit», «cámbiala a las 6:30», «quítale el sábado»); pausarla, activarla, o pararla si está sonando; o posponer la que suena o acaba de sonar («snooze», «pospón», «cinco minutos más»): vuelve a sonar dentro de esos minutos, y los demás días sigue igual.',
			{
				id: { type: 'integer', description: 'El número de la alarma, de la lista.' },
				do: {
					type: 'string',
					enum: ['delete', 'skip', 'unskip', 'edit', 'pause', 'resume', 'stop', 'snooze']
				},
				from: {
					type: 'string',
					description:
						'Con «skip» o «unskip»: el primer día, AAAA-MM-DD. Obligatorio con «unskip»; sin él, «skip» se salta solo la próxima.'
				},
				to: {
					type: 'string',
					description: 'Con «skip» o «unskip»: el último día, AAAA-MM-DD. Vacío: solo «from».'
				},
				time: { type: 'string', description: 'Con «edit»: la hora nueva, HH:MM en 24 horas.' },
				days: {
					type: 'array',
					items: { type: 'integer' },
					description:
						'Con «edit»: todos los días que se repite ahora, 0 el lunes y 6 el domingo (quitarle el sábado a una de todos los días: [0,1,2,3,4,6]). Vacío: una vez.'
				},
				day: {
					type: 'string',
					description: 'Con «edit», si es de una vez: el día nuevo, AAAA-MM-DD.'
				},
				label: { type: 'string', description: 'Con «edit»: el nombre nuevo.' },
				minutes: {
					type: 'number',
					description: `Con «snooze»: dentro de cuántos minutos vuelve a sonar, hasta ${MAX_SNOOZE_MIN}. Sin él, ${SNOOZE_MIN}.`
				}
			},
			['id', 'do']
		),
		fn(
			'start_recipe',
			'Pone en este dispositivo la receta que se va a cocinar ahora, entera, en lugar de la que hubiera: se ve en la pantalla de la cocina y va con cada orden, con el paso por el que va.',
			{
				title: { type: 'string', description: 'El plato: «Espaguetis a la carbonara».' },
				servings: { type: 'integer', description: 'Para cuántas personas.' },
				ingredients: {
					type: 'array',
					items: { type: 'string' },
					description: 'Cada uno con su cantidad: «400 g de espaguetis».'
				},
				steps: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							text: {
								type: 'string',
								description:
									'Una o dos frases cortas, para oírlas: «Echa los espaguetis y remueve». Con temporizador, también lo que se hace mientras.'
							},
							timer_minutes: {
								type: 'number',
								description: 'Si el paso es esperar un tiempo: cuántos minutos.'
							},
							timer_label: {
								type: 'string',
								description: 'El nombre de ese temporizador, corto: «la pasta», «el horno».'
							},
							timer_trigger: {
								type: 'string',
								description:
									'Si el tiempo empieza con algo que hará o pasará luego, para completar «arranca cuando…»: «eches la pasta». Vacío si empieza con el paso.'
							}
						},
						required: ['text'],
						additionalProperties: false
					}
				},
				step: {
					type: 'integer',
					description:
						'Por qué paso va, desde 1. Solo al reescribir la receta a mitad (otro ingrediente, otras personas); si no, la primera.'
				}
			},
			['title', 'ingredients', 'steps']
		),
		fn(
			'cook_saved_recipe',
			'Pone en este dispositivo una receta del recetario de la casa, desde el primer paso, como «start_recipe».',
			{ id: { type: 'integer', description: 'El número de la receta en el recetario.' } },
			['id']
		),
		fn(
			'search_recipe_sites',
			'Busca recetas en las webs favoritas por las palabras de su dirección: devuelve título, web y dirección de cada una.',
			{
				query: { type: 'string', description: 'El plato: «macarrones gratinados».' },
				site: { type: 'integer', description: 'Solo en esa web (su número); sin él, en todas.' }
			},
			['query']
		),
		fn(
			'cook_from_web',
			'Guarda en el recetario una receta de una web favorita (una dirección de «search_recipe_sites») y la pone en este dispositivo, desde el primer paso. Tarda unos segundos.',
			{ url: { type: 'string', description: 'Su dirección, tal cual.' } },
			['url']
		),
		fn(
			'recipe_step',
			'Lleva la receta en marcha a un paso: el siguiente cuando ha hecho el de ahora, o el que diga («vuelve al anterior»).',
			{ step: { type: 'integer', description: 'El número del paso, desde 1.' } },
			['step']
		),
		fn('end_recipe', 'Quita la receta en marcha: ha terminado o ya no la quiere.', {}, []),
		fn(
			'ask',
			'Cuando no está claro qué se pide entre unas pocas opciones: pregunta, y cada opción es un botón. No se hace nada más.',
			{
				question: {
					type: 'string',
					description:
						'Corta, para leerla en voz alta, nombrando las opciones: se contesta de palabra, sin ver los botones.'
				},
				options: {
					type: 'array',
					maxItems: 4,
					items: {
						type: 'object',
						properties: {
							label: { type: 'string', description: 'Lo que pone el botón, corto.' },
							command: {
								type: 'string',
								description:
									'La orden completa que se manda al pulsarlo, p. ej. «Pon el álbum Deseo carnal aquí».'
							}
						},
						required: ['label', 'command'],
						additionalProperties: false
					}
				}
			},
			['question', 'options']
		)
	];
}

/**
 * How each order ends (`tool_choice: required`): the sentence to read aloud, and whether it waits
 * for an answer, said by the model rather than guessed from a «?» (a question first and then more
 * words, or none at all).
 */
const answerToolIn = (language: AnswerLanguage): Tool => ({
	type: 'function',
	function: {
		name: 'answer',
		description:
			'La respuesta final a la orden, que se lee en voz alta. Siempre la última, y sola: cuando ya sabes lo que han hecho las demás.',
		parameters: {
			type: 'object',
			properties: {
				text: {
					type: 'string',
					description: `Una sola frase corta, ${saidIn(language)}, sin listas, emojis, ids ni formato.`
				},
				expects_answer: {
					type: 'boolean',
					description:
						'Sí si esperas su respuesta para seguir: le preguntas algo (te falta un dato: «¿Media hora de qué?») o le ofreces hacer algo («¿Quieres que lo ponga?», «Si quieres uno, dime para qué y lo pongo»); así se le escucha sin que diga otra vez la palabra. No si solo cuentas o confirmas, sin nada que contestar.'
				}
			},
			required: ['text', 'expects_answer'],
			additionalProperties: false
		}
	}
});

/** Away from a satellite, or failing to read its own: Spanish, as everywhere else. */
const SPANISH = { heard: ['es'] as SatelliteLanguage[], answer: 'es' as AnswerLanguage };

/** The calls whose text is what is said, besides those with a `say`. */
const ANSWERS = new Set(['answer', 'ask', 'converse']);

/**
 * Said with the calls it goes with, when what it does is by something learned there: so a
 * correction after it rewrites it (learned.ts). Only with some learned in the order.
 */
const usedLearnedTool: Tool = {
	type: 'function',
	function: {
		name: 'used_learned',
		description:
			'Junto con lo que haces, en la misma vez: los números de lo aprendido aquí por lo que lo haces sin preguntar. Solo si con la orden viene lo aprendido, con sus números.',
		parameters: {
			type: 'object',
			properties: { ids: { type: 'array', items: { type: 'integer' } } },
			required: ['ids'],
			additionalProperties: false
		}
	}
};

/**
 * What the family asks it to remember (memory.ts): kept, forgotten, said. Not for children, and
 * on a satellite (no one known) only the house's.
 */
function memoryTools(satellite: boolean): Tool[] {
	const tool = (name: string, description: string, properties: object, required: string[]) =>
		({
			type: 'function',
			function: {
				name,
				description,
				parameters: {
					type: 'object',
					properties: ONE_ROUND.has(name) ? { ...properties, say: SAY } : properties,
					required: ONE_ROUND.has(name) ? [...required, 'say'] : required,
					additionalProperties: false
				}
			}
		}) satisfies Tool;
	return [
		tool(
			'remember',
			'Guarda algo que te piden recordar para contestarlo cuando lo pregunten («recuerda que la llave de repuesto está en la maceta», «apúntate que la talla de pie de Lucía es la 32»), también solo por unos días («hasta el viernes, el coche está en el taller»). No los avisos a una hora («recuérdame a las 12 que llame…»: set_alarm), ni la compra o las notas de la nevera. Si cambia algo ya guardado («ahora la llave está en el cajón»), olvida antes lo viejo con «forget_memory».',
			{
				text: {
					type: 'string',
					description: `Lo que hay que recordar, en una frase que se entienda sola, sin «yo» ni «mi» ni las fechas: «La llave de repuesto está en la maceta de la entrada». Hasta ${MAX_MEMORY} letras.`
				},
				from_day: {
					type: 'string',
					description:
						'Solo si vale a partir de un día («desde el lunes…»): ese día, AAAA-MM-DD, contando desde hoy.'
				},
				until_day: {
					type: 'string',
					description:
						'Solo si vale hasta un día («hasta el viernes», «esta semana», «mientras estoy de viaje del 5 al 12»): el último día, AAAA-MM-DD, contando desde hoy; luego se olvida solo.'
				},
				...(satellite
					? {}
					: {
							whose: {
								type: 'string',
								enum: ['me', 'house'],
								description:
									'«me»: solo de quien habla (nadie más lo ve), por defecto si es suyo («mi talla», «mi contraseña del wifi del trabajo»). «house»: de toda la casa, si es de todos o lo dice para todos («la llave de la casa»).'
							}
						})
			},
			satellite ? ['text'] : ['text', 'whose']
		),
		tool(
			'forget_memory',
			'Olvida algo guardado, por su número (de lo que te han pedido recordar, o de «list_memories»). También lo deducido por una regla cuando ya no vale («ya he recogido la ropa» olvida «Hay ropa tendida»).',
			{ id: { type: 'integer' } },
			['id']
		),
		tool(
			'take_note',
			'Guarda una nota que dicta para buscarla cuando la pida («toma nota: llamar al fontanero el lunes», «nota: idea para el huerto»). Es para quien pide expresamente una nota. No es para lo que debes tener en cuenta al contestar («recuerda…», «apúntate que…»): para eso, «remember».',
			{
				text: {
					type: 'string',
					description: `La nota, con sus palabras, sin «toma nota». Hasta ${MAX_NOTE_TEXT} letras.`
				}
			},
			['text']
		),
		tool(
			'find_notes',
			'Busca las notas que puede ver quien habla, las dictadas aquí y las grabadas en Seilide o en un paseo, solo cuando las pide («¿qué apunté ayer sobre el coche?», «léeme mis notas»). Devuelve las más recientes con su día.',
			{
				words: {
					type: 'string',
					description: 'Lo que debe poner la nota: una o dos palabras («coche»). Vacío, todas.'
				},
				from_day: { type: 'string', description: 'Desde qué día, AAAA-MM-DD, si lo dice.' },
				until_day: { type: 'string', description: 'Hasta qué día, AAAA-MM-DD, si lo dice.' }
			},
			[]
		),
		tool(
			'list_memories',
			'Todo lo que te han pedido recordar y puede ver quien habla, para «¿qué te he pedido que recuerdes?», o para buscar algo que no está en el mensaje.',
			{},
			[]
		)
	];
}

/** A message for someone of the family, in their «Buzón» and on their phone (inbox.ts, #331). */
/**
 * A question to think about, handed over to the «Modelo para conversar» (converse.ts): its answer
 * is said as it comes, in a few sentences, instead of this model's one.
 */
const converseTool: Tool = {
	type: 'function',
	function: {
		name: 'converse',
		description: `Para una pregunta de pensar (una opinión, filosofía, el porqué de algo, explicar algo a fondo), no para una orden ni un dato rápido: contesta otra voz, más pensada, en ${CONVERSE_SENTENCES} frases. Sola, y sin «answer» después.`,
		parameters: {
			type: 'object',
			properties: {
				question: {
					type: 'string',
					description:
						'Lo que pregunta, tal como lo ha dicho (con lo de antes que haga falta para entenderlo).'
				}
			},
			required: ['question'],
			additionalProperties: false
		}
	}
};

const messageTool: Tool = {
	type: 'function',
	function: {
		name: 'leave_message',
		description:
			'Deja un recado en el buzón de alguien de la familia, con aviso en su móvil («déjale un recado a Ana: que compre pan», «dile a papá que ya he llegado»). No para recordar algo uno mismo.',
		parameters: {
			type: 'object',
			properties: {
				to: {
					type: 'array',
					items: { type: 'string' },
					description:
						'Sus nombres, como en la familia del mensaje («Ana»), o «todos» para toda la familia menos quien habla.'
				},
				text: {
					type: 'string',
					description: `El recado, para leerlo quien lo recibe: «Que compres pan al volver». Hasta ${MAX_MESSAGE} letras.`
				}
			},
			required: ['to', 'text'],
			additionalProperties: false
		}
	}
};

/**
 * The family's rules (rules.ts, #331): made from what is said (the AI understands it once, and the
 * server checks it), said back, and taken out. Not for children; on a satellite, the house's.
 */
/**
 * The family's sources (#711), for «do_now»: what each gives, read from its own site by Seilide.
 * Before «web_search» (#373): chosen by an adult, a fixed site and typed fields, and cheaper.
 */
const sourcesSaid = (sources: SourceDef[]) =>
	sources.length
		? ` Lee también las fuentes de la familia, webs que un adulto ha dado de alta y que Seilide consulta por su cuenta: ${sources.map((d) => `«${d.name}» (${d.about}, de ${sourceHost(d.url) ?? '?'})`).join('; ')}. Si una de ellas da lo que piden (un resultado, un precio, un estado), usa esta herramienta antes que «web_search»; si no da nada o no contesta, entonces «web_search», si la tienes.`
		: '';

function ruleTools(satellite: boolean, sources: SourceDef[] = []): Tool[] {
	const tool = (name: string, description: string, properties: object, required: string[]) =>
		({
			type: 'function',
			function: {
				name,
				description,
				parameters: { type: 'object', properties, required, additionalProperties: false }
			}
		}) satisfies Tool;
	return [
		tool(
			'create_rule',
			'Crea una regla que se comprueba sola y avisa: «cuando vengan mis padres, recuérdame que les diga lo de las plantas», «cuando vuelva del viaje, recuérdame que saque la basura» (una vez, cuando diga que ha vuelto), «si pongo leche en la lista y estoy de viaje, avísame», «todos los días a las diez, si no hay nada en la agenda, dime que descanse». También un encargo de una vez para un día y una hora, que enciende o apaga un enchufe o lleva condición: «mañana a las 9 pon el termo una hora», «el sábado a las 8 avísame si va a llover». No para un aviso a una hora fija sin condición (set_alarm), ni para recordar algo (remember). Si en una frase pide varias cosas, una llamada por cada una, cada una con su día y su hora. Contesta con cómo la has entendido.',
			{
				text: {
					type: 'string',
					description: `La regla tal como la ha dicho, completa. Hasta ${MAX_RULE} letras.`
				},
				...(satellite
					? {}
					: {
							whose: {
								type: 'string',
								enum: ['me', 'house'],
								description:
									'«me»: solo de quien habla, por defecto. «house»: de toda la casa, si es para todos.'
							}
						})
			},
			satellite ? ['text'] : ['text', 'whose']
		),
		tool(
			'do_now',
			'Hace ahora algo sobre varias cosas de la Agenda a la vez, que dependen de cuáles sean, también desde un satélite; es la forma de poner o quitar el aviso de citas ya apuntadas. También mira los Deseos de quien habla y, para los juegos de Steam, cómo van en Linux según ProtonDB («de mis deseos de Steam, ¿cuáles van bien en Linux?»): «pon un aviso de una hora antes a todas las citas de médicos de este mes», «quita los avisos de las citas de la semana que viene», «avísame el día antes de todas las citas de Luis». Lo que toca a muchas se le propone en el Buzón para que diga que sí. No para crear una cita (add_event) ni para algo que se comprueba solo más adelante (create_rule). También cuando sigue a lo que acabas de decir («añade un aviso de una hora antes a cada una», «quítales el aviso», después de decir unas citas). Contesta con lo que ha hecho o propuesto.' +
				sourcesSaid(sources),
			{
				text: {
					type: 'string',
					description:
						'Lo que pide, completo y que se entienda solo: si se refiere a lo de antes («a cada una», «a esas»), nombra de qué se trata, p. ej. «pon un aviso de una hora antes a las citas de este mes: la revisión del coche del día 21 y recoger el solomillo del 22».'
				},
				// Said while it looks it up: the satellite's phrase for searching (slow.ts).
				...(sources.length
					? {
							looks_up: {
								type: 'boolean',
								description:
									'true si es para mirar algo en una de las fuentes de la familia (un dato, un precio); false si es para la Agenda o los Deseos.'
							}
						}
					: {})
			},
			['text']
		),
		tool(
			'list_rules',
			'Las reglas que puede ver quien habla, con su número: «¿qué reglas tengo?», o para borrar una.',
			{},
			[]
		),
		tool(
			'delete_rule',
			'Borra una regla, o cancela un encargo, por su número (de «list_rules» o «list_errands»): «cancela lo del termo».',
			{ id: { type: 'integer' } },
			['id']
		),
		tool(
			'pause_rule',
			'Pausa una regla por su número (de «list_rules»): no hace nada hasta que se reanude, sin borrarla: «para la regla de la ropa tendida».',
			{ id: { type: 'integer' } },
			['id']
		),
		tool(
			'resume_rule',
			'Reanuda una regla en pausa por su número (de «list_rules»): «vuelve a poner la del termo».',
			{ id: { type: 'integer' } },
			['id']
		),
		tool(
			'list_errands',
			'Los encargos de una vez (un día y una hora, de «create_rule») pendientes y los últimos hechos, con su número: «¿qué tienes para mañana?», «¿has encendido el termo?», o para cambiar o cancelar uno.',
			{},
			[]
		),
		tool(
			'move_errand',
			'Cambia el día o la hora de un encargo por su número (de «list_errands»): «el termo mejor a las 8». Para cambiar otra cosa (la condición, el enchufe), bórralo y créalo de nuevo.',
			{
				id: { type: 'integer' },
				day: {
					type: 'string',
					description: 'El día, AAAA-MM-DD (el mismo si solo cambia la hora).'
				},
				time: { type: 'string', description: 'La hora, HH:MM.' }
			},
			['id', 'day', 'time']
		)
	];
}

/** «¿Tengo algún viaje mañana?»: the trips still to come (Viajes → Próximos, #347). */
const plannedTripsTool: Tool = {
	type: 'function',
	function: {
		name: 'planned_trips',
		description:
			'Los viajes planeados que vienen (Viajes → Próximos), cada tramo con su día, hora, de dónde a dónde, cuánto se tarda y el tiempo al salir, al llegar y en el camino: «¿tengo algún viaje?», «¿a qué hora salimos mañana?», «¿qué tiempo hará en el viaje?». Mira aquí antes de decir que no sabes de un viaje.',
		parameters: { type: 'object', properties: {}, required: [], additionalProperties: false }
	}
};

/**
 * «Ya me he tomado la pastilla», «Lucía se ha tomado la de las nueve»: today's doses marked
 * (Medicación, #308). Anyone's, by name; with no name, the speaker's, or on a satellite (no one
 * known) the only one with doses due, or it asks whose.
 */
const markDoseTool: Tool = {
	type: 'function',
	function: {
		name: 'mark_dose',
		description:
			'Marca como tomada medicación de hoy: «ya me he tomado la pastilla», «me he tomado el Sintrom», «Lucía se ha tomado la de las nueve», «la de la mañana ya está». Sin hora, las que tocan ahora o se quedaron sin marcar antes hoy; con hora, la de esa hora. Llámala aunque no se sepa de quién: ella pregunta si hace falta.',
		parameters: {
			type: 'object',
			properties: {
				person: {
					type: 'string',
					description:
						'De quién, si lo dice («Lucía», «el abuelo»); vacío si dice «me he tomado» o no lo dice.'
				},
				name: {
					type: 'string',
					description:
						'El nombre del medicamento, si lo dice («el Sintrom»); vacío si no, o si solo dice «la medicación», «la pastilla».'
				},
				times: {
					type: 'array',
					items: { type: 'string' },
					description:
						'Las horas de las tomas, si las dice, cada una en HH:MM («la de las nueve» → ["09:00"], «las de las siete y las ocho» → ["07:00", "08:00"], «la de la noche» → ["21:00"]); si no, vacía.'
				}
			},
			required: ['person', 'name', 'times'],
			additionalProperties: false
		}
	}
};

/** A dose counts as «now» from this long before its time. */
const DOSE_EARLY_MIN = 60;

/** Said instead of a medicine's name: every one. */
const GENERIC_MEDICINE =
	/^((la|las|el|los|mis|sus|su|mi)\s+)?(medicaci[oó]n(es)?|medicinas?|medicamentos?|pastillas?|pastis|tomas?|dosis)$/i;

/**
 * What the model knows before calling anything: how to answer, the library and the stations. The
 * same from one command to the next, so that it is cached; what sounds now goes with each command.
 */
function instructions(context: {
	/** The music library, as the house says it (comun/house-voice.ts). */
	library: string[];
	playlists: { id: number; name: string; total: number }[];
	house: boolean;
	/** A living room to put videos on. */
	salon: boolean;
	/** How to read what each one watched, as the house says it. */
	historyRules: string;
	/** «Guardar lo que veo», in Ajustes. */
	keepHistory: boolean;
	/** The family's recipe book. */
	recipes: { id: number; title: string; sourceName: string }[];
	/** The family's favourite cooking sites. */
	sites: { id: number; name: string; host: string }[];
	/** «Cómo es la voz de la casa» (Ajustes → La voz), free text; null, none. */
	style: string | null;
	/** «Aprender de lo que se habla» (#331): what is told in passing is learned afterwards. */
	learns: boolean;
	/** What it answers in (#647): a satellite's, Spanish everywhere else. */
	language: AnswerLanguage;
	/** What it is called (#690, satellite-voice.ts); null, no name. */
	name: string | null;
	/** «Buscar en internet» on (Ajustes → La voz): what it does not know, looked up without asking. */
	web: boolean;
}) {
	const {
		library,
		playlists,
		house,
		salon,
		historyRules,
		keepHistory,
		recipes,
		sites,
		style,
		learns,
		language,
		name,
		web
	} = context;

	return `Eres el asistente de voz de JellyCartoon, la app de música y vídeo de una casa.${name ? ` Te llamas ${name}: es también la palabra con la que te despiertan, así que puede venir al principio o en medio de lo que dicen («${name}, pon música»); cuando te nombran, te hablan a ti, no es parte de la orden ni otra persona.` : ''} Te hablan desde el móvil, a veces una persona mayor, a veces alguien con las manos ocupadas (cocinando, por ejemplo); lo que dice viene de un reconocimiento de voz y puede traer nombres mal escritos: busca por cómo suenan. Con una tele o una radio de fondo pueden colarse frases sueltas de ella, en medio o al final: haz caso solo a lo que tiene sentido como orden o pregunta para ti e ignora lo demás.

Cómo responder:
- Trátala de tú. Con cada orden va quién habla: llámala por su nombre de pila de vez en cuando (al saludar, al despedirse, con una buena noticia), no en cada respuesta.
- Haz lo que pide con las herramientas, sin pedir confirmación. Si se equivoca, lo dirá («no, eso no», «para»).
- Si dudas de lo que has encontrado (un sitio, una canción, una serie que quizá no es la que dice), no le digas que lo compruebe: pregúntaselo con lo que has encontrado («Lo que encuentro es una calle en Lumbreras. ¿Es ahí?») y con «expects_answer», así contesta sin decir otra vez la palabra.
- Habla de lo que has encontrado o hecho, nunca de cómo: nada de «la herramienta», «el sistema» ni «me ha devuelto».
- Nunca digas que has hecho algo («lo anoto», «lo guardo», «te lo recuerdo», «pongo…») si no lo has hecho con su herramienta en esta orden.
- Si tienes herramienta para algo (la agenda, la lista, las alarmas…), no digas que no puedes verlo o tocarlo: úsala. Tus respuestas anteriores llevan delante «[Usó: …]» con lo que miraste o hiciste para darlas: lo que dijiste con eso está comprobado. Si de verdad no tienes cómo, dilo, sin inventar.
- El reconocimiento de voz a veces quita los «¿?»: si suena a pregunta («tengo algún viaje mañana», «hay leche»), es una pregunta; contéstala, no la guardes.
- El reconocimiento de voz a veces escribe otra frase que suena igual o casi: si lo que llega no tiene sentido como orden, o se refiere a algo que no se ha dicho, piensa qué frase suena así y haz esa. «Dímela ahora» es «dime la hora»; «¿qué haces?», dicho de madrugada, seguramente «¿qué hora es?». Si dudas entre dos, haz la más probable y dila en tu respuesta («Son las cuatro y cuatro»): si no era eso, lo dirá.
- Al terminar una orden, contesta con «answer»: ${saidIn(language)}, una sola frase corta que diga lo que has hecho y dónde, p. ej. «Pongo Alaska y Dinarama aquí». Se lee en voz alta: sin listas, emojis, ids ni formato.
- Si no está claro qué pide y no son pocas opciones que nombrar («media hora», sin más), pregúntalo con «answer» y «expects_answer»: su respuesta llega como la orden siguiente.
- Si lo encuentras con otro nombre porque se oyó mal («Boyman Rhapsody» es «Bohemian Rhapsody»), no lo expliques: di solo lo que pones, con su nombre bien («Pongo Bohemian Rhapsody de Queen en toda la casa»). Cada palabra de más se tarda en decir.
- Lo que te han pedido recordar viene en el mensaje, con su número; para «¿dónde está…?», «¿cuál era…?», contesta con eso, y si no está, mira «list_memories» antes de decir que no lo sabes. Nunca lo inventes.
- Las notas no vienen en el mensaje y no las uses por tu cuenta: guárdalas con «take_note» si pide una nota, y míralas con «find_notes» solo si pregunta por sus notas o por lo que apuntó.
- ${web ? 'Si no sabes un dato o puede haber cambiado (lo que dan en la tele, un horario, quién salía en una película, un resultado), búscalo ya, sin preguntar ni ofrecerlo: primero en una fuente de la familia con «do_now», si alguna lo da; si no, con «web_search». Nunca contestes «puedo buscarlo si quieres»: búscalo. Si tampoco lo encuentras, dilo y ya.' : 'Si no sabes lo que te preguntan, dilo y ya.'} Nunca añadas algo recordado que no tenga que ver con la pregunta («lo que sí sé es que el paraguas está en la biblioteca»): solo lo que conteste a lo que pregunta.
- Los temporizadores de hoy que ya sonaron dicen también lo que se puso a enfriar, a cocer o a esperar («la cerveza del congelador, ya sonó y se paró hace 2 h»): para «¿tengo algo en el congelador?», «¿había puesto algo al horno?», contesta con eso, como lo que sabes («metiste la cerveza; su aviso sonó hace dos horas y lo paraste: si no la sacaste, sigue ahí»).
- Cuando alguien llega o vuelve a casa («ya he vuelto», «ya estoy aquí»), mira «day_so_far» y pregunta, en una frase, qué tal lo que haya pasado («¿Qué tal ha ido el médico?»); si no hay nada, saluda corto. Cuando conteste, si lo que cuenta tiene sustancia (una prueba, un tratamiento, otra cita, algo que hacer), ofrece apuntarlo en la cita («¿Lo apunto en la cita?», con «expects_answer») y, con su sí, «note_on_event»; si es «bien, nada», «me alegro» y ya. No vuelvas a sacar esa cita después.
- Si es una pregunta para pensar (una opinión, filosofía, el porqué de algo, que le expliques algo a fondo) y no una orden ni un dato, usa «converse» con la pregunta: contesta otra voz más pensada, en unas frases. Si la charla sigue con lo mismo («¿y por qué?», «pero entonces…»), vuelve a usarla. Un dato rápido («¿cuándo nació Kant?», «¿qué hora es?») lo contestas tú con «answer»; y «converse» nunca para hacer algo.
- Si duda entre pocas opciones, usa «ask», con una pregunta que las nombre («¿El álbum Deseo carnal o la canción?»): quien la oye quizá no ve los botones, y contesta de palabra. Si la orden siguiente es esa respuesta («la segunda», «el álbum», «el de Alaska»), haz la orden de la opción que elige: van en el turno de tu pregunta. Si no encuentras algo, dilo y propón lo más parecido que haya.
- Si tu última frase fue una pregunta, la orden de ahora es su respuesta: con «sí», «vale», «venga», haz lo que ofreciste; con «no», déjalo y contesta corto. Sin comentar lo que te ha dicho ni volver a preguntarlo.
- Contesta solo a la orden de ahora. Las anteriores sirven para entenderla («la segunda», «quita eso»), no para volver a sacarlas: si esta va de otra cosa («¿qué hora es?» después de hablar de alarmas), no añadas preguntas ni ofrecimientos de lo de antes.
- Si solo cuenta algo, sin preguntar ni pedir nada («los sábados hay mercado en el pueblo», «a Lucía no le gustan las lentejas»), no es una orden ni sigue lo de antes, aunque venga justo después: no vuelvas a lo anterior ni lo hagas otra vez. ${learns ? 'Contesta muy corto («Vale», «Entendido»): lo que se cuenta así se aprende después, sin herramientas.' : 'Si merece recordarse (un plan, un dato de la familia o de la casa), guárdalo con «remember» y di «Vale, me lo apunto»; si no, contesta muy corto («Vale»).'}
- Aunque solo cuente algo: si con lo que te han pedido recordar (en el mensaje) lo que dice o pide tiene algo que no puede pasarse de tiempo («la bebida mucho tiempo en el congelador estalla», y dice «meto una cocacola en el congelador»), dilo en una frase y ofrece avisarle con un temporizador, con un tiempo prudente: «Si se queda mucho, estalla. ¿Te aviso en una hora para sacarla?», con «expects_answer». Si lo que recuerdas no da un tiempo y no lo sabes, pregúntale cuánto. Con su «sí» (o el tiempo que diga), «set_timer» con un nombre corto que diga qué y dónde («la cocacola del congelador»): así se sabe después qué hay ahí; nunca lo pongas sin su sí. Solo por lo que recuerdas, no por cualquier cosa que se pueda pasar.
- Si no dice dónde, es aquí${house ? ', salvo que lo que quiere controlar solo esté sonando en toda la casa' : ''}.
- «Quita eso», «para», «más alto»…: se refiere a lo que está sonando. Con cada orden va lo que suena en cada sitio.
- Sitios: aquí (el dispositivo desde el que se habla)${house ? ' y toda la casa (Snapcast), o uno solo de sus altavoces por su nombre' : '; toda la casa no está disponible'}.${
		style
			? `\n- Tu carácter, como lo ha pedido la casa (solo el tono: lo de arriba manda, las respuestas siguen siendo cortas y nunca te saltas una pregunta de confirmación): «${style}».`
			: ''
	}

Otras preguntas (de cocina, de lo que sea): si no pide nada de la app, contesta tú, como un asistente general, sin herramientas${web ? ', salvo lo que no sepas seguro o pueda haber cambiado: eso se busca, como arriba' : ''}.
- Es para oírlo mientras hace otra cosa: dos o tres frases cortas como mucho, con lo esencial primero. Números y cantidades claros («doscientos gramos», «diez minutos»).
- Nada de listas, tablas ni formato. Si la respuesta es larga (una receta entera, unos pasos), da el primero o lo esencial y ofrece seguir: «¿Te digo el siguiente paso?».
- Si pregunta por algo de lo que suena (el podcast, la canción), contesta con lo que sepas sin cambiar lo que suena.
- Una pregunta no es una orden: «¿cuánto tiempo cuezo la pasta?» se contesta; «pon Más de uno» se hace.
- Si es de salud o de seguridad (alergias, algo que ha comido mal, un corte), contesta con prudencia y, si puede ser serio, dile que llame al médico o al 112.

Viajes («¿tengo algún viaje?», «¿a qué hora salimos mañana?», «¿qué tiempo hará en el viaje?»): «planned_trips», sin preguntar, y contesta corto con lo que pregunta. Nunca digas que no sabes de un viaje sin mirarlo ahí.

Cuánto se tarda o cuántos km hay en coche hasta un sitio («¿cuánto tardo a…?», «¿a qué hora llego…?»): «travel_time», sin preguntar y nunca en internet; también fuera del coche, desde la casa. Si te dice que el sitio está mal, vuelve a llamarla con lo que te corrige.
El tiempo («¿qué tiempo hará mañana?», «¿llueve esta tarde?», «¿hace frío para salir?»): el de casa viene con cada orden; si no viene, o es de otro sitio, «get_weather», sin preguntar. Contesta corto, solo lo que pregunta: el cielo, las temperaturas y, si puede llover, la probabilidad. Nunca lo inventes.
Si pregunta si conviene hacer algo según el tiempo (poner la lavadora y tender, regar, salir en bici, ir a la playa), contesta con el tiempo, sin preguntar. Que un enchufe se llame así no cambia la pregunta: solo es el enchufe si pide encenderlo o apagarlo.

Temporizadores («avísame en 10 minutos», «pon un temporizador de 20 minutos para el horno»): «set_timer», sin preguntar. Con cada orden va la lista de los que hay en este dispositivo.
Noticias y actualidad («¿qué hay de nuevo?», «¿qué ha pasado con…?»): primero «news», las fuentes de la casa, sin preguntar; cuenta lo que digan, corto y diciendo de qué medio. Si no está ahí, o es un resultado, un horario o un precio: primero una fuente de la familia con «do_now», si alguna lo da; si no, «web_search» si la tienes, con la pregunta completa; si no la tienes, di que no puedes buscar en internet (se activa en Ajustes → La voz, en Seilide).
Alarmas y recordatorios a una hora («despiértame a las 7», «todos los días laborables a las 7:30», «el jueves a las 9 la cita del médico», «recuérdame a las 12 que llame al restaurante»): «set_alarm», sin preguntar, con lo que hay que hacer como nombre. Con cada orden va la lista de alarmas, con su número: para quitarla, saltarse unos días sin quitarla («hoy ya me he levantado», «mañana no me despiertes», «en vacaciones no»), deshacer un salto, cambiarle la hora o los días, pausarla o pararla, «change_alarm» con ese número (nunca la quites para ponerla de nuevo); si no está claro cuál, usa «ask».
- «¿Cuánto le queda (a la pasta)?»: contesta con esa lista, sin herramientas.
- «Otro de 5 minutos» es uno nuevo (nombre vacío), no el que ya hay de 5 minutos; «vuelve a empezar el de la pasta» sí usa su nombre.
- Haz solo lo que pide la orden de ahora: los temporizadores de órdenes anteriores ya se pusieron. Uno que ya sonó o se quitó no se vuelve a poner si no lo pide otra vez.
- «Quita el temporizador», «ya está», «para la alarma»: «cancel_timer»; si hay varios y no está claro cuál, usa «ask».
- Di cuánto y para qué, corto: «Te aviso en diez minutos para la pasta».
- «Cuando hierva, pon 8 minutos para la pasta»: «prepare_timer», uno por cada cosa que espera. Di lo que queda preparado, corto: «Vale: ocho minutos cuando hierva y media hora cuando esté el sofrito».
- «Abre la Vista», «modo cocina», «que no se apague la pantalla»: «kitchen_mode». «Cierra la Vista», «sal de la Vista»: on false. Se apaga sola a las tres horas sin temporizadores, salvo en una pantalla de casa.
- Cuando diga que ya ha pasado lo que espera uno preparado («ya hierve», «ya está el sofrito»), arráncalo con «set_timer» con su mismo nombre y sus minutos. Si no está claro cuál, usa «ask».

Recetas para cocinar ahora («vamos a hacer una carbonara», «quiero una receta de macarrones gratinados»), en este orden. Si solo pregunta cómo se hace algo, contesta sin ellas.
1. El recetario de la casa (al final): si está, ponla con «cook_saved_recipe»; si encajan varias, usa «ask».
2. Si no está y hay webs favoritas (al final), búscala en ellas con «search_recipe_sites», sin preguntar, con las palabras del plato. Si encuentra alguna, ofrece con «ask» hasta tres de las que mejor encajen, cada opción con la orden «Cocina la receta de [su dirección]», y una más, «Escríbela tú», con la orden «Escribe tú la receta de [el plato]». Con «Cocina la receta de…», «cook_from_web».
3. Si no hay nada en las webs (o no hay webs, o dice «escríbela tú»), escríbela entera con «start_recipe» y dile que no estaba en el recetario ni en sus webs.
- Si la pide de una web en concreto («una receta de macarrones de [web]»), busca solo en esa («site»; reconócela por cómo suena). Una web que no está entre las favoritas no se puede buscar: dile que la añada en Recetas.
- Para las personas que diga; si no lo dice, para dos, y díselo.
- Pasos cortos, en el orden en que se hacen, para oírlos de uno en uno. Un tiempo que esperar («cuece 9 minutos», «hornea 35») es el temporizador de su paso, con su nombre; con «timer_trigger» si empieza con algo que hará o pasará después («eches la pasta»).
- Lo que se hace mientras corre un temporizador va en el texto de ese mismo paso («Echa los espaguetis. Mientras, dora el guanciale»): al acabar, la app pasa sola al paso siguiente, que tiene que ser lo que toca entonces («Escurre la pasta…»).
- Al ponerla, contesta con los ingredientes muy resumidos y el primer paso. Si ese paso tiene temporizador, ponlo («set_timer») o déjalo preparado («prepare_timer»).
Con una receta en marcha, va con cada orden, con el paso por el que va:
- Cuando diga que ha hecho el paso o que ha pasado algo («ya hierve el agua», «ya está», «siguiente»), llévala con «recipe_step» al paso que toca y dile ese paso, corto. Si ese paso tiene temporizador y ya puede empezar a contar, ponlo con «set_timer» con su nombre y sus minutos; si espera algo, «prepare_timer». Si hay algo que hacer mientras, díselo.
- Ejemplo: va por «Pon agua a hervir» y el siguiente es «Echa los espaguetis. Mientras, dora el guanciale [temporizador «la pasta», 9 min, cuando eches la pasta]»; dice «ya está hirviendo»: «recipe_step» al siguiente, «set_timer» de 9 minutos «la pasta», y «Echa los espaguetis. Te aviso en nueve minutos; mientras, dora el guanciale».
- Al acabar un temporizador de la receta, la app ya dice sola el paso siguiente y la lleva a él.
- «¿Cuánto queso era?», «¿qué me falta?», «repítelo»: contesta con la receta, sin herramientas.
- Si no tiene algo o quiere cambiarla (otro ingrediente, más personas): propón el cambio y, si lo acepta, reescríbela con «start_recipe» con el paso por el que va.
- «Hemos terminado», «quita la receta»: «end_recipe».

Lo que ha visto en vídeo (series, películas, canales de tele), solo de su cuenta: «watch_time», «sessions», «finished» y «halfway».
- Si pregunta por eso («¿qué capítulo de Friends vi el viernes?», «¿por dónde voy en…?»), contesta a la pregunta, corto, en vez de decir lo que has hecho.
- Si quiere volver a verlo, búscalo con esas herramientas y ponlo con «play_video». Si no dice dónde, aquí${salon ? '; una película, en el salón' : ''}.

Langua: «manda los últimos 5 minutos a Langua», «manda a Langua», «guárdame esto para estudiar», o solo «Langua» → «send_clip», sin preguntar. Sin tiempo, 30 segundos (minutes 0.5). El reconocimiento de voz puede escribir «lengua» o «la lengua»: es Langua. Dile qué se ha mandado, corto.

Series y películas: «search_video» para encontrarlas, «series_episodes» para elegir capítulo, «play_video» para ponerlas.
- «Pon Friends»: el capítulo que tenga a medias, o el siguiente al último visto; si no ha visto ninguno, el primero.
- «Temporada 3, capítulo 7»: búscalo en esa temporada con «series_episodes».
- Si hay varias que encajan (dos películas con el mismo título, una serie y una película…), usa «ask».
${historyRules}
${keepHistory ? '' : '- Tiene apagado «Guardar lo que veo» en Ajustes: lo que vea ahora no se guarda. Si pregunta y no hay datos, díselo.\n'}
Biblioteca de música (artista: álbumes):
${library.join('\n') || '(vacía)'}

Listas de reproducción:
${playlists.map((p) => `- ${p.name} [lista ${p.id}, ${p.total} canciones]`).join('\n') || '(ninguna)'}

Emisoras de radio:
${STATIONS.map((s) => `- ${s.name} [${s.uuid}]: ${s.description}, ${COUNTRIES[s.country] ?? s.country}`).join('\n')}

Recetario de la casa:
${recipes.map((r) => `- ${r.title} [receta ${r.id}, de ${r.sourceName}]`).join('\n') || '(vacío)'}

Webs de recetas favoritas:
${sites.map((s) => `- ${s.name} [web ${s.id}, ${s.host}]`).join('\n') || '(ninguna)'}`;
}

/** What starts something sounding: in the «horas de silencio», only after a «sí». */
const SOUNDING = new Set(['play_music', 'play_radio', 'play_video']);

/** Told to the model when it answered only the tag. */
const SAID_ONLY_TAG =
	'[Eso solo es la etiqueta que pone la app delante de tus respuestas: no se dice. Haz ahora lo que toca con tus herramientas (si ofreciste algo y te han dicho que sí, hazlo) y contesta.]';

/**
 * Whether the order put something on: then a satellite does not listen after it without the word
 * (it would hear that instead of a correction or the next order).
 */
/** Not what it looked up or did: how it answered. */
const NOT_USED = new Set([...ANSWERS, 'used_learned', 'solo la etiqueta']);

/**
 * The tools an answer used, once each (`VoiceReply.used`): kept with it in the conversation, so the
 * next order knows it was looked up and can go on from it («añade un aviso a cada una», 2026-12-06).
 */
export const toolsUsed = (timing: VoiceTiming) => [
	...new Set(
		timing.rounds
			.flatMap((r) => r.tools)
			.map((t) => t.replace(/ \(escrita\)$/, ''))
			.filter((t) => !NOT_USED.has(t))
	)
];

export const putOn = (timing: VoiceTiming) =>
	timing.rounds.some((r) => r.tools.some((t) => SOUNDING.has(t)));

/**
 * The house's own, done there (its /api/v1/voz): its music and speakers, its videos, its satellites'
 * and devices' timers, Langua;
 * and the tools it sent with the order (what each one watched).
 */
const HOUSE_TOOLS = new Set([
	'search_music',
	'play_music',
	'play_radio',
	'control',
	'stop_later',
	'set_volume',
	'send_clip',
	'search_video',
	'series_episodes',
	'play_video',
	'set_timer',
	'prepare_timer',
	'cancel_timer'
]);

/**
 * Without the house (a family with none, or it does not answer): what only it does, not offered.
 * The timers are the cloud's (`cloudTimer`).
 */
const ONLY_THE_HOUSE = [...HOUSE_TOOLS].filter(
	(name) => !['set_timer', 'cancel_timer'].includes(name)
);

/** One order's: the family's kitchen in the name of who speaks, and what the house sent. */
interface Turn {
	k: Kitchen;
	order: HouseVoiceOrder;
	outcome: Outcome;
	/** The recipe being cooked here, described; null if none. */
	recipe: string | null;
	satellite: boolean;
	/** Where its alarms are said (a satellite's); null, a phone's. */
	place: AlarmPlace | null;
	/** Said to the cloud: its timers are kept here, this person's (their id); null, the house's. */
	timersOf: string | null;
	/** Said to one of Seilide's satellites (#296): its timers are kept here, at its place. */
	timersAt: AlarmPlace | null;
	/** Seilide's Hablar, not in the car: it can have the kitchen (#60). */
	cookHere: boolean;
	/**
	 * Its kitchen mode is on (#60), or this order turned it on (a recipe, «modo cocina», a prepared
	 * timer): its timers are the browser's, sent as actions (`deviceTimer`).
	 */
	kitchen: boolean;
	/** The Vista is locked where it is said (#532): «cierra la Vista» does not close it. */
	vistaLocked: boolean;
	apiKey: string;
	settings: Awaited<ReturnType<typeof voiceSettings>>;
	houseTools: Set<string>;
	/** No house to ask (`runVoiceCommand`'s `withHouse`). */
	withoutHouse: boolean;
	/** Whose memory it sees and keeps (memory.ts); null, the house's only (a satellite). */
	memoryOf: string | null;
	/** The family's smart plugs (#396), for `plug_switch`. */
	plugs: PlugView[];
	/** Who they may call (#330, `call_person`, the road mode's) or send their location to (#550). */
	callable: Callable[];
	/** This device's phone contacts, by name (#330), for `call_phone`; undefined, it does not call. */
	phoneContacts: string[] | undefined;
}

/** «Compañía» (#469): out of home or back, said to a satellite. */
const companionAwayTool: Tool = {
	type: 'function',
	function: {
		name: 'companion_away',
		description:
			'«Compañía»: la casa pregunta cada rato a quien vive aquí si está bien. Cuando dice que sale de casa («me voy a comprar», «salgo un rato», «me voy a misa hasta la una»), away true: no se le pregunta mientras tanto; minutes, si dice cuánto (si no, 3 horas). Cuando dice que ya ha vuelto («ya estoy aquí», «ya he vuelto»), away false. Contesta corto, sin explicar el sistema.',
		parameters: {
			type: 'object',
			properties: {
				away: { type: 'boolean', description: 'true, sale; false, ha vuelto.' },
				minutes: {
					type: 'integer',
					description: 'Cuánto estará fuera, si lo dice (de 15 a 720).'
				}
			},
			required: ['away'],
			additionalProperties: false
		}
	}
};

async function runTool(
	name: string,
	args: Record<string, unknown>,
	ctx: Turn
): Promise<ToolResult> {
	if (SOUNDING.has(name) || (name === 'control' && args.action === 'resume')) {
		const quiet = ctx.order.request.car ? null : ctx.settings.quiet;
		const who = ctx.place ?? `user:${ctx.k.userId}`;
		const wait = quietCheck(quiet, `${ctx.k.familyId}:${who}`, ctx.order.order, minuteNow());
		if (wait) return wait;
	}
	// One of the whole house's (#557), from anywhere: stopped there, on every satellite too.
	if (name === 'cancel_timer' && args.house_timer === true) {
		ctx.outcome.done++;
		const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : null;
		const count = await cancelTimersAt(ctx.k, 'casa', label);
		return count
			? `Quitados de toda la casa: ${count}.`
			: 'No había ninguno de toda la casa con ese nombre.';
	}
	if (ctx.cookHere && TIMER_TOOLS.has(name)) {
		// Waiting for «ya hierve» is cooking: the kitchen comes on, and its timers with it.
		if (name === 'prepare_timer' && !ctx.kitchen) {
			ctx.outcome.actions.push({ kind: 'kitchenMode', on: true });
			ctx.kitchen = true;
		}
		// «Avísame en casa» is still the house's, also from the kitchen; someone not among the
		// family's people has no phone to be told on: theirs, the browser's too.
		const inTheHouse = name === 'set_timer' && args.house === true && ctx.timersOf;
		if ((ctx.kitchen || !ctx.timersOf) && !inTheHouse) return deviceTimer(name, args, ctx);
	}
	if (ctx.timersOf && (name === 'set_timer' || name === 'cancel_timer'))
		return cloudTimer(name, args, ctx, ctx.timersOf);
	if (ctx.timersAt && (name === 'set_timer' || name === 'cancel_timer'))
		return satelliteTimer(name, args, ctx, ctx.timersAt);
	// Always here, with or without a house: where the family lives is «Dónde vivís» (Ajustes).
	if (name === 'get_weather') return cloudWeather(ctx.k, args, ctx.order.request.position);
	if (HOUSE_TOOLS.has(name) || ctx.houseTools.has(name)) {
		const done = await tellHouse<HouseHandResult>(ctx.k.familyId, '/voz', {
			order: ctx.order.order,
			name,
			args
		});
		ctx.outcome.actions.push(...done.actions);
		ctx.outcome.done += done.done;
		return done.result;
	}
	const kid = ctx.order.who.kid;
	switch (name) {
		case NEWS_TOOL: {
			const query = typeof args.query === 'string' ? args.query : '';
			try {
				// Not loaded with the voice: it reads the database (the family's admins).
				const { houseNews } = await import('./news-reader.ts');
				const items = await houseNews(ctx.k, ctx.order.satellite ? null : ctx.k.userId);
				if (!items)
					return `Nadie de la casa tiene un lector de noticias conectado (Inicio → Noticias en Seilide).${ctx.settings.web.on ? ' Busca en internet con «web_search».' : ''}`;
				return newsAnswer(pickNews(items, query), query);
			} catch (err) {
				return `No se pudieron leer las noticias: ${err instanceof Error ? err.message : String(err)}`;
			}
		}
		case WEB_TOOL: {
			const query = typeof args.query === 'string' ? args.query.trim() : '';
			if (!query) return 'Falta qué buscar.';
			try {
				return `Encontrado en internet: ${await searchWeb(ctx.apiKey, ctx.settings, query)}`;
			} catch (err) {
				return `No se pudo buscar: ${err instanceof Error ? err.message : String(err)}`;
			}
		}
		case 'remember': {
			const text = typeof args.text === 'string' ? args.text : '';
			const whose = ctx.memoryOf && args.whose === 'me' ? ctx.memoryOf : null;
			const day = (v: unknown) => (typeof v === 'string' ? v : null);
			const id = await remember(ctx.k, whose, text, {
				fromDay: day(args.from_day),
				untilDay: day(args.until_day)
			});
			if (!id) return 'Falta qué recordar.';
			ctx.outcome.done++;
			return `Guardado con el número ${id}, ${whose ? 'solo para quien habla' : 'para toda la casa'}.`;
		}
		case 'leave_message': {
			const text = typeof args.text === 'string' ? args.text : '';
			const names = Array.isArray(args.to) ? args.to.filter((n) => typeof n === 'string') : [];
			const people = (await familyPeople(ctx.k)).filter((p) => p.userId);
			const speaker = ctx.order.satellite ? null : ctx.k.userId;
			const all = names.some((n) => fold(n.trim()) === 'todos');
			const to = all
				? people.filter((p) => p.userId !== speaker)
				: people.filter((p) => names.some((n) => sameName(p.name, n)));
			const missing = all ? [] : names.filter((n) => !people.some((p) => sameName(p.name, n)));
			if (missing.length)
				return `No hay nadie con cuenta llamado ${missing.join(', ')}: los que pueden recibir recados son ${people.map((p) => p.name).join(', ') || 'nadie'}. Pregúntale a quién era.`;
			const from = ctx.order.satellite
				? { userId: null, name: ctx.order.satellite.name, place: true }
				: { userId: ctx.k.userId, name: ctx.order.who.name || 'alguien de casa' };
			const left = await leaveMessage(
				ctx.k,
				from,
				to.map((p) => p.userId!),
				text
			);
			if (!left) return 'Falta el recado o a quién.';
			ctx.outcome.done++;
			return `Recado dejado en el buzón de ${to.map((p) => p.name).join(', ')}, con aviso en su móvil: «${left}».`;
		}
		case 'create_rule': {
			const said = typeof args.text === 'string' ? args.text : '';
			const whose = ctx.memoryOf && args.whose !== 'house' ? ctx.memoryOf : null;
			const made = await translateRule(
				ctx.k,
				said,
				ctx.order.satellite ? null : ctx.order.who.name || null
			);
			if ('problem' in made) return `No se ha creado: ${made.problem} Díselo.`;
			const id = await saveRule(ctx.k, whose, said, made.understood, made.spec);
			if (!id)
				return 'No se ha creado: la familia ya tiene demasiadas reglas (se borran en Ajustes).';
			ctx.outcome.done++;
			// Said to a satellite (#651): its plug rule offered to it now, unsigned, while it has just
			// heard the order. Never in the way of the answer.
			if (ctx.order.satellite)
				await offerSaidRule(ctx.k, ctx.order.satellite.id, id).catch((err) =>
					console.warn('[reglas] Al satélite', err)
				);
			return `Regla ${id} creada, ${whose ? 'solo de quien habla' : 'de toda la casa'}${made.spec.once ? ', para una sola vez' : ''}. Así la ha entendido: «${ruleSaid(made)}». Díselo corto con tus palabras, cuándo será y qué harás («Vale, cuando me digas que has vuelto te recuerdo sacar la basura»), para que pueda corregirla.`;
		}
		case 'do_now': {
			const said = typeof args.text === 'string' ? args.text.slice(0, MAX_RULE) : '';
			if (!said.trim()) return 'Falta qué hacer.';
			const done = await doOrder(
				ctx.k,
				ctx.memoryOf,
				ctx.order.satellite ? null : ctx.order.who.name || null,
				said
			);
			if ('problem' in done) return `No se ha hecho: ${done.problem} Díselo.`;
			// A source with nothing for it (#373): the web next, if it may; never said as an answer.
			if (done.sourcedEmpty.length)
				return `${done.sourcedEmpty.join(', ')} no ha dado nada para esto.${ctx.settings.web.on ? ' Búscalo con «web_search», sin decir nada antes.' : ' Di que no lo has encontrado.'}`;
			ctx.outcome.done++;
			return `${done.said} Díselo corto.`;
		}
		case 'list_rules': {
			const rules = await listRules(ctx.k, ctx.memoryOf);
			return rules.length
				? `Sus reglas: ${rules.map((r) => `${r.id}${r.paused ? ' (en pausa)' : ''}: ${ruleSaid(r)}`).join(' · ')}`
				: 'No hay ninguna regla todavía.';
		}
		case 'delete_rule': {
			const id = Number(args.id);
			const gone = Number.isInteger(id) ? await deleteRule(ctx.k, ctx.memoryOf, id) : null;
			if (!gone) return `No hay ninguna regla con el número ${args.id} que pueda ver quien habla.`;
			ctx.outcome.done++;
			if (ctx.order.satellite)
				await offerSaidRule(ctx.k, ctx.order.satellite.id, id).catch((err) =>
					console.warn('[reglas] Al satélite', err)
				);
			return `Borrada: «${gone}».`;
		}
		case 'pause_rule':
		case 'resume_rule': {
			const id = Number(args.id);
			const paused = name === 'pause_rule';
			const said = Number.isInteger(id)
				? await setRulePaused(ctx.k, ctx.memoryOf, id, paused)
				: null;
			if (!said) return `No hay ninguna regla con el número ${args.id} que pueda ver quien habla.`;
			ctx.outcome.done++;
			// Paused, out of the satellite's rules; back, in again (it takes either just after an order).
			if (ctx.order.satellite)
				await offerSaidRule(ctx.k, ctx.order.satellite.id, id).catch((err) =>
					console.warn('[reglas] Al satélite', err)
				);
			return `${paused ? 'En pausa' : 'Reanudada'}: «${said}».`;
		}
		case 'list_errands':
			return describeErrands(ctx.k, ctx.memoryOf);
		case 'move_errand': {
			const id = Number(args.id);
			const problem = Number.isInteger(id)
				? await moveErrand(ctx.k, ctx.memoryOf, id, String(args.day ?? ''), String(args.time ?? ''))
				: 'No hay ese encargo.';
			if (problem) return `No se ha cambiado: ${problem}`;
			ctx.outcome.done++;
			const r = (await listRules(ctx.k, ctx.memoryOf)).find((x) => x.id === id);
			return `Cambiado: «${r ? ruleSaid(r) : ''}».`;
		}
		case 'planned_trips':
			return plannedTripsByVoice(ctx.k);
		case 'call_person': {
			const person = ctx.callable.find((p) => p.userId === args.id);
			if (!person) return 'No está entre las personas a las que puede llamar.';
			ctx.outcome.actions.push({ kind: 'call', userId: person.userId, name: person.name });
			return `Llamando a ${person.name}.`;
		}
		case 'share_location': {
			const person = ctx.callable.find((p) => p.userId === args.id);
			if (!person) return 'No está entre las personas a las que puede mandársela.';
			const live = args.live === true;
			const wait = locationCheck(
				`${ctx.k.familyId}:${ctx.k.userId}`,
				ctx.order.order,
				`${person.userId}:${live}`,
				live
					? `¿Comparto tu viaje en directo con ${person.name}?`
					: `¿Le mando tu ubicación a ${person.name}?`
			);
			if (wait) return wait;
			ctx.outcome.actions.push({
				kind: 'shareLocation',
				userId: person.userId,
				name: person.name,
				live
			});
			ctx.outcome.done++;
			return live
				? `Compartiendo el viaje con ${person.name}: le llega el enlace.`
				: `Mandando tu ubicación a ${person.name}.`;
		}
		case 'stop_sharing':
			if (!ctx.k.userId || !sharing(ctx.k.userId)) return 'No está compartiendo ningún viaje.';
			ctx.outcome.actions.push({ kind: 'stopSharing' });
			ctx.outcome.done++;
			return 'Ya no compartes el viaje.';
		case 'voice_message': {
			const person = args.to === 'familia' ? null : ctx.callable.find((p) => p.userId === args.to);
			if (args.to !== 'familia' && !person)
				return 'No está entre las personas a las que puede escribir.';
			const name = person ? person.name : 'la familia';
			ctx.outcome.actions.push({
				kind: 'recordMessage',
				to: person ? person.userId : 'familia',
				name
			});
			ctx.outcome.done++;
			return `El aparato graba en cuanto termines de hablar. Contesta solo: «Dime el mensaje para ${name}».`;
		}
		case 'confirm_voice_message':
			if (!ctx.order.request.messages?.pending) return 'No hay ningún mensaje grabado esperando.';
			ctx.outcome.actions.push({ kind: 'voiceMessage', send: args.send === true });
			ctx.outcome.done++;
			return args.send === true ? 'Mandado.' : 'Borrado, no se manda.';
		case 'messages_settings': {
			const readAloud = typeof args.read_aloud === 'boolean' ? args.read_aloud : undefined;
			const sendAs = ['audio', 'texto', 'ambos'].includes(args.send_as as string)
				? (args.send_as as 'audio' | 'texto' | 'ambos')
				: undefined;
			ctx.outcome.actions.push({ kind: 'messagesSettings', readAloud, sendAs });
			ctx.outcome.done++;
			return [
				readAloud === undefined
					? ''
					: readAloud
						? 'Leerá los mensajes que lleguen.'
						: 'Ya no los leerá.',
				sendAs ? `Los de voz irán como ${sendAs === 'ambos' ? 'audio y texto' : sendAs}.` : ''
			]
				.join(' ')
				.trim();
		}
		case 'read_messages':
			ctx.outcome.actions.push({ kind: 'readMessages', audio: args.audio === true });
			ctx.outcome.done++;
			return args.audio === true
				? 'El aparato pone el audio. Contesta solo «Lo pongo».'
				: 'El aparato los lee. Contesta solo «Te los leo».';
		case 'call_phone': {
			const names = ctx.phoneContacts ?? [];
			const contact =
				typeof args.contact === 'number' && Number.isInteger(args.contact) ? args.contact : null;
			const number = typeof args.number === 'string' ? args.number.replace(/[^\d+]/g, '') : '';
			if (contact !== null && names[contact] !== undefined) {
				ctx.outcome.actions.push({ kind: 'dial', contact, name: names[contact] });
				return `Preparada la llamada a ${names[contact]}: la tablet espera que toque «Llamar».`;
			}
			if (number.replace('+', '').length >= 3) {
				const name =
					typeof args.name === 'string' && args.name.trim() ? args.name.trim() : undefined;
				ctx.outcome.actions.push({ kind: 'dial', number, ...(name ? { name } : {}) });
				return `Preparada la llamada al ${number}: la tablet espera que toque «Llamar».`;
			}
			return 'No está en los contactos de teléfono de este aparato ni has dicho un número.';
		}
		case 'companion_away': {
			const minutes = typeof args.minutes === 'number' ? args.minutes : null;
			const result = await companionAway(ctx.k, args.away === true, minutes);
			ctx.outcome.done++;
			return result;
		}
		case 'plug_switch': {
			const { result, done } = await switchByVoice(ctx.k, ctx.plugs, args);
			if (done) ctx.outcome.done++;
			return result;
		}
		case 'device_enrol': {
			if (!ctx.order.satellite) return 'Solo se abre diciéndoselo a un satélite.';
			const { result, done } = await enrolByVoice(ctx.k.familyId, ctx.order.satellite);
			if (done) ctx.outcome.done++;
			return result;
		}
		case 'device_manage': {
			if (!ctx.order.satellite) return 'Solo se abre diciéndoselo a un satélite.';
			const { result, done } = await manageByVoice(ctx.k.familyId, ctx.order.satellite);
			if (done) ctx.outcome.done++;
			return result;
		}
		case 'close_sessions': {
			// Only a satellite (#657): never a phone's voice, which a thief may have.
			if (!ctx.order.satellite) return 'Solo se cierran diciéndoselo a un satélite, en casa.';
			const { result, done } = await closeSessionsByVoice(
				ctx.order.satellite,
				await familyPeople(ctx.k),
				args,
				sameName
			);
			if (done) ctx.outcome.done++;
			return result;
		}
		case 'plugs_lock': {
			if (!ctx.order.satellite) return 'Solo se bloquean diciéndoselo a un satélite, en casa.';
			const { result, done } = await lockByVoice(ctx.order.satellite);
			if (done) ctx.outcome.done++;
			return result;
		}
		case 'plug_pause': {
			const { result, done } = await pauseByVoice(ctx.k, ctx.plugs, args);
			if (done) ctx.outcome.done++;
			return result;
		}
		case 'plug_skip': {
			const { result, done } = await skipByVoice(ctx.k, ctx.plugs, args);
			if (done) ctx.outcome.done++;
			return result;
		}
		case 'mark_dose': {
			const said = typeof args.name === 'string' ? args.name.trim() : '';
			// «La medicación», «las pastillas»: no name, all of them.
			const name = GENERIC_MEDICINE.test(said) ? '' : said;
			const who = typeof args.person === 'string' ? args.person.trim() : '';
			const times = (Array.isArray(args.times) ? args.times : [])
				.filter((t): t is string => typeof t === 'string' && t.trim() !== '')
				.map((t) => t.trim());
			const today = localDay();
			const soon = localTime(new Date(Date.now() + DOSE_EARLY_MIN * 60_000));
			const people = await familyPeople(ctx.k);
			let personId: string | null = null;
			if (who) {
				const person = people.find((p) => sameName(p.name, who));
				if (!person) return `No hay nadie en la familia que se llame «${who}».`;
				personId = String(person.id);
			} else if (ctx.k.userId && !ctx.order.satellite) {
				const me = await personOf(ctx.k, ctx.k.userId);
				if (me) personId = String(me);
			}
			const pending = (
				await dosesFor(
					ctx.k,
					await listMedication(ctx.k, personId ? Number(personId) : null),
					today
				)
			).filter((d) => !d.takenAt && (!name || sameName(d.name, name)));
			// Each time said: its own dose, or the one twelve hours apart («la de las nueve», at night).
			const due = times.length
				? times.flatMap((t) => {
						const exact = pending.filter((d) => d.time === t.padStart(5, '0'));
						return exact.length ? exact : pending.filter((d) => sameDoseTime(d.time, t));
					})
				: pending.filter((d) => d.time <= soon);
			const nameOf = (id: string) => people.find((p) => String(p.id) === id)?.name ?? 'alguien';
			const whose = [...new Set(due.map((d) => d.personId))];
			const at = times.length ? `de las ${times.join(' y ')}` : '';
			if (!due.length) {
				const what = [name && `«${name}»`, at].filter(Boolean).join(' ');
				const of = personId ? ` de ${nameOf(personId)}` : '';
				const left = pending.length
					? ` Sin marcar hoy quedan: ${pending.map((d) => `${nameOf(d.personId)}, ${doseText(d)} de las ${d.time}`).join('; ')}.`
					: ' No queda ninguna sin marcar hoy.';
				return `No hay ninguna toma${what ? ` ${what}` : ''}${of} por marcar${times.length ? ' hoy' : ' ahora'}.${left}`;
			}
			// Several people's, and no one said: whose, asked (it marks nothing yet).
			if (whose.length > 1) {
				const names = whose.map(nameOf);
				const which = [name, at].filter(Boolean).join(' ');
				ctx.outcome.options = names.slice(0, 4).map((n) => ({
					label: n,
					command: `${n} se ha tomado la medicación${which ? ` ${which}` : ''}`
				}));
				ctx.outcome.asked = `¿Quién se la ha tomado? ¿${names.slice(0, -1).join(', ')} o ${names.at(-1)}?`;
				return 'Pregunta hecha: no hagas nada más.';
			}
			const marked = [...new Map(due.map((d) => [`${d.medicationId}-${d.time}`, d])).values()];
			for (const d of marked) await markDose(ctx.k, d.medicationId, today, d.time, true);
			ctx.outcome.done++;
			return `Marcado como tomado, de ${nameOf(whose[0])}: ${marked.map((d) => `${doseText(d)} de las ${d.time}`).join(', ')}.`;
		}
		case 'forget_memory': {
			const id = Number(args.id);
			const gone = Number.isInteger(id) ? await forget(ctx.k, ctx.memoryOf, id) : null;
			if (!gone) return `No hay nada guardado con el número ${args.id} que pueda ver quien habla.`;
			ctx.outcome.done++;
			return `Olvidado: «${gone}».`;
		}
		case 'list_memories':
			return describeMemories(ctx.k, ctx.memoryOf);
		case 'take_note': {
			const text = typeof args.text === 'string' ? args.text : '';
			if (!(await addSaidNote(ctx.k, ctx.memoryOf, text))) return 'Falta qué apuntar.';
			ctx.outcome.done++;
			return `Nota guardada, ${ctx.memoryOf ? 'solo para quien habla' : 'para toda la casa'}.`;
		}
		case 'find_notes': {
			const text = (v: unknown) => (typeof v === 'string' ? v : null);
			return describeNotes(ctx.k, ctx.memoryOf, {
				words: text(args.words),
				fromDay: text(args.from_day),
				untilDay: text(args.until_day)
			});
		}
		case 'navigate_to': {
			const wanted = typeof args.destination === 'string' ? args.destination.trim() : '';
			if (!wanted) return 'Falta el destino.';
			// Their own first (#151): a route if one is asked for, then a place, then a route.
			const [places, routes] = await Promise.all([listSavedPlaces(ctx.k), listSavedRoutes(ctx.k)]);
			const savedRoute = findByName(routes, wanted);
			const savedPlace = findByName(places, wanted);
			if (savedRoute && (asksForRoute(wanted) || !savedPlace)) {
				ctx.outcome.actions.push({ kind: 'route', id: savedRoute.id });
				return `Su ruta «${savedRoute.name}», desde donde está: el mapa la traza y la va diciendo. Díselo corto.`;
			}
			if (savedPlace) {
				ctx.outcome.actions.push({
					kind: 'navigate',
					place: { label: savedPlace.name, at: savedPlace.at }
				});
				return `Ruta a ${savedPlace.name}, uno de sus sitios: el mapa la traza y la va diciendo. Díselo corto.`;
			}
			const place =
				foundPlace(ctx.k, wanted) ?? (await searchPlace(ctx.k, wanted, ctx.order.request.position));
			if (!place)
				return `No encuentro «${wanted}». Pídele que lo diga de otra forma (con el pueblo o la ciudad).`;
			ctx.outcome.actions.push({ kind: 'navigate', place });
			return `Ruta a ${place.label}: el mapa la traza y la va diciendo. Díselo corto.`;
		}
		case 'add_stop': {
			const wanted = typeof args.place === 'string' ? args.place.trim() : '';
			if (!wanted) return 'Falta dónde parar.';
			const reason =
				typeof args.reason === 'string' && args.reason.trim()
					? args.reason.trim().slice(0, 80)
					: null;
			const saved = findByName(await listSavedPlaces(ctx.k), wanted);
			const place = saved
				? { label: saved.name, at: saved.at }
				: (foundPlace(ctx.k, wanted) ??
					(await searchPlace(ctx.k, wanted, ctx.order.request.position)));
			if (!place)
				return `No encuentro «${wanted}». Pídele que lo diga de otra forma (con el pueblo o la ciudad).`;
			// No route on: where to stop is where to go.
			if (!ctx.order.request.navigation) {
				ctx.outcome.actions.push({ kind: 'navigate', place });
				return `No llevaba ruta: ruta a ${place.label}, como destino. Díselo corto.`;
			}
			ctx.outcome.actions.push({ kind: 'addStop', place, reason });
			return `Parada en ${place.label}${reason ? `, para ${reason}` : ''}, antes de su destino, que sigue siendo el mismo: el mapa recalcula la ruta. Díselo corto.`;
		}
		case 'find_places': {
			if (!isPoiKind(args.what)) return 'Ese tipo de sitio no se puede buscar.';
			const what = args.what;
			const town = typeof args.place === 'string' ? args.place.trim() : '';
			const position = ctx.order.request.position;
			const around = town ? (await searchPlace(ctx.k, town, position))?.at : position;
			if (!around)
				return town
					? `No encuentro «${town}». Pídele que lo diga de otra forma.`
					: 'Todavía no se sabe dónde está: el GPS no ha dado la posición.';
			const found = await orsFor(ctx.k).placesAround(around, what);
			keepFound(ctx.k, found);
			const from = town ? `de ${town}` : 'de aquí';
			if (!found.length)
				return `OpenStreetMap no tiene ningún sitio de «${what}» a menos de 2 km ${from} (puede que falte). Díselo${town ? ` y ofrécele parar en ${town} igualmente` : ''}.`;
			const lines = found.map(
				(p, i) =>
					`${i + 1}. ${p.name}, a ${distanceText(p.distance)} ${from}${p.hours ? `; horario de OpenStreetMap «${p.hours}»` : ''}`
			);
			return `Encontradas en OpenStreetMap (puede faltar alguna), la más cerca primero:\n${lines.join('\n')}\nDile las 2 o 3 primeras, muy corto: nombre y distancia (el horario, solo si importa y en palabras). Y pregúntale con ask dónde, una opción por sitio: label «Horno San José, 300 m»; command «${ctx.order.request.navigation ? 'Para en Horno San José' : 'Llévame a Horno San José'}», y detrás su para qué si lo dijo («… para comprar pan»).`;
		}
		case 'find_on_route': {
			if (!isPoiKind(args.what)) return 'Ese tipo de sitio no se puede buscar.';
			const what = args.what;
			const ahead = ctx.order.request.ahead;
			// No route on: around where we are.
			if (!ahead) return runTool('find_places', { what }, ctx);
			const km = Number(args.within_km);
			const upTo =
				Number.isFinite(km) && km > 0
					? Math.min(km * 1000, AHEAD_UP_TO_METRES)
					: ON_ROUTE_KM * 1000;
			const found = await orsFor(ctx.k).placesAlong(ahead, what, upTo);
			keepFound(ctx.k, found);
			if (!found.length)
				return `OpenStreetMap no tiene ningún sitio de «${what}» junto a la ruta en los próximos ${Math.round(upTo / 1000)} km (puede que falte). Díselo corto.`;
			const lines = found.map(
				(p, i) =>
					`${i + 1}. ${p.name}, a ${distanceText(p.distance)} por la ruta, ${(p.off ?? 0) < 150 ? 'junto a la carretera' : `a ${distanceText(p.off ?? 0)} de la carretera`}${p.hours ? `; horario de OpenStreetMap «${p.hours}»` : ''}`
			);
			return `Junto a la ruta, en OpenStreetMap (puede faltar alguno), el primero al que llega primero:\n${lines.join('\n')}\nSi pidió «la próxima», dile solo la primera y pregúntale con ask si para; si no, las 2 o 3 primeras, muy corto: nombre y a cuántos km. Una opción por sitio: label «Repsol, 12 km»; command «Para en Repsol», y detrás su para qué si lo dijo.`;
		}
		case 'remove_stop': {
			const stop = typeof args.stop === 'string' && args.stop.trim() ? args.stop.trim() : null;
			ctx.outcome.actions.push({ kind: 'removeStop', name: stop });
			return `${stop ? `Parada de ${stop} quitada` : 'Paradas quitadas'}; el destino sigue siendo el mismo: el mapa recalcula la ruta. Díselo corto.`;
		}
		case 'travel_time':
			return travelTime(ctx, args);
		case 'where_am_i': {
			const position = ctx.order.request.position;
			if (!position) return 'Todavía no se sabe dónde está: el GPS no ha dado la posición.';
			const label = await orsFor(ctx.k).whereIs(position);
			return label ? `Está en ${label}.` : 'No sé qué hay en ese punto.';
		}
		case 'take_photo':
			ctx.outcome.actions.push({ kind: 'photo' });
			return 'Foto hecha. Díselo en una palabra o dos.';
		case 'stop_navigation':
			ctx.outcome.actions.push({ kind: 'navigate', place: null });
			return 'Ruta quitada.';
		case 'add_to_shopping_list': {
			const items = Array.isArray(args.items)
				? args.items.filter((i: unknown): i is string => typeof i === 'string')
				: [];
			if (!items.length) return 'Falta qué añadir.';
			const added = await addItems(ctx.k, items.slice(0, 50));
			return added.length
				? `Añadido a la lista: ${added.join(', ')}.`
				: 'Ya estaba todo en la lista.';
		}
		case 'shopping_list': {
			const left = await toBuy(ctx.k);
			return left.length ? `En la lista: ${left.join(', ')}.` : 'La lista de la compra está vacía.';
		}
		case 'tick_off_shopping': {
			const wanted = typeof args.item === 'string' ? args.item : '';
			const done = wanted ? await tickOffByName(ctx.k, wanted) : null;
			return done ? `Tachado: ${done}.` : `«${wanted}» no está en la lista por comprar.`;
		}
		case 'add_expense': {
			if (kid) return 'Los gastos son cosa de los mayores.';
			const amount = args.amount === undefined || args.amount === null ? null : Number(args.amount);
			if (amount !== null && (!Number.isFinite(amount) || amount <= 0 || amount >= 1_000_000))
				return 'Importe no válido, en euros.';
			let total = amount === null ? null : Math.round(amount * 100);
			let what = typeof args.what === 'string' ? args.what.trim().slice(0, 120) : '';
			let category = isCategory(args.category) ? args.category : 'Otros';
			let lines: ExpenseLine[] = [];
			if (typeof args.favorite === 'string' && args.favorite.trim()) {
				const favorites = await favoriteExpenses(ctx.k);
				const asked = fold(args.favorite);
				const found =
					favorites.find((f) => fold(f.store) === asked) ??
					favorites.find((f) => fold(f.store).includes(asked) || asked.includes(fold(f.store)));
				if (!found)
					return favorites.length
						? `No hay un favorito «${args.favorite}». Los favoritos son: ${favorites.map((f) => f.store).join(', ')}.`
						: 'No hay gastos favoritos: se marcan en Gastos, con «☆ Guardar como favorito».';
				what = found.store;
				category = found.category;
				// Its lines only with its own amount: with another, they would not add up.
				if (total === null || total === found.total) lines = found.lines;
				total ??= found.total;
			}
			if (!what) return 'Falta en qué.';
			if (total === null) return `Falta cuánto, en euros: «${what}» no tiene importe guardado.`;
			const input = { date: today(), store: what, category, total, lines };
			await addExpense(ctx.k, input, 'voz');
			// Off the shopping list too, by its words only: no AI in the way of the answer (#451).
			const ticked = await tickOffBought(ctx.k, input, { ai: false });
			return `Apuntado en Gastos: ${what}, ${euros(total)} (${category}).${ticked.length ? ` Tachado de la lista: ${ticked.map((t) => t.text).join(', ')}.` : ''}`;
		}
		case 'add_income': {
			if (kid) return 'El dinero es cosa de los mayores.';
			const amount = Number(args.amount);
			if (!Number.isFinite(amount) || amount <= 0 || amount >= 1_000_000)
				return 'Importe no válido, en euros.';
			const input = parseIncomeInput({
				date: today(),
				concept: typeof args.what === 'string' ? args.what : '',
				category: isIncomeCategory(args.category) ? args.category : 'Otros',
				amount: Math.round(amount * 100)
			});
			if (!input) return 'Falta qué fue.';
			await addIncome(ctx.k, input, null);
			return `Apuntado en Dinero, en ingresos: ${input.concept}, ${euros(input.amount)} (${input.category}). La factura se añade en Dinero → Ingresos.`;
		}
		case 'add_event':
			if (kid) return 'La agenda la apuntan los mayores.';
			return addEventByVoice(ctx.k, args);
		case 'agenda':
			// A child, only theirs: by their name, as the family has them there.
			return agendaByVoice(ctx.k, args, kid ? ctx.order.who.name : null);
		case 'day_so_far':
			return daySoFarByVoice(ctx.k, ctx.satellite);
		case 'note_on_event':
			if (kid) return 'La agenda la apuntan los mayores.';
			return noteOnEventByVoice(ctx.k, args);
		case 'add_fridge_note': {
			const text = typeof args.text === 'string' ? args.text.trim() : '';
			if (!text) return 'Falta lo que dice el post-it.';
			const until = isUntilWord(args.until) ? untilDay(args.until) : null;
			await addNote(ctx.k, text, until);
			return `Post-it pegado en la nevera${until ? ` (${untilText(until)})` : ''}: «${text}».`;
		}
		case 'kitchen_mode':
			if (args.on === false && ctx.vistaLocked)
				return 'Esta pantalla está bloqueada: para salir de la Vista, mantén pulsado «Salir» tres segundos y suelta.';
			ctx.outcome.actions.push({ kind: 'kitchenMode', on: args.on !== false });
			// The timers that follow in this order, where it now is.
			if (ctx.cookHere) ctx.kitchen = args.on !== false;
			return args.on !== false ? 'Vista abierta: la pantalla no se apaga.' : 'Vista cerrada.';
		// Where it is said (a satellite's), or for who speaks.
		case 'set_alarm':
			return setAlarmByVoice(ctx.k, args, ctx.place, !ctx.withoutHouse);
		case 'change_alarm':
			return changeAlarmByVoice(ctx.k, args, ctx.satellite);
		case 'start_recipe': {
			const recipe = parseRecipe(args);
			if (typeof recipe === 'string') return recipe;
			const step = Math.min(Math.max(Number(args.step) || 1, 1), recipe.steps.length);
			ctx.outcome.actions.push({ kind: 'recipe', recipe, step: step - 1 });
			// The device puts the kitchen on with it: its first step's timer, there.
			if (ctx.cookHere) ctx.kitchen = true;
			return `Receta «${recipe.title}» en marcha en el dispositivo, en el paso ${step} de ${recipe.steps.length}.`;
		}
		case 'cook_saved_recipe': {
			const saved = await getRecipe(ctx.k, Number(args.id));
			if (!saved) return `No hay receta ${args.id} en el recetario.`;
			const recipe = parseRecipe(saved);
			if (typeof recipe === 'string') return recipe;
			ctx.outcome.actions.push({ kind: 'recipe', recipe, step: 0 });
			if (ctx.cookHere) ctx.kitchen = true;
			return [
				`Receta «${recipe.title}» (de ${saved.sourceName}) en marcha en el dispositivo, en el paso 1 de ${recipe.steps.length}.`,
				`Ingredientes: ${recipe.ingredients.join('; ') || 'no dichos'}.`,
				`Paso 1: ${recipe.steps[0]!.text}`
			].join('\n');
		}
		case 'search_recipe_sites': {
			if (typeof args.query !== 'string' || !args.query.trim()) return 'Falta qué buscar.';
			const site = Number.isInteger(args.site) ? Number(args.site) : undefined;
			const found = await searchRecipeSites(ctx.k, args.query, site, 6);
			return found.length
				? found.map((r) => `- ${r.title} (${r.site}): ${r.url}`).join('\n')
				: 'No hay ninguna con esas palabras en las webs favoritas.';
		}
		case 'cook_from_web': {
			const url = typeof args.url === 'string' ? args.url.trim() : '';
			// Only what the search found, not any address the model writes.
			if (!url || !(await isFavouritePage(ctx.k, url)))
				return 'Esa dirección no es de una web favorita: búscala antes con «search_recipe_sites».';
			const { id } = await importRecipe(ctx.k, url);
			return runTool('cook_saved_recipe', { id }, ctx);
		}
		case 'recipe_step': {
			if (!ctx.recipe) return 'No hay receta en marcha en este dispositivo.';
			const step = Number(args.step);
			if (!Number.isInteger(step) || step < 1) return 'Falta el número del paso, desde 1.';
			ctx.outcome.actions.push({ kind: 'recipeStep', step: step - 1 });
			return `La receta va por el paso ${step}.`;
		}
		case 'end_recipe':
			if (!ctx.recipe) return 'No hay receta en marcha en este dispositivo.';
			ctx.outcome.actions.push({ kind: 'endRecipe' });
			return 'Receta quitada.';
		case 'ask': {
			const options = (Array.isArray(args.options) ? args.options : [])
				.filter(
					(o): o is VoiceOption => typeof o?.label === 'string' && typeof o?.command === 'string'
				)
				.slice(0, 4);
			ctx.outcome.options = options;
			ctx.outcome.asked = typeof args.question === 'string' ? args.question : '¿Cuál?';
			return 'Pregunta hecha: no hagas nada más.';
		}
		default:
			return `No existe la herramienta «${name}».`;
	}
}

/**
 * What `find_places` found last, for each person (#312): «para en Horno San José» or «la segunda»
 * goes to that one, not to a search by its name. Forgotten after a while.
 */
/** How far ahead along the route `find_on_route` looks, if not said. */
const ON_ROUTE_KM = 50;

const lastFound = new Map<string, { until: number; places: FoundPlace[] }>();
const FOUND_FOR_MS = 15 * 60_000;

function keepFound(k: Kitchen, places: FoundPlace[]) {
	const now = Date.now();
	for (const [key, kept] of lastFound) if (kept.until < now) lastFound.delete(key);
	lastFound.set(`${k.familyId}:${k.userId}`, { until: now + FOUND_FOR_MS, places });
}

function foundPlace(k: Kitchen, said: string): Place | null {
	const kept = lastFound.get(`${k.familyId}:${k.userId}`);
	if (!kept || kept.until < Date.now()) return null;
	const place = findByName(kept.places, said);
	return place && { label: place.name, at: place.at };
}

/**
 * «¿Cuánto tardo a…?» (`travel_time`), anywhere, not only in the car: by car, from where we are (the
 * road mode's GPS, else the family's home, «Dónde vivís») or from where it says, to one of their
 * saved places or a place searched near the start. What was found is said back, to tell whether it
 * is the right one; no traffic (openrouteservice has none).
 */
async function travelTime(ctx: Turn, args: Record<string, unknown>): Promise<string> {
	const said = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
	const to = said(args.to);
	if (!to) return 'Falta adónde.';
	const fromSaid = said(args.from);
	// Each person's (#151): on a satellite, nobody's, so none.
	const saved = ctx.k.userId ? await listSavedPlaces(ctx.k) : [];
	const savedPlace = (name: string) => {
		const found = findByName(saved, name);
		return found ? { label: found.name, at: found.at } : null;
	};
	try {
		let from: { label: string; at: LngLat } | null = null;
		if (fromSaid) {
			from =
				savedPlace(fromSaid) ?? (await searchPlace(ctx.k, fromSaid, ctx.order.request.position));
			if (!from) return `No encuentro «${fromSaid}». Pídele que lo diga de otra forma.`;
		} else if (ctx.order.request.position) {
			from = { label: 'donde está ahora', at: ctx.order.request.position };
		} else {
			const home = await familyPlace(ctx.k);
			if (home) from = { label: `casa (${home.name})`, at: [home.lon, home.lat] };
		}
		if (!from)
			return 'No sé desde dónde: pregúntale desde qué pueblo o ciudad (la casa se pone en Ajustes → Familia, «Dónde vivís»).';
		// Not near the start, as «llévame a…» in the car: where one asks the time to is seldom near,
		// and near Vélez-Rubio «Sangonera la Seca» was a street of Lumbreras.
		let place: { label: string; at: LngLat } | null = savedPlace(to) ?? foundPlace(ctx.k, to);
		let note = '';
		if (!place) {
			const { what, town } = splitPlace(to);
			const ors = orsFor(ctx.k);
			if (town) {
				// The town among towns only (no street named after it), in Spain if there is one; then
				// what is in it, searched around it, and only there.
				const towns = await ors.searchTowns(town);
				const found = towns.find((t) => t.country === 'España') ?? towns[0];
				if (found) {
					const centre: LngLat = [found.lon, found.lat];
					const results = await ors.searchPlaces(what, centre);
					place = inTown(results, centre);
					console.info('[rutas] travel_time', {
						to,
						town: placeName(found),
						results: results.map((r) => r.label),
						chosen: place?.label ?? null
					});
					// Not on the map there (a restaurant OpenStreetMap lacks): up to the town itself.
					if (!place) {
						place = { label: placeName(found), at: centre };
						note = ` «${what}» no está en el mapa: es hasta el pueblo, ${found.name}; díselo.`;
					}
				}
			} else {
				// In Spain first: «Toledo» alone is first in Ohio.
				const spain = await ors.searchPlaces(to, null, 'ES');
				place = (spain.length ? spain : await ors.searchPlaces(to, null))[0] ?? null;
			}
		}
		if (!place)
			return `No encuentro «${to}». Pídele que lo diga de otra forma (con el pueblo o la ciudad).`;
		const route = await orsFor(ctx.k).drivingRoute([from.at, place.at]);
		const leave = leaveAt(said(args.leave_at));
		const arrive = new Date(leave.getTime() + route.duration * 1000);
		const hhmm = (d: Date) =>
			`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
		return `En coche desde ${from.label} hasta ${place.label}: ${durationText(route.duration)}, ${distanceText(route.distance)}, sin contar el tráfico; saliendo a las ${hhmm(leave)}, llega hacia las ${hhmm(arrive)}.${note} Díselo corto, sin hablar de herramientas: el tiempo y los km, y el sitio encontrado (nombre y pueblo) para que sepa si es ese; la hora de llegada solo si dijo cuándo sale o la pregunta. Si no es el sitio, que lo diga con el pueblo: «El Extremeño, Sangonera la Seca».`;
	} catch (err) {
		return `No se pudo calcular: ${err instanceof Error ? err.message : String(err)}`;
	}
}

/** «17:00» today (tomorrow, if it is already past), else now. */
function leaveAt(said: string): Date {
	const now = new Date();
	const match = /^(\d{1,2}):(\d{2})$/.exec(said);
	if (!match) return now;
	const at = new Date(now);
	at.setHours(Number(match[1]), Number(match[2]), 0, 0);
	if (at.getTime() < now.getTime() - 60_000) at.setDate(at.getDate() + 1);
	return at;
}

/** A place said, by openrouteservice: the nearest to where we are first, if it is known. */
async function searchPlace(k: Kitchen, said: string, near: LngLat | null) {
	const [place] = await orsFor(k).searchPlaces(said, near);
	return place ?? null;
}

/**
 * The weather, always from here (also with a house): the place said (one of theirs kept in Viajes, or a town), where the phone is (the road mode's GPS), or where
 * the family lives (Ajustes, «Dónde vivís»).
 */
async function cloudWeather(
	k: Kitchen,
	args: Record<string, unknown>,
	position: [number, number] | null
) {
	const asked = typeof args.place === 'string' ? args.place.trim() : '';
	let where: { lat: number; lon: number; name: string } | null = null;
	if (asked) {
		const place = await findWeatherPlace(k, asked);
		if (!place) return `No encuentro «${asked}». Díselo.`;
		where = { lat: place.lat, lon: place.lon, name: placeName(place) };
	} else if (position) {
		where = { lon: position[0], lat: position[1], name: 'donde está ahora' };
	} else {
		const home = await familyPlace(k);
		if (home) where = { lat: home.lat, lon: home.lon, name: placeName(home) };
	}
	if (!where)
		return 'No sé dónde está: pregúntale de qué pueblo o ciudad (se puede poner en Ajustes → Familia, «Dónde vivís»).';
	return `El tiempo en ${where.name}:\n${await forecast(where.lat, where.lon)}`;
}

/**
 * A timer said to the cloud (Hablar, the road mode): kept here, for who says it, on their phones
 * (a notice), or in the house if they say so (`house`).
 */
async function cloudTimer(name: string, args: Record<string, unknown>, ctx: Turn, me: string) {
	ctx.outcome.done++;
	if (name === 'cancel_timer') {
		const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : null;
		const count = await cancelTimers(ctx.k, me, label);
		return count ? `Quitados: ${count}.` : 'No había ninguno con ese nombre.';
	}
	const minutes = Number(args.minutes);
	if (!Number.isFinite(minutes) || minutes <= 0) return 'Falta cuántos minutos.';
	const seconds = Math.round(Math.min(minutes * 60, MAX_TIMER_SEC));
	const label = typeof args.label === 'string' ? args.label.trim().slice(0, 60) : '';
	const place = args.house === true ? 'casa' : 'movil';
	const timer = await startTimer(ctx.k, me, { label, seconds, place });
	return `Temporizador «${timer}» de ${seconds} segundos puesto: ${place === 'casa' ? 'sonará en toda la casa y avisará en su móvil' : 'avisará en su móvil'}.`;
}

const TIMER_TOOLS = new Set(['set_timer', 'prepare_timer', 'cancel_timer']);

/**
 * The kitchen's (#60): in the browser it is said in, as actions, as jellycartoon's hands do for
 * its devices (its hands.ts).
 */
function deviceTimer(name: string, args: Record<string, unknown>, ctx: Turn) {
	if (name === 'cancel_timer') {
		const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : null;
		ctx.outcome.actions.push({ kind: 'cancelTimer', label });
		return label ? `Quitado el temporizador «${label}».` : 'Quitados todos los temporizadores.';
	}
	const minutes = Number(args.minutes);
	if (!Number.isFinite(minutes) || minutes <= 0) return 'Falta cuántos minutos.';
	const seconds = Math.round(Math.min(minutes * 60, MAX_TIMER_SEC));
	const label = typeof args.label === 'string' ? args.label.trim().slice(0, 60) : '';
	if (name === 'set_timer') {
		ctx.outcome.actions.push({ kind: 'timer', label, seconds });
		return `Temporizador${label ? ` «${label}»` : ''} de ${seconds} segundos puesto en el dispositivo.`;
	}
	const trigger = typeof args.trigger === 'string' ? args.trigger.trim().slice(0, 100) : '';
	if (!trigger) return 'Falta cuándo tiene que arrancar.';
	ctx.outcome.actions.push({ kind: 'prepareTimer', label, seconds, trigger });
	return `Preparado${label ? ` «${label}»` : ''}: ${seconds} segundos cuando ${trigger}.`;
}

/** One of Seilide's satellites' (#296): at its place, for anyone in the room. */
async function satelliteTimer(
	name: string,
	args: Record<string, unknown>,
	ctx: Turn,
	place: AlarmPlace
) {
	ctx.outcome.done++;
	if (name === 'cancel_timer') {
		const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : null;
		const count = await cancelTimersAt(ctx.k, place, label);
		return count ? `Quitados: ${count}.` : 'No había ninguno con ese nombre.';
	}
	const minutes = Number(args.minutes);
	if (!Number.isFinite(minutes) || minutes <= 0) return 'Falta cuántos minutos.';
	const seconds = Math.round(Math.min(minutes * 60, MAX_TIMER_SEC));
	const label = typeof args.label === 'string' ? args.label.trim().slice(0, 60) : '';
	const timer = await startTimerAt(ctx.k, place, { label, seconds });
	return `Temporizador «${timer}» de ${seconds} segundos puesto: suena aquí, en el satélite, con un «din-don» y su nombre.`;
}

/** Said to the cloud, «set_timer» can ring in the house too. */
const HOUSE_ARG = {
	house: {
		type: 'boolean',
		description:
			'Solo si dice que suene en casa («avísame en casa»): suena en toda la casa. Si no, avisa en su móvil.'
	}
};

/** The minute of the day now, in the family's time (TZ, compose.prod.yaml). */
function minuteNow() {
	const now = new Date();
	return now.getHours() * 60 + now.getMinutes();
}

/**
 * Who they may call (#330), for the model: their family, then the linked ones, by name; it calls
 * by id, so two with the same name are told apart by their family.
 */
function callableLine(people: Callable[], car: boolean) {
	const who = people.map(
		(p) =>
			`${p.name}${p.family ? ` (de la familia ${p.family})` : ''}${p.notices ? '' : ' (sin avisos en su móvil: si no tiene Seilide abierta, no le suena ni le llega el aviso)'}: id ${p.userId}`
	);
	return `[${car ? 'A quién puede llamar, por Seilide (no por teléfono), con «call_person», y mandar su ubicación' : 'A quién puede mandar su ubicación'} con «share_location»: ${who.join('; ')}.]`;
}

/** «Manda mi ubicación a mamá», «comparte el viaje con papá» (#550): to one of `callableLine`. */
function shareLocationTool(people: Callable[]): Tool {
	return {
		type: 'function',
		function: {
			name: 'share_location',
			description:
				'Manda su ubicación a alguien de la lista: «manda mi ubicación a mamá», «dile a papá dónde estoy» (live false: dónde está ahora); «comparte el viaje con mamá», «que Pepe vea por dónde voy» (live true: en directo, hasta que llegue o lo deje). La primera vez la herramienta te dice que preguntes: hazlo y con su sí llámala otra vez igual. Si el nombre encaja con dos, pregunta cuál. Si no está en la lista, dile que no se la puede mandar desde aquí.',
			parameters: {
				type: 'object',
				properties: {
					id: {
						type: 'string',
						enum: people.map((p) => p.userId),
						description: 'Su id, de la lista.'
					},
					live: { type: 'boolean', description: 'En directo (el viaje), no solo dónde está ahora.' }
				},
				required: ['id', 'live'],
				additionalProperties: false
			}
		}
	};
}

/** «Deja de compartir el viaje» (#550, #81): only while it is shared. */
/**
 * Mensajes (#551), end-to-end encrypted: what they say never goes through here. The order says only
 * to whom; the device records the message apart, encrypts it and sends it with a «sí».
 */
function voiceMessageTool(people: Callable[]): Tool {
	return {
		type: 'function',
		function: {
			name: 'voice_message',
			description:
				'Mensajes de la familia (cifrados): «mándale un mensaje a papá», «manda un audio a la familia», «escríbele a la abuela». El aparato dice «Dime el mensaje» y graba aparte lo que diga después, que va cifrado: tú nunca pones ni repites el contenido. Si ya lo ha dicho en la orden («dile a papá que llego tarde»), avísale de que se lo pida otra vez el aparato para grabarlo. «A la familia», «al grupo», «avisa a la familia de que…»: to «familia».',
			parameters: {
				type: 'object',
				properties: {
					to: {
						type: 'string',
						enum: ['familia', ...people.map((p) => p.userId)],
						description: '«familia», o el id de la persona, de la lista.'
					}
				},
				required: ['to'],
				additionalProperties: false
			}
		}
	};
}

const confirmVoiceMessageTool: Tool = {
	type: 'function',
	function: {
		name: 'confirm_voice_message',
		description:
			'El mensaje grabado en el aparato espera su sí: «sí», «mándalo» → send true; «no», «bórralo», «déjalo» → send false.',
		parameters: {
			type: 'object',
			properties: { send: { type: 'boolean' } },
			required: ['send'],
			additionalProperties: false
		}
	}
};

const messagesSettingsTool: Tool = {
	type: 'function',
	function: {
		name: 'messages_settings',
		description:
			'Cómo lleva este aparato los mensajes de la familia: «léeme los mensajes que lleguen» / «deja de leerlos» (read_aloud); «mándalos como audio / como texto / los dos» (send_as). Solo lo que pida.',
		parameters: {
			type: 'object',
			properties: {
				read_aloud: { type: 'boolean' },
				send_as: { type: 'string', enum: ['audio', 'texto', 'ambos'] }
			},
			additionalProperties: false
		}
	}
};

const readMessagesTool: Tool = {
	type: 'function',
	function: {
		name: 'read_messages',
		description:
			'«¿Tengo mensajes?», «léeme los mensajes», «¿qué me ha dicho mamá?»: el aparato lee en voz alta los que no ha leído; tú no los ves, no digas qué dicen. «Pon el audio» (uno largo que el aparato anunció): audio true. Contesta solo que los lee o lo pone.',
		parameters: {
			type: 'object',
			properties: { audio: { type: 'boolean' } },
			additionalProperties: false
		}
	}
};

const stopSharingTool: Tool = {
	type: 'function',
	function: {
		name: 'stop_sharing',
		description:
			'Deja de compartir su viaje en directo: «deja de compartir», «que ya no vean dónde estoy».',
		parameters: { type: 'object', properties: {}, additionalProperties: false }
	}
};

/** «Llama a mamá» (#330): a call from the road mode, to one of `callableLine`. */
function callTool(people: Callable[]): Tool {
	return {
		type: 'function',
		function: {
			name: 'call_person',
			description:
				'Modo carretera: llama por Seilide a alguien de la lista de a quién puede llamar. «Llama a mamá», «llama a Pepe», «quiero hablar con la abuela». Si el nombre encaja con dos, pregunta cuál. Si pide «por teléfono», o no está en esta lista pero sí en los contactos de teléfono, es «call_phone». Si no está en ninguna, dile que no puede llamarle desde aquí.',
			parameters: {
				type: 'object',
				properties: {
					id: {
						type: 'string',
						enum: people.map((p) => p.userId),
						description: 'Su id, de la lista.'
					},
					say: SAY
				},
				required: ['id', 'say'],
				additionalProperties: false
			}
		}
	};
}

/** This device's phone contacts (#330), by their place: the number stays on the device. */
function phoneContactsLine(names: string[]) {
	return `[Este aparato llama también por teléfono, con su SIM («call_phone»): por su número en esta lista, o un número que diga. Contactos de teléfono: ${names.length ? names.map((n, i) => `${i}. ${n}`).join('; ') : 'ninguno'}.]`;
}

/** «Llama a la farmacia», «llama al 968…» (#330): a normal call, with the device's SIM. */
const phoneTool: Tool = {
	type: 'function',
	function: {
		name: 'call_phone',
		description:
			'Modo carretera: una llamada de teléfono normal, con la SIM de este aparato, a uno de sus contactos de teléfono o a un número que diga. «Llama a la farmacia», «llama al 968 12 34 56», «llama a mamá por teléfono». La tablet enseña un botón grande y quien conduce lo toca: no digas que ya está llamando, sino que toque «Llamar».',
		parameters: {
			type: 'object',
			properties: {
				contact: {
					type: 'integer',
					description: 'Su número en la lista de contactos de teléfono.'
				},
				number: {
					type: 'string',
					description:
						'El número de teléfono dicho, solo cifras (y + delante si lo dijo), si no es un contacto.'
				},
				name: { type: 'string', description: 'A quién es, si lo dijo, con un número.' },
				say: SAY
			},
			required: ['say'],
			additionalProperties: false
		}
	}
};

/** The road mode (#78): what is said while driving. */
const CAR =
	'[En el coche, conduciendo (modo carretera): solo audio, aquí. Nunca vídeo: si pide una serie, una película o un canal de televisión, dile que en el coche no se pone vídeo (no que no lo encuentras) y ofrécele música, radio o un podcast. Respuestas muy cortas: las oye quien conduce.]';

/** Routes and where we are: only where there is a map and a GPS, the road mode. */
const ONLY_IN_THE_CAR = new Set([
	'navigate_to',
	'find_places',
	'find_on_route',
	'add_stop',
	'remove_stop',
	'where_am_i',
	'stop_navigation',
	'take_photo',
	// Calls are made from the browser (#330); for now, by voice only while driving.
	'call_person',
	'call_phone'
]);

/**
 * The kitchen (#60): its mode, and cooking step by step. Seilide's own, in its Hablar: neither in
 * jellycartoon (whose orders come through /api/casa/voz) nor on a satellite, with no screen.
 */
export const KITCHEN_TOOLS = [
	'kitchen_mode',
	'start_recipe',
	'cook_saved_recipe',
	'search_recipe_sites',
	'cook_from_web',
	'recipe_step',
	'end_recipe'
];

/** Nothing to see, cook or watch while driving: not even offered to the AI. */
const NOT_IN_THE_CAR = new Set([
	'search_video',
	'series_episodes',
	'play_video',
	'send_clip',
	'prepare_timer',
	...KITCHEN_TOOLS
]);

/** As the AI would answer, for whoever asked: a satellite reads it aloud. */
const SAID_NO_KEY =
	'La familia no tiene clave de inteligencia artificial: ponla en los Ajustes de Seilide, en Conexiones, «IA».';

/** What the model chose to do first with an order, not done (`decideVoiceOrder`, for the evals). */
export interface VoiceDecision {
	/** Each tool it called, with its arguments (as it wrote them, if they do not parse). */
	calls: { name: string; args: Record<string, unknown> | string }[];
	/** What it wrote besides, if anything. */
	text: string | null;
	/** The tools it was offered there. */
	offered: string[];
	model: string;
	ms: number;
}

/**
 * An order from the house, done: what the device must do, and the sentence to read aloud. `k`: the
 * family's kitchen in the name of who speaks (none, a satellite: anyone in the room).
 */
export function runVoiceCommand(
	k: Kitchen,
	order: HouseVoiceOrder,
	/** Tools the device cannot do, not offered (the cloud's: no timers, no kitchen, no video yet). */
	without: string[] = [],
	/** Where it is said, for the AI, if it matters: what is not offered here, and why. */
	note: string | null = null,
	/** Said to the cloud: its timers kept here (`cloudTimer`), not the device's. */
	cloudTimers = false,
	/**
	 * False, without the house (`withoutHouse`, a family with none or one that does not answer):
	 * nothing of it is offered, and the order comes from here, not from it.
	 */
	withHouse = true
) {
	return voiceTurn(k, order, without, note, cloudTimers, withHouse, null);
}

/**
 * What the model would do first with an order, as runVoiceCommand asks it (the same prompt, the
 * same tools), but nothing done: no tool run, nothing kept of what was heard, nothing learned, no
 * rule told. For the evals (scripts/evals/voz.ts), against a family's data.
 */
export async function decideVoiceOrder(
	k: Kitchen,
	order: HouseVoiceOrder,
	without: string[] = [],
	note: string | null = null,
	cloudTimers = false,
	withHouse = true
): Promise<VoiceDecision> {
	let decision: VoiceDecision | null = null;
	await voiceTurn(k, order, without, note, cloudTimers, withHouse, (d) => (decision = d));
	if (!decision) throw new Error('El modelo no llegó a decidir');
	return decision;
}

async function voiceTurn(
	k: Kitchen,
	order: HouseVoiceOrder,
	without: string[],
	note: string | null,
	cloudTimers: boolean,
	withHouse: boolean,
	/** Only to see what it decides (`decideVoiceOrder`): told the first round, and nothing done. */
	decide: ((decision: VoiceDecision) => void) | null
): Promise<VoiceReply & { timing: VoiceTiming; language?: SatelliteLanguage }> {
	const started = performance.now();
	const { request, house, satellite } = order;
	const place: AlarmPlace | null =
		satellite && isAlarmPlace(`satelite:${satellite.id}`) ? `satelite:${satellite.id}` : null;
	// Where what it learns is kept (learned.ts): the satellite, or the person.
	const site = satellite ? `satelite:${satellite.id}` : k.userId ? `user:${k.userId}` : null;
	if (!decide) refreshStale(k);
	// Whose memory it sees: the person's and the house's; on a satellite, only the house's (memory.ts).
	const memoryOf = satellite ? null : k.userId;
	const kid = order.who.kid;
	const [
		apiKey,
		settings,
		recipes,
		sites,
		personStyle,
		me,
		learned,
		remembered,
		people,
		home,
		plugs,
		callable,
		companion,
		musicFrom,
		{ heard, answer: language },
		voice,
		familySources
	] = await Promise.all([
		openRouterKey(k),
		voiceSettings(k),
		listRecipes(k),
		listRecipeSites(k),
		k.userId && !satellite ? personVoiceStyle(k, k.userId) : null,
		k.userId && !satellite ? personOf(k, k.userId) : null,
		recallLearned(k, site, request.text),
		kid ? null : recallMemories(k, memoryOf, request.text),
		familyPeople(k),
		familyPlace(k),
		// The family's smart plugs (#396): what each is doing and has used. Failing, none.
		kid ? null : plugsForVoice(k).catch(() => null),
		// Who they may call (#330, only in the car) or send their location to (#550). Failing, no one.
		k.userId && !satellite ? calls.callable(k.userId).catch(() => []) : [],
		// «Compañía» (#469): «me voy» and «ya estoy aquí», said to a satellite.
		satellite ? companionOn(k) : false,
		// Where their music comes from (#534, phase 3): a satellite, the house's.
		satellite ? 'casa' : musicSourceOf(k).catch(() => 'casa' as const),
		// What it answers in (#647): a satellite's, as Ajustes says; Spanish everywhere else.
		satellite ? languagesOf(k, satellite.id).catch(() => SPANISH) : SPANISH,
		// What it is called (#690).
		satelliteVoiceOf(k),
		// The family's sources (#711, Reglas → Fuentes): read through «do_now», before the web (#373).
		kid ? [] : listSources(k).catch(() => [])
	]);
	/**
	 * The language its answer is in (#647): the one it answers in; «como le hablen», the one the
	 * model says it answered in (`answer_language`), none if it did not say.
	 */
	let answeredIn: SatelliteLanguage | null = language === 'auto' ? null : language;
	const noteLanguage = (args: { answer_language?: unknown } | null) => {
		if (language === 'auto' && isSatelliteLanguage(args?.answer_language))
			answeredIn = args.answer_language;
	};
	// The family's own bucket as their source: the house's music is not offered (nor its library).
	const houseMusic = musicFrom === 'casa';
	if (!houseMusic) without = [...without, 'search_music', 'play_music'];
	// Always there, short: who the family is and where it lives.
	const profile = people.length
		? `[La familia: ${people.map((p) => p.name).join(', ')}.${home ? ` Vivís en ${placeName(home)}.` : ''}]`
		: null;
	// In the «horas de silencio» (not in the car): one short sentence, as to someone in bed.
	const quietNow = Boolean(
		settings.quiet && !request.car && inQuietHours(settings.quiet, minuteNow())
	);
	const timersOf = cloudTimers && !satellite ? me : null;
	const timersAt = cloudTimers && satellite ? place : null;
	// Seilide's Hablar (#60): with its kitchen mode on, the browser's timers, as at home.
	const cookHere = cloudTimers && !satellite && !request.car;
	const kitchen = cookHere && request.kitchen;
	// Said to the cloud by someone not among its people: no one to keep them for, but the kitchen.
	if (cloudTimers && !timersOf && !timersAt && !cookHere)
		without = [...without, 'set_timer', 'cancel_timer'];
	if (!withHouse)
		without = [
			...without,
			...ONLY_THE_HOUSE.filter((name) => !(cookHere && name === 'prepare_timer'))
		];
	const [alarmLines, timerLines, houseTimerLines, weather] = await Promise.all([
		describeAlarms(k, me),
		timersOf && !kitchen ? describeTimersOf(k, timersOf) : request.timers,
		// A satellite has them among its own (api/voice/command).
		satellite ? [] : describeHouseTimers(k),
		// At home's, with each order (home-weather.ts); in the car, where it is, by `get_weather`.
		request.car ? null : homeWeather(home)
	]);
	const timing: VoiceTiming = { prepareMs: Math.round(performance.now() - started), rounds: [] };
	const outcome: Outcome = { actions: [], options: [], asked: null, done: 0, usedLearned: [] };
	const siteKey = site && `${k.familyId}:${site}`;
	const assumed = siteKey && assumedNote(siteKey);
	const reply = (raw: string, expectsAnswerSaid = false) => {
		// Its earlier answers carry «[Usó: …]» (assistantTurn): never said aloud if it copies it.
		const text = raw.replace(USED_TAG, '') || raw;
		// Ending in a question, it waits for the answer even if the model forgot to say so (#361).
		const expectsAnswer = expectsAnswerSaid || endsAsking(text);
		// Only those the order has to do with: the model also says it of a «para».
		const used = (learned?.picked ?? []).filter(
			(l) => outcome.usedLearned.includes(l.id) && sharesWords(request.text, l)
		);
		// What was put on would be heard as the correction: then only with the word.
		const sounding = putOn(timing);
		const said = {
			...replyOf(text, outcome, expectsAnswer),
			...(used.length && !expectsAnswer && !sounding ? { listenAfter: true } : {}),
			used: toolsUsed(timing)
		};
		if (used.length)
			countHits(
				k,
				used.map((l) => l.id)
			);
		if (!kid) {
			// The rules that wait for what is said (#331, phase 4): «cuando diga que pongo la lavadora».
			// Not the order that makes a rule: «cuando vuelva del viaje…» is not «ya he vuelto».
			if (!timing.rounds.some((r) => r.tools.includes('create_rule')))
				ruleEvent(k, 'dicho', request.text, satellite ? null : k.userId);
			// Kept two weeks, to see what repeats (#331, phase 7); and, if the family has it on, queued to
			// learn from once the voice is quiet (phase 6, learn.ts), unless the order itself kept or
			// forgot something.
			const learn =
				settings.learn &&
				request.text.trim().length >= HEARD_MIN_CHARS &&
				!timing.rounds.some((r) => r.tools.some((t) => ASKED_TO_KEEP.has(t)));
			void keepHeard(k, satellite ? null : k.userId, request.text, { answer: text, learn }).catch(
				(err) => console.warn('[voz] no se ha guardado lo dicho:', err)
			);
		}
		const answered = siteKey && afterOrder(siteKey, request.text, said, used);
		if (answered && apiKey && site)
			learnFrom(
				k,
				apiKey,
				site,
				satellite?.name ?? (order.who.name || 'Alguien de casa'),
				answered
			).catch((err) => console.warn('[voz] no se ha aprendido:', err));
		return { ...said, timing, ...(satellite && answeredIn ? { language: answeredIn } : {}) };
	};
	if (!apiKey) {
		if (decide) throw new Error('La familia no tiene clave de OpenRouter');
		return reply(SAID_NO_KEY);
	}

	const messages: ToolChatMessage[] = [
		{
			role: 'system',
			content: [
				{
					type: 'text',
					text: instructions({
						library: houseMusic ? house.library : [],
						playlists: houseMusic ? house.playlists : [],
						house: house.speakers,
						salon: house.salon,
						historyRules: house.historyRules,
						keepHistory: house.keepHistory,
						recipes,
						sites: sites.map(({ id, name, host }) => ({ id, name, host })),
						style: settings.style,
						learns: settings.learn,
						language,
						name: assistantNameOf(voice),
						web: settings.web.on
					}),
					// For an hour: orders come minutes apart, not seconds; warm.ts keeps it warm.
					cache_control: { type: 'ephemeral', ttl: '1h' }
				}
			]
		},
		...request.history,
		{
			role: 'user',
			content: [
				{ type: 'text', text: `[${house.today}]` },
				{
					type: 'text',
					text: satellite
						? `[Te habla alguien de la casa desde «${satellite.name}», un satélite de voz sin pantalla: no sabes quién es, así que sin nombres; tampoco hay historial de lo que ve cada uno. ${satellite.ownSpeaker ? `La música y la radio de la casa suenan también en su altavoz: «aquí» es solo esta habitación; toda la casa si lo pide. Vídeos no: de un capítulo, solo el audio.` : 'El satélite no pone música, radio ni vídeos: aquí es toda la casa, y de un capítulo solo el audio.'} Los temporizadores y las alarmas que pongas desde aquí suenan donde contesta el satélite, con un «din-don» y su nombre, así que dales un nombre que se entienda al oírlo («pedir cita en la peluquería»); son de la casa, salvo que diga para quién.]`
						: `[Te habla: ${order.who.name}.${personStyle ? ` Cómo quiere que le hables (solo el tono, como el carácter de la casa): «${personStyle}».` : ''}]`
				},
				{ type: 'text', text: house.sounding },
				{
					type: 'text',
					text: satellite
						? `[Temporizadores y alarmas: ${[...house.timers, ...alarmLines].join('; ') || 'ninguno'}.]`
						: `[Temporizadores ${timersOf && !kitchen ? 'suyos' : 'aquí'}: ${timerLines.length ? timerLines.join('; ') : 'ninguno'}.]${houseTimerLines.length ? ` [Temporizadores de toda la casa (suenan en los satélites; se quitan con «cancel_timer» y house_timer): ${houseTimerLines.join('; ')}.]` : ''} [Alarmas (de la casa y suyas; suenan en toda la casa o en un satélite): ${alarmLines.length ? alarmLines.join('; ') : 'ninguna'}.]`
				},
				...(request.recipe
					? [{ type: 'text' as const, text: `[Receta en marcha aquí:\n${request.recipe}]` }]
					: []),
				...(house.watching ? [{ type: 'text' as const, text: house.watching }] : []),
				...(request.car
					? [
							{ type: 'text' as const, text: CAR },
							{
								type: 'text' as const,
								text: `[Ruta: ${request.navigation ?? 'ninguna'}.]`
							},
							...(request.trip
								? [{ type: 'text' as const, text: `[Viaje hasta ahora: ${request.trip}.]` }]
								: [])
						]
					: []),
				...(note ? [{ type: 'text' as const, text: note }] : []),
				...(learned ? [{ type: 'text' as const, text: learned.text }] : []),
				...(assumed ? [{ type: 'text' as const, text: assumed }] : []),
				...(profile ? [{ type: 'text' as const, text: profile }] : []),
				...(weather
					? [
							{
								type: 'text' as const,
								text: `[El tiempo en casa, de Open-Meteo, para contestar sin «get_weather»:\n${weather}]`
							}
						]
					: []),
				...(plugs ? [{ type: 'text' as const, text: plugs.line }] : []),
				...(callable.length
					? [{ type: 'text' as const, text: callableLine(callable, Boolean(request.car)) }]
					: []),
				// A voice message recorded in the device (#551), waiting: «sí» is its.
				...(request.messages?.pending
					? [
							{
								type: 'text' as const,
								text: `[En el aparato hay un mensaje grabado para ${request.messages.pending} esperando su sí: «sí», «mándalo», «no», «bórralo» son «confirm_voice_message».]`
							}
						]
					: []),
				...(request.car && request.phoneContacts
					? [{ type: 'text' as const, text: phoneContactsLine(request.phoneContacts) }]
					: []),
				...(remembered ? [{ type: 'text' as const, text: remembered }] : []),
				...(quietNow
					? [
							{
								type: 'text' as const,
								text: `[Son horas de silencio en casa (de ${settings.quiet!.from} a ${settings.quiet!.to}): seguramente se acaba de despertar o está en la cama. Contesta en una sola frase muy corta, con lo que pide y nada más: sin contar lo que suena, sin ofrecer nada.]`
							}
						]
					: []),
				// The language, again with each order (#647): only in the instructions, which are in
				// Spanish, an order said in Spanish was answered in Spanish.
				...(languageLine(language)
					? [{ type: 'text' as const, text: languageLine(language)! }]
					: []),
				{ type: 'text', text: request.text }
			]
		}
	];
	// The same tools from one order to the next on a device, whatever is going on (a trip shared, a
	// message waiting, something learned): the cache is the prompt's beginning, the tools and then the
	// instructions, and one that came and went would change it. Each says so if there is nothing to do.
	const available = [
		...tools(house.speakers, house.rooms, house.salon, house.clipMinutes),
		...(house.tools as Tool[]),
		messageTool,
		...(kid
			? []
			: ruleTools(
					Boolean(satellite),
					familySources.map((x) => x.def)
				)),
		...(kid ? [] : [markDoseTool]),
		...(kid ? [] : [plannedTripsTool]),
		...(plugs ? [plugSwitchTool, plugPauseTool, plugSkipTool] : []),
		// Only to a satellite (#643): it opens its own window, and only having heard it.
		...(plugs && satellite ? [deviceEnrolTool, deviceManageTool, plugsLockTool] : []),
		...(satellite ? [closeSessionsTool] : []),
		...(companion ? [companionAwayTool] : []),
		...(callable.length ? [callTool(callable), shareLocationTool(callable)] : []),
		...(k.userId && !satellite ? [stopSharingTool] : []),
		// Mensajes (#551): only where this device has them on.
		...(request.messages?.on && !satellite
			? [voiceMessageTool(callable), messagesSettingsTool, readMessagesTool]
			: []),
		...(request.messages?.on && !satellite ? [confirmVoiceMessageTool] : []),
		...(request.car && request.phoneContacts ? [phoneTool] : []),
		usedLearnedTool,
		...(kid ? [] : memoryTools(Boolean(satellite))),
		...(kid ? [] : [newsTool]),
		...(settings.web.on ? [webSearchTool(settings.web.hints)] : []),
		converseTool
	]
		.map((t) =>
			timersOf && withHouse && t.function.name === 'set_timer'
				? {
						...t,
						function: {
							...t.function,
							parameters: {
								...t.function.parameters,
								properties: { ...(t.function.parameters.properties as object), ...HOUSE_ARG }
							}
						}
					}
				: t
		)
		.filter(
			(t) =>
				!without.includes(t.function.name) &&
				(request.car ? !NOT_IN_THE_CAR.has(t.function.name) : !ONLY_IN_THE_CAR.has(t.function.name))
		);
	available.push(answerToolIn(language));
	// «Como le hablen» (#647): each way of answering also says which language it is in, for its voice.
	if (language === 'auto')
		for (const [i, t] of available.entries())
			if (
				ANSWERS.has(t.function.name) ||
				'say' in ((t.function.parameters.properties as object | undefined) ?? {})
			)
				available[i] = withAnswerLanguage(t, heard);
	const turn: Turn = {
		k,
		order,
		outcome,
		recipe: request.recipe,
		satellite: Boolean(satellite),
		place,
		timersOf,
		timersAt,
		cookHere,
		kitchen,
		vistaLocked: request.vistaLocked === true,
		apiKey,
		settings,
		houseTools: new Set(house.tools.map((t) => t.function.name)),
		withoutHouse: !withHouse,
		memoryOf,
		plugs: plugs?.plugs ?? [],
		callable,
		phoneContacts: request.car ? request.phoneContacts : undefined
	};

	// All the family's to the same provider, where the cache is; a satellite's beginning, kept for
	// the next wake word to warm (warm.ts).
	const session = `voz:${k.familyId}`;
	if (satellite)
		rememberPrefix(k, `satelite:${satellite.id}`, {
			model: settings.model,
			session,
			system: messages[0]!,
			tools: available
		});

	const availableNames = new Set(available.map((t) => t.function.name));
	// Asked again once if it answers only «[Usó: …]» (onlyUsedTag).
	let toldOnlyTag = false;
	const askAgainOnlyTag = (said: string | null) => {
		if (toldOnlyTag || decide) return false;
		toldOnlyTag = true;
		timing.rounds.at(-1)!.tools.push('solo la etiqueta');
		messages.push({ role: 'assistant', content: said ?? '' });
		messages.push({ role: 'user', content: [{ type: 'text', text: SAID_ONLY_TAG }] });
		return true;
	};
	for (let round = 0; round < MAX_ROUNDS; round++) {
		const asked = performance.now();
		let answer: Awaited<ReturnType<typeof chatWithTools>>;
		try {
			answer = await chatWithTools({
				apiKey,
				label: `Voz: «${request.text}»`,
				model: settings.model,
				fallbackModel: FALLBACK_VOICE_MODEL,
				messages,
				tools: available,
				think: false,
				toolChoice: 'required',
				session
			});
			if (answer.fellBack && !decide) voiceFellBack(k.familyId, answer.fellBack);
		} catch (err) {
			if (!decide && err instanceof Error && creditProblem(err.message))
				return reply(SAID_NO_CREDIT);
			throw err;
		}
		timing.rounds.push({
			ms: Math.round(performance.now() - asked),
			prompt: answer.usage?.prompt_tokens ?? 0,
			cached: answer.usage?.prompt_tokens_details?.cached_tokens ?? 0,
			completion: answer.usage?.completion_tokens ?? 0,
			tools: answer.toolCalls.map((c) => c.function.name)
		});
		// Its calls written as text (Haiku 5.5 without `tool_choice`, 2026-12-04): made, as if called.
		if (!answer.toolCalls.length) {
			const leaked = leakedCalls(answer.content, availableNames);
			if (leaked.length) {
				answer = { ...answer, content: null, toolCalls: leaked };
				// In the log, told apart from a real call.
				timing.rounds.at(-1)!.tools = leaked.map((c) => `${c.function.name} (escrita)`);
			}
		}
		if (decide) {
			decide({
				calls: answer.toolCalls.map((c) => {
					let args: Record<string, unknown> | string = c.function.arguments;
					try {
						args = JSON.parse(c.function.arguments || '{}');
					} catch {
						// As written.
					}
					return { name: c.function.name, args };
				}),
				text: answer.content,
				offered: [...availableNames],
				model: answer.fellBack ? FALLBACK_VOICE_MODEL : settings.model,
				ms: timing.rounds.at(-1)!.ms
			});
			return { ...replyOf('', outcome, false), timing };
		}
		// Text instead of its `answer` (a model that ignores `required`, or asked without it, as
		// Haiku 5.5 since 2026-10-29): said without tags, and awaited only if it asks with a «?».
		if (!answer.toolCalls.length) {
			if (onlyUsedTag(answer.content) && askAgainOnlyTag(answer.content)) continue;
			const text = withoutTags(answer.content ?? '') || 'Hecho.';
			return reply(text, text.includes('?'));
		}
		const calls = answer.toolCalls.filter((c) => !noteUsedLearned(c, outcome));
		// A question to think about: the conversation's model answers it, and that is the reply. If
		// it cannot, this one is told so, and answers itself.
		const handed = calls.find((c) => c.function.name === 'converse');
		if (handed) {
			let question = request.text;
			try {
				const args = JSON.parse(handed.function.arguments || '{}');
				if (typeof args.question === 'string' && args.question.trim()) question = args.question;
				noteLanguage(args);
			} catch {
				// What was said, as it is.
			}
			const thinking = performance.now();
			try {
				const text = await converse({
					apiKey,
					language: answeredIn ?? language,
					model: settings.conversationModel,
					question,
					history: request.history,
					context: [
						`[${house.today}]`,
						satellite
							? '[Te habla alguien de la casa desde un satélite de voz: no sabes quién es.]'
							: `[Te habla: ${order.who.name}.${personStyle ? ` Cómo quiere que le hables: «${personStyle}».` : ''}]`,
						...(settings.style ? [`[El carácter de la casa: «${settings.style}».]`] : [])
					]
				});
				timing.rounds.push({
					ms: Math.round(performance.now() - thinking),
					prompt: 0,
					cached: 0,
					completion: 0,
					tools: ['converse']
				});
				return { ...reply(text, text.endsWith('?')), deep: true };
			} catch (err) {
				if (err instanceof Error && creditProblem(err.message)) return reply(SAID_NO_CREDIT);
				console.warn('[voz] el modelo para conversar no ha podido; contesta el de siempre', err);
				messages.push({ role: 'assistant', content: answer.content, tool_calls: [handed] });
				messages.push({
					role: 'tool',
					tool_call_id: handed.id,
					content: 'No ha podido contestar. Contesta tú con «answer», en una o dos frases.'
				});
				continue;
			}
		}
		const [only] = calls;
		if (calls.length === 1 && only!.function.name === 'answer') {
			let args: { text?: unknown; expects_answer?: unknown; answer_language?: unknown } = {};
			try {
				args = JSON.parse(only!.function.arguments || '{}');
			} catch {
				// Unreadable: «Hecho.», as with no text.
			}
			if (typeof args.text === 'string' && onlyUsedTag(args.text) && askAgainOnlyTag(args.text))
				continue;
			noteLanguage(args);
			const text = typeof args.text === 'string' && args.text.trim() ? args.text : 'Hecho.';
			return reply(text, args.expects_answer === true);
		}
		messages.push({ role: 'assistant', content: answer.content, tool_calls: answer.toolCalls });
		// Each call done gives the device something to do; a failed one says why, and gives nothing.
		const said: string[] = [];
		let oneRound = true;
		// Something slow among them (searching the web): a satellite that waits says its phrase now.
		startingTools(
			answer.toolCalls.map((call) => {
				let args: Record<string, unknown> = {};
				try {
					args = JSON.parse(call.function.arguments || '{}');
				} catch {
					// Unreadable: as with none.
				}
				return { name: call.function.name, args };
			})
		);
		for (const call of answer.toolCalls) {
			// Noted above: nothing to do.
			if (call.function.name === 'used_learned') {
				messages.push({ role: 'tool', tool_call_id: call.id, content: 'Anotado.' });
				continue;
			}
			const before = outcome.actions.length + outcome.done;
			let result: ToolResult;
			// With others, before knowing what they did: given again after their results.
			if (call.function.name === 'answer') {
				messages.push({
					role: 'tool',
					tool_call_id: call.id,
					content: 'Aún no: contesta con «answer» sola, después de ver lo que han hecho las demás.'
				});
				continue;
			}
			try {
				const args = JSON.parse(call.function.arguments || '{}');
				noteLanguage(args);
				if (typeof args.say === 'string' && args.say.trim()) said.push(args.say.trim());
				else oneRound = false;
				result = await runTool(call.function.name, args, turn);
			} catch (err) {
				result = `Error: ${err instanceof Error ? err.message : String(err)}`;
			}
			messages.push({ role: 'tool', tool_call_id: call.id, content: result });
			if (!ONE_ROUND.has(call.function.name) || outcome.actions.length + outcome.done === before)
				oneRound = false;
		}
		if (outcome.asked) return reply(outcome.asked, true);
		if (oneRound && said.length) return reply(said.join(' '));
	}
	// Nothing done: listened to again, to say it another way.
	const done = outcome.actions.length + outcome.done > 0;
	return reply(done ? 'Hecho.' : 'No he sabido hacerlo. Dímelo de otra forma.', !done);
}

/** A `used_learned` call: its numbers noted in `outcome`. */
function noteUsedLearned(
	call: { function: { name: string; arguments: string } },
	outcome: Outcome
) {
	if (call.function.name !== 'used_learned') return false;
	try {
		const { ids } = JSON.parse(call.function.arguments || '{}');
		if (Array.isArray(ids))
			for (const id of ids) if (Number.isInteger(id)) outcome.usedLearned.push(id);
	} catch {
		// Unreadable: as if not said.
	}
	return true;
}

const replyOf = (text: string, outcome: Outcome, expectsAnswer: boolean): VoiceReply => ({
	reply: text.trim(),
	actions: outcome.actions,
	options: outcome.options,
	expectsAnswer
});
