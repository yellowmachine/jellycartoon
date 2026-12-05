import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { addDays, dayName, localDay, localTime } from 'comun/agenda.ts';
import { OWN_WORDS } from 'comun/own-words.ts';
import { rule } from '#lib/server/db/schema.ts';
import {
	agendaBetween,
	agendaPeople,
	familyAccounts,
	familyPeople,
	personOf
} from '#lib/server/agenda/agenda.ts';
import { familyPlace, openRouterKey } from '#lib/server/family-settings.ts';
import { familyHasHouse, sendHouse } from '#lib/server/house.ts';
import type { Sounding, SoundingNow } from 'comun/sounding.ts';
import { dosesFor, listMedication } from '#lib/server/medication.ts';
import { hoursAhead, type HourAhead } from 'comun/weather.ts';
import {
	fridgeState,
	houseKitchen,
	type Kitchen,
	kitchenOf,
	wholeFamilyKitchen
} from '#lib/server/fridge.ts';
import { keepQuietly, tell } from '#lib/server/inbox.ts';
import { bySatellite, heldRuleIds } from '#lib/server/plugs/held-rules.ts';
import type { RuleDone } from 'comun/plug-rules.ts';
import { startTimerAt } from '#lib/server/alarms/alarms.ts';
import { listMemories, remember } from '#lib/server/memory.ts';
import { completeJson, DEFAULT_MODEL, guessCost } from '#lib/server/openrouter.ts';
import { inBackground } from '#lib/server/ai-lane.ts';
import { listenRules, type Bought, type EventKind } from '#lib/server/rule-events.ts';
import { familySatellites, sayOnSatellites } from '#lib/server/satellites.ts';
import { inQuietHours } from '#lib/server/voice/quiet-check.ts';
import { parseClock } from 'comun/clock.ts';
import { listPlannedTrips } from '#lib/server/trips/planned.ts';
import { hasWords } from '#lib/server/voice/learned.ts';
import {
	awayOn,
	dueIn,
	fits,
	boughtWhy,
	doneKey,
	fittingAll,
	LATE_MINUTES,
	matchKey,
	pastItsMoment,
	MAX_CHAIN,
	minutesOf,
	momentOf,
	sameName,
	weatherFor,
	waitsFor,
	placeFits,
	placeWhy,
	plugFits,
	plugWhy,
	type DoneEvent,
	type Fitted,
	type PlaceHappened,
	type PlugHappened,
	type Rule,
	type Trip,
	type World,
	type Step,
	walk
} from '#lib/server/rule-check.ts';
import {
	DRAFT_ID,
	simulate,
	whenSaid,
	withIfs,
	type Deduced,
	type WhatIf
} from '#lib/server/rule-sim.ts';
import { voiceSettings } from '#lib/server/voice/settings.ts';
import { solarState } from '#lib/server/energy/solar.ts';
import { PlugOffline, PlugRefused } from '#lib/server/plugs/hub.ts';
import { askSatellite, HEAT_MS, plugsOf, setPausedIn, switchIn } from '#lib/server/plugs/plugs.ts';
import { expect as expectCause, satelliteSwitched, unexpect } from '#lib/server/plugs/cause.ts';
import type { CauseInput } from '#lib/plug-cause.ts';
import { sensorsIn } from '#lib/server/plugs/sensors.ts';
import { PLUG_KINDS } from '#lib/plugs.ts';
import { EXPENSE_CATEGORIES } from 'comun/expenses.ts';
import { proposeExpense } from '#lib/server/propose-expense.ts';
import { owntracksPlaceNames } from '#lib/server/owntracks/places.ts';
import { owntracks } from '#lib/server/owntracks/owntracks.ts';
import {
	MAX_PLUG_MIN,
	MAX_RULE,
	plugSaid,
	plugVerb,
	ruleSaid,
	RULE_SCHEMA,
	specOf,
	type RulePlug,
	type RuleSpec,
	type TranslatedRule,
	type RuleAct,
	type RuleAsk,
	type AskValue,
	type Deduction,
	actsOf,
	actsSaid,
	conditionsIn,
	simpleOf,
	MAX_ACTS,
	MAX_ASKS,
	MAX_NODES
} from '#lib/rules.ts';
import { askHouse, HouseProblem } from '#lib/server/house.ts';
import { forgetQueue, soundingQueue } from '#lib/server/music-now.ts';
import { ownSongNames } from '#lib/server/own-music-names.ts';
import type { HouseSong, QueueSave } from 'comun/music.ts';

export { sameName, type Rule };

/**
 * The family's rules (#331, phases 2 and 3): said by voice or written in Ajustes, understood by
 * the AI once (`translateRule`), and then checked by the server itself, without it. Each one is
 * looked at when something happens (a post-it, something remembered: `onEvent`, through
 * rule-events.ts) or by the clock (an agenda event, a trip, a time of day, a dose not marked:
 * `checkTimedRules`, every minute; the weather, every half hour); if what it needs holds, it tells
 * whom it says in their «Buzón» and on their phones (inbox.ts), with why. Each time once
 * (`fired`). What its words do not find is asked by its meaning (`fits`): of OpenRouter, or of
 * the house's Ollama if it fails. A person's, only theirs, as their memory; the house's,
 * everyone's. Whether they hold, in rule-check.ts, in a «world» (#389): here the real one, now;
 * and `simulateRules`, «¿Qué pasaría…?» in Ajustes, a moment to come, with nothing told.
 */

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** More than this and none is added: a family's rules, not a program. */
const MAX_RULES = 100;
/** What it was told for, kept to tell it once: the last few. */
const KEEP_FIRED = 50;

const COLUMNS = {
	id: rule.id,
	userId: rule.userId,
	said: rule.said,
	understood: rule.understood,
	spec: rule.spec,
	paused: rule.paused,
	lastFiredAt: rule.lastFiredAt,
	lastWhy: rule.lastWhy,
	fired: rule.fired,
	matches: rule.matches
};

/** The house's, and this person's if any: never another's. */
const visibleTo = (userId: string | null) =>
	userId ? or(isNull(rule.userId), eq(rule.userId, userId)) : isNull(rule.userId);

/** What `userId` may see (null, a satellite: only the house's), newest first. */
export function listRules(k: Kitchen, userId: string | null): Promise<Rule[]> {
	return k.run((tx) =>
		tx
			.select(COLUMNS)
			.from(rule)
			.where(and(eq(rule.familyId, k.familyId), visibleTo(userId)))
			.orderBy(desc(rule.createdAt))
	);
}

/** Every one of the family: the clock's and the events' (and its satellites', #651). */
export function allRules(k: Kitchen): Promise<Rule[]> {
	return k.run((tx) => tx.select(COLUMNS).from(rule).where(eq(rule.familyId, k.familyId)));
}

/**
 * New, for `userId` (null, the house); or, with `id`, one they see said again: told afresh. Its
 * id; null if there are too many, or `id` is not one they see.
 */
export async function saveRule(
	k: Kitchen,
	userId: string | null,
	said: string,
	understood: string,
	spec: RuleSpec,
	id: number | null = null
) {
	const values = {
		said: said.trim().slice(0, MAX_RULE),
		understood: understood.trim().slice(0, MAX_RULE),
		spec,
		paused: false,
		fired: [],
		lastFiredAt: null,
		lastWhy: null,
		matches: {},
		updatedAt: new Date()
	};
	return k.run(async (tx) => {
		if (id !== null) {
			const [row] = await tx
				.update(rule)
				.set(values)
				.where(and(eq(rule.familyId, k.familyId), eq(rule.id, id), visibleTo(userId)))
				.returning({ id: rule.id });
			return row?.id ?? null;
		}
		const [{ n } = { n: 0 }] = await tx
			.select({ n: sql<number>`count(*)::int` })
			.from(rule)
			.where(eq(rule.familyId, k.familyId));
		if (n >= MAX_RULES) return null;
		const [row] = await tx
			.insert(rule)
			.values({ familyId: k.familyId, userId, ...values })
			.returning({ id: rule.id });
		return row!.id;
	});
}

/** «Pausar» or «Seguir», if they see it. */
export async function setRulePaused(
	k: Kitchen,
	userId: string | null,
	id: number,
	paused: boolean
) {
	await k.run((tx) =>
		tx
			.update(rule)
			.set({ paused, updatedAt: new Date() })
			.where(and(eq(rule.familyId, k.familyId), eq(rule.id, id), visibleTo(userId)))
	);
}

/** Gone, if they see it. What it said; null if none. */
export async function deleteRule(k: Kitchen, userId: string | null, id: number) {
	const [gone] = await k.run((tx) =>
		tx
			.delete(rule)
			.where(and(eq(rule.familyId, k.familyId), eq(rule.id, id), visibleTo(userId)))
			.returning({ understood: rule.understood })
	);
	return gone?.understood ?? null;
}

// ——— Errands (#557, phase 3) ———

/** Done or missed errands go after this many days: a list, not an archive (and MAX_RULES). */
const ERRAND_KEEP_DAYS = 7;

const isErrand = (r: Pick<Rule, 'spec'>) => r.spec.when.kind === 'en_fecha';
const momentKey = (r: Pick<Rule, 'spec'>) => `${r.spec.when.day} ${r.spec.when.time}`;

/** The errands `userId` sees (null, a satellite: the house's): the coming ones first, by their moment. */
export async function listErrands(k: Kitchen, userId: string | null) {
	const errands = (await listRules(k, userId)).filter(isErrand);
	const coming = errands
		.filter((r) => !r.paused)
		.sort((a, b) => (momentKey(a) < momentKey(b) ? -1 : 1));
	const past = errands
		.filter((r) => r.paused)
		.sort((a, b) => (momentKey(a) < momentKey(b) ? 1 : -1));
	return { coming, past };
}

/** The errands in words, for the voice and Preguntar: each with its number. */
export async function describeErrands(k: Kitchen, userId: string | null) {
	const { coming, past } = await listErrands(k, userId);
	const line = (r: Rule) => `${r.id}: ${ruleSaid(r)}`;
	const done = (r: Rule) =>
		`${line(r)} (${r.lastFiredAt ? `hecho: ${r.lastWhy ?? ''}` : `no se hizo: ${r.lastWhy ?? ''}`})`;
	return [
		coming.length
			? `Encargos pendientes: ${coming.map(line).join(' · ')}`
			: 'No hay encargos pendientes.',
		past.length ? `Últimos hechos o pasados: ${past.slice(0, 5).map(done).join(' · ')}` : ''
	]
		.filter(Boolean)
		.join('\n');
}

/**
 * An errand moved to another day or time, if they see it and it is to come or it can come again:
 * waiting afresh. Its sentence carries no day nor time (`ruleSaid`), so the AI is not asked. Why
 * not, or null.
 */
export async function moveErrand(
	k: Kitchen,
	userId: string | null,
	id: number,
	day: string,
	time: string
) {
	const r = (await listRules(k, userId)).find((x) => x.id === id);
	if (!r || !isErrand(r)) return 'No hay ese encargo.';
	if (!parseClock(time) || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)))
		return 'Falta el día (AAAA-MM-DD) o la hora (HH:MM).';
	if (`${day} ${time}` < `${localDay()} ${localTime()}`) return 'Esa hora ya ha pasado.';
	const spec: RuleSpec = { ...r.spec, when: { ...r.spec.when, day, time } };
	await k.run((tx) =>
		tx
			.update(rule)
			.set({
				spec,
				paused: false,
				fired: [],
				lastFiredAt: null,
				lastWhy: null,
				updatedAt: new Date()
			})
			.where(and(eq(rule.familyId, k.familyId), eq(rule.id, id), visibleTo(userId)))
	);
	return null;
}

/** Done or missed errands over `ERRAND_KEEP_DAYS` days ago, gone: from the clock's look, each minute. */
async function forgetOldErrands(k: Kitchen, rules: Rule[]) {
	const before = addDays(localDay(), -ERRAND_KEEP_DAYS);
	const old = rules.filter((r) => isErrand(r) && r.paused && (r.spec.when.day ?? '') < before);
	for (const r of old)
		await k.run((tx) => tx.delete(rule).where(and(eq(rule.id, r.id), eq(rule.paused, true))));
}

// ——— Understanding it ———

const SYSTEM = (
	today: string,
	now: string,
	people: string[],
	who: string,
	plugs: string[],
	sensors: string[],
	places: string[]
) =>
	`Conviertes una regla de una familia, dicha en español, en datos que un programa comprueba solo, sin IA. Hoy es ${dayName(today, true)} (${today}), son las ${now}. La familia: ${people.join(', ') || 'nadie más'}. ${who}
Enchufes de la familia (Enchufes): ${plugs.join(', ') || 'ninguno'}.
Sensores de temperatura de la familia: ${sensors.join(', ') || 'ninguno'}.
Sitios de quien habla, para «lugar»: ${places.join(', ') || 'ninguno'}.

Cuándo se mira («when.kind»), solo una:
- «agenda»: cuando empieza una cita de la Agenda cuyo título tiene «words» («cuando vengan mis padres» → ["padres"]); «minutes_before» antes (0, al empezar; «la víspera», 1440).
- «nevera»: cuando alguien pone un post-it o algo en la lista de la compra con «words» (vacío: cualquiera).
- «recuerdo»: cuando alguien le pide a la voz recordar algo con «words».
- «viaje_empieza» / «viaje_acaba»: cuando empieza o acaba un viaje de Viajes (de quien habla; de la casa, cualquiera); «minutes_before» antes.
- «cada_dia»: todos los días a la hora «time» (HH:MM).
- «en_fecha»: un día concreto, una sola vez, a la hora «time» (HH:MM): «mañana a las 9», «el viernes a las 15:00», «hoy a las 8 de la tarde» (20:00); «day», ese día como YYYY-MM-DD, calculado desde hoy. Sin hora clara, «possible» false. «day» es null en los demás.
- «tiempo»: cuando el tiempo de «weather» empieza a cumplirse (se mira cada media hora; avisa una vez, y otra si deja de cumplirse y vuelve, o al día siguiente): «si va a llover esta tarde, avísame para recoger la ropa».
- «dicho»: cuando alguien le dice a la voz algo con «words» («cuando diga que pongo la lavadora» → ["lavadora"]), sea la orden que sea; solo por esas palabras.
- «toma_sin_marcar»: cuando una toma de Medicación sigue sin marcar «minutes_after» minutos después de su hora (0: media hora); «words», el nombre de la persona que la toma (vacío: cualquiera).
- «compra»: cuando se guarda en Gastos una compra (un ticket, una factura, un gasto dicho) con algo de «words» («si compro bebida» → ["bebida"]; «words», lo comprado en una o dos palabras, sin «comprar»); se mira una vez por compra.
- «enchufe»: cuando un aparato enchufado a un enchufe de Enchufes empieza o acaba de funcionar (un lavado, no un momento): «plug» «empieza» o «termina» («cuando acabe la lavadora», «cuando la lavadora termine» → «termina»; «cuando ponga la lavadora», «cuando arranque» → «empieza»; sin decirlo, «termina»); «words», el aparato en una palabra («lavadora», «lavavajillas», «secadora»; vacío: cualquiera). «plug» es «ninguno» en los demás.
- «lugar»: cuando quien habla llega a uno de sus sitios (arriba) o sale de él, según su móvil con OwnTracks: «place» «llega» («cuando llegue a casa», «al llegar al trabajo») o «sale» («cuando salga del trabajo», «al irme de casa»; sin decirlo, «llega»); «words», el nombre del sitio en una o dos palabras («casa», «trabajo»; vacío: cualquiera). Solo de quien habla: no vale para otra persona («cuando llegue Ana») ni en una regla de la casa; entonces «possible» false. «place» es «ninguno» en los demás.
- «cita_hecha»: cuando alguien marca como hecha una cita de la Agenda cuyo título tiene «words» («cuando marque como hecha una cita de peluquería», «cuando haya ido a la peluquería» → ["peluquería"]); una vez por cita y día.
- «anochecer»: cada día al anochecer, cuando se pone el sol donde vive la familia (cambia con las estaciones), o «minutes_before» antes, como mucho 360 («antes de que anochezca», «al atardecer» → 60 si no dice cuánto; «al anochecer», «cuando se haga de noche» → 0). Para «antes de anochecer» o «al anochecer», nunca una hora fija de «cada_dia».
«words» son pocas palabras clave sueltas, tal como se escribirían en la cita o la nota, sin artículos; «time» es null salvo en «cada_dia».
«weather» (en «when» y en cada condición; «what» «ninguno» si no hace falta): «what» es «lluvia», «helada», «calor», «viento» o «nieve»; «hours», las próximas horas que mirar («esta tarde» desde ahora, «mañana» hasta mañana por la noche); «threshold», el número si lo dice (lluvia en %, 60 si no; helada y calor en °C, 0 y 35 si no; viento en km/h, 50 si no; nieve, null) o null; «where», «casa» o «donde_este» (donde esté quien habla si está de viaje: «si en Lisboa llueve»).

Qué hace, en pasos («nodes»), el primero donde empieza; cada uno con un «id» corto («p1», «p2»…) y «kind»:
- «si»: mira sus condiciones («conditions», todas a la vez, al menos una) y sigue por «yes» si se cumplen o por «no» si no (el «id» de otro paso, o null: nada más).
- «haz»: hace una cosa («then», con lo suyo) y sigue por «next» (otro paso, o null: ya está).
- «pregunta»: cuando se llega a él, pregunta a la IA algo que no se puede mirar de otra forma, con lo que se sabe entonces, y sigue por «next»; un «si» después mira su respuesta con la condición «respuesta». Solo si la regla pide juzgar algo («si parece importante», «si es de trabajo», «cuántas personas…»); nunca para lo que ya se puede mirar con una condición. «question», la pregunta tal como se le haría, sola y clara; «returns», lo que contesta: «si_no», «numero» u «opcion» (y entonces sus «choices», de 2 a 6 palabras); «into», un nombre corto para su respuesta («importante», «dias»). Como mucho ${MAX_ASKS} «pregunta» por regla: cada una cuesta una consulta a la IA cada vez que se llega a ella. En los demás pasos, «question» y «into» vacíos, «returns» «ninguno» y «choices» [].
La regla de siempre, «si pasa esto, haz aquello», son dos pasos: un «si» con «yes» al «haz» y «no» null; sin condiciones, un «haz» solo. Con «si no…», el «no» del «si» va a otro paso; con «y además…» o «y luego…», el «next» del «haz» va al siguiente; si las dos ramas siguen igual («y en los dos casos, si ya es de noche…»), las dos van al mismo paso. Nunca se vuelve a un paso anterior. Como mucho ${MAX_NODES} pasos y ${MAX_ACTS} «haz». «said», el paso en pocas palabras para leerlo en una lista: en un «si», la condición («si no suena nada en casa»); en un «haz», lo que hace, en presente y en primera persona, hablándole a quien la dijo («sigo con tu música en toda la casa», «te aviso: ya hay algo puesto», «enciendo «Lámpara salón» 30 min»). Lo que un tipo de paso no usa, vacío: en un «haz», «conditions» [] y «yes»/«no» null; en un «si», «next» null, «then» «avisar» con «notice.text» vacío y lo demás vacío; en una «pregunta», como en un «si» pero con «next» y sin «conditions», y su «said» la pregunta en pocas palabras («pregunto a la IA si hará falta abrigo»).
Ejemplo: «cuando llegue a casa, si no suena nada sigue con mi música; si suena algo, avísame; y si ya es de noche, enciende la lámpara media hora» → p1 «si» casa_suena negate (yes p2, no p3); p2 «haz» musica (next p4); p3 «haz» avisar (next p4); p4 «si» de_noche (yes p5, no null); p5 «haz» enchufe (next null).

Qué se puede mirar en un «si» («conditions»), cada una con «negate» para lo contrario:
- «de_viaje»: estar de viaje hoy según Viajes («si estoy fuera», «mientras estoy de viaje»).
- «recuerdo»: que la voz recuerde algo con «words».
- «nevera»: que haya en la nevera un post-it o algo en la lista con «words».
- «agenda_hoy»: que haya hoy en la Agenda algo con «words».
- «tiempo»: que en las próximas horas haga el tiempo de su «weather» («si mañana hiela»).
- «placas»: lo que harán las placas solares de la familia según Energía → Previsión, en «solar»: «sobra_sol» (hoy, en las horas que quedan, sobra sol de las placas: buen momento para la lavadora o el termo), «bateria_no_llega» (esta noche la batería se acaba antes de que salga el sol) o «poco_sol_manana» (mañana darán menos de la mitad que hoy). «solar» es «ninguno» en las demás condiciones.
- «temperatura»: la temperatura que mide ahora un sensor de casa (arriba), en «temperature»: «sensor», su nombre exactamente como está en la lista si dice la habitación («en el dormitorio»), o «casa» si dice la casa o no dice dónde; «compare», «menos_de» o «mas_de»; «degrees», los grados («si en casa hay menos de 15 grados» → {"sensor": "casa", "compare": "menos_de", "degrees": 15}; «si hace frío en casa», menos de 18; «si hace calor en casa», más de 26). Si no hay sensores, «possible» false. En las demás condiciones, {"sensor": "", "compare": "ninguno", "degrees": 0}.
- «casa_suena»: que ahora suene algo en casa, en «sounding»: «musica» (una canción, la radio o un podcast por los altavoces), «tele» (una serie, una película, un canal o un juego, en la tele, el salón o una tablet de casa) o «cualquiera» (las dos, o sin decir qué). Casi siempre con «negate» true: «salvo que haya algo sonando», «si no hay nada puesto», «si no está la tele puesta» («tele»), «si no suena música» («musica»). Lo que suena en el móvil de alguien no cuenta. En las demás condiciones, «sounding» «ninguno».
- «en_lugar»: que quien habla esté ahora en uno de sus sitios (arriba), según su móvil con OwnTracks; «words», el sitio en una o dos palabras («casa», «trabajo»); con «negate» true, que no esté («si no estoy en casa», «si estoy fuera de casa»). Solo de quien habla y en sus reglas: para otra persona («si María está en casa»), para nadie («si no hay nadie en casa») o en las reglas de la casa, «possible» false y en «why_not»: «Las reglas solo saben dónde estás tú: cada uno ve solo dónde está él».
- «franja»: la hora o el día de la semana de ahora, en «window»: «from» y «to» (HH:MM; «from» null, desde las 00:00; «to» null, hasta las 24:00; puede cruzar la medianoche: «de 10 de la noche a 7» → 22:00 y 07:00) y «days», los días que vale (vacío: todos; «entre semana» → lunes a viernes; «el fin de semana» → sabado y domingo; «los martes» → martes). «Solo entre semana», «después de las 10 de la noche» (from 22:00, to null), «antes de las 8» (from null, to 08:00), «salvo de madrugada» (negate true, de 00:00 a 07:00), «por la mañana» (07:00 a 14:00), «por la tarde» (14:00 a 21:00), «por la noche» a una hora, mejor «de_noche» si es por el sol. En las demás condiciones, {"from": null, "to": null, "days": []}.
- «de_noche»: que ya sea de noche donde vive la familia, entre la puesta y la salida del sol (cambia con las estaciones): «si ya es de noche», «si ha anochecido»; con «negate» true, «si todavía es de día».
- «respuesta»: lo que contestó una «pregunta» anterior, en «answer»: «name», su «into»; «compare», «si» (contestó que sí; con «negate» true, que no) para «si_no», «mas_de» o «menos_de» para «numero» (y «value», el número), o «es» para «opcion» (y «value», una de sus «choices»). En las demás condiciones, {"name": "", "compare": "ninguno", "value": ""}.
Ejemplo con pregunta: «cuando empiece algo en la Agenda, si parece de médicos, avísame en voz alta» → p1 «pregunta» «¿Es una cita médica?» si_no into «medico» (next p2); p2 «si» respuesta {"name": "medico", "compare": "si"} (yes p3, no null); p3 «haz» avisar con «say» true. La IA solo sabe lo que ha pasado (la cita, el ticket, lo dicho) y lo mirado antes en la regla: no le preguntes por lo que no puede saber.

Qué hace un «haz» («then»): «avisar» (con «notice»), «temporizador», «enchufe» o «deducir»: guardar un dato que luego sirve a otras reglas, sin avisar a nadie («si pongo la lavadora, ese día hay ropa tendida» → «deduce»: {"text": "Hay ropa tendida", "days": 0}). «deduce.text», el dato en una frase que se entienda sola, sin fechas; «deduce.days», cuántos días más vale (0, solo ese día; en «compra», 7 si no lo dice). Si la regla dice que es probable («probablemente», «seguramente»), el dato también: «Probablemente hay bebida en la nevera». Sin deducir, «deduce» {"text": "", "days": 0}.
«temporizador»: pone un temporizador de la casa que suena en toda la casa al acabar, cuando la regla pide esperar un rato después de lo que pasa («una hora después», «a los 20 minutos», «ponme un temporizador»): «timer.minutes», cuántos minutos; «timer.label», para qué, corto y como se diría al sonar («Sacar las bebidas del congelador»). «notice.text» vacío y «say» false: el temporizador ya suena. Sin temporizador, «timer» {"minutes": 0, "label": ""}.
«enchufe»: enciende o apaga uno de los enchufes de la familia (arriba) cuando llega su momento: «a las 9 pon el termo una hora», «mañana a las 7 apaga la tele». «plug_switch.plug», su nombre exactamente como está en la lista (el que se entiende: «el termo» → el del termo); «on», true para encender y false para apagar; «minutes», cuánto rato y luego vuelve como estaba («una hora», 60; «media hora», 30), como mucho ${MAX_PLUG_MIN}, o 0 si no lo dice (se queda así). «pause» es «ninguno» al encender o apagar; «poner» o «quitar» para poner o quitar su pausa («el lunes a las 8 pon el termo en pausa», «el viernes quita la pausa del termo»: en pausa se apaga y no siguen sus horarios), y entonces «on» false y «minutes» 0. Si no hay un enchufe que encaje, «possible» false. «notice.to» como al avisar (a quién decirle si no se puede), «notice.text» vacío y «say» false. Sin enchufe, «plug_switch» {"plug": "", "on": false, "minutes": 0, "pause": "ninguno"}.
«musica»: lo que quien habla está escuchando en Seilide en su móvil sigue en toda la casa, por los altavoces (Snapcast), por donde iba; el móvil sigue sonando hasta que lo pare quien escucha (la ubicación avisa de que ha llegado unos minutos antes); solo si estaba sonando: «cuando llegue a casa, sigue con mi música en toda la casa», «al llegar a casa pon en casa lo que estoy escuchando». Si añade «salvo que haya algo sonando» (música, series, la tele…), una condición «casa_suena» con «negate» true; si no lo dice, sin ella. Solo en las reglas de cada uno, no en las de la casa; entonces «possible» false. «notice.to» «yo», «notice.text» vacío y «say» false.
«gasto»: propone un gasto para Dinero a quien marca la cita, que lo confirma con un toque; nunca se apunta solo. Solo con «cita_hecha» («cuando marque como hecha una cita de peluquería, mete 10 euros en gastos»); con otro «when», «possible» false. «expense.amount», los euros (10); «expense.store», dónde o en qué, corto («Peluquería»); «expense.category», la que más se acerque de ${EXPENSE_CATEGORIES.join(', ')} («Otros» si ninguna). «notice.to» «yo», «notice.text» vacío y «say» false. En «understood», que lo propondrás («Cuando marquéis como hecha una cita con «peluquería», propondré un gasto de 10 € en Peluquería»). Sin gasto, «expense» {"amount": 0, "store": "", "category": "Otros"}.
A quién y qué («notice», al avisar; al deducir, «text» vacío): «to» es «yo» (quien habla; en la casa, toda la familia), «casa» (toda la familia) o «personas» con sus nombres en «people», de los de la familia. «text» es el aviso tal como lo leerá quien lo recibe, corto y en segunda persona («Recuérdales a tus padres que rieguen las plantas»). «level» es «urgente» solo si lo pide o es un peligro.
«once» (de toda la regla): true si es para una sola vez («la próxima vez que…», «este viernes»; «en_fecha», siempre).
«say» (de cada «haz» que avisa): true si además hay que decirlo en voz alta en casa, por los altavoces de la voz: si lo pide («dímelo en voz alta», «avisa en casa», «que lo diga Alexa») o si es de toda la casa; false si es solo para el móvil de quien habla.
«understood»: la regla en una frase (con sus «si no» y «después», si los tiene), como la comprobará el programa, para leérsela a quien la dijo («Cuando empiece en la Agenda algo con «padres», si estás de viaje, te avisaré: …»). En «en_fecha», sin el día ni la hora, que el programa pone delante y se pueden cambiar luego: «Si en casa hay menos de 15 °C, encenderé «Termo» 1 hora».
Si solo pide que un enchufe no se encienda solo durante un rato («que no se encienda el termo esta tarde»), no es una regla: «possible» false y en «why_not»: «Eso es saltarse su horario: dilo así ("que no se encienda el termo esta tarde"), sin crear una regla».
Si no se puede con esto (otra familia, otros aparatos que no sean los enchufes y los sensores de temperatura, algo sin cuándo), «possible» false y en «why_not» por qué, corto; lo demás, lo más parecido posible.`;

/**
 * What was said, understood by the AI as a rule the server can check: its sentence and its data,
 * or why not. `who`: the person who said it (null, a satellite: the house's).
 */
export async function translateRule(
	k: Kitchen,
	said: string,
	who: string | null
): Promise<{ spec: RuleSpec; understood: string } | { problem: string }> {
	const text = said.trim().slice(0, MAX_RULE);
	if (!text) return { problem: 'Falta la regla.' };
	const [apiKey, settings, people, plugs, sensors, places] = await Promise.all([
		openRouterKey(k),
		voiceSettings(k),
		familyPeople(k),
		plugsOf(k),
		k.run((tx) => sensorsIn(tx, new Date(), false)),
		// Theirs (#593), as OwnTracks has them: Casa and their saved places.
		who && k.userId ? owntracksPlaceNames(k) : []
	]);
	if (!apiKey)
		return { problem: 'Sin la clave de OpenRouter de la familia no sé entender reglas.' };
	const accounts = people.filter((p) => p.userId);
	let t: TranslatedRule;
	try {
		t = await completeJson<TranslatedRule>({
			apiKey,
			label: 'Entender una regla',
			system: SYSTEM(
				localDay(),
				localTime(),
				people.map((p) => p.name),
				who ? `Quien habla es ${who}.` : 'Se dice en un satélite: es una regla de la casa.',
				plugs.map((p) => `${p.name} (${PLUG_KINDS[p.kind].label.toLowerCase()})`),
				sensors.map((s) => (s.home && sensors.length > 1 ? `${s.name} (el de casa)` : s.name)),
				places
			),
			prompt: text,
			name: 'rule',
			schema: RULE_SCHEMA,
			model: settings.model,
			maxTokens: 1_500,
			timeoutMs: 30_000
		});
	} catch (error) {
		return {
			problem: `No he podido entenderla: ${error instanceof Error ? error.message : error}`
		};
	}
	const made = specOf(
		t,
		(name) => {
			const p = accounts.find((a) => sameName(a.name, name));
			return p ? { userId: p.userId!, name: p.name } : null;
		},
		{ plugs, sensors, now: { day: localDay(), time: localTime() } }
	);
	if ('problem' in made) return made;
	// Sunset where the family lives (#666): without it, no time to wait for.
	if (made.spec.when.kind === 'anochecer' && !(await familyPlace(k)))
		return {
			problem:
				'Para saber cuándo anochece hace falta dónde vivís: ponlo en Ajustes → «Dónde vivís».'
		};
	// Their music (#700): a house's rule has no phone playing.
	if (actsOf(made.spec).some((a) => a.then === 'musica') && !who)
		return {
			problem:
				'Seguir con la música en casa solo vale en las reglas de cada uno, no en las de la casa.'
		};
	// A place is the person's own (#593): a house's rule never learns where one is.
	if (made.spec.when.kind === 'lugar' && !who)
		return {
			problem: 'Llegar a un sitio solo vale en las reglas de cada uno, no en las de la casa.'
		};
	return { spec: made.spec, understood: t.understood || text };
}

/**
 * About what understanding a rule costs, in dollars, with the family's model: the instructions and
 * a rule of `chars` letters, and its answer. Null if OpenRouter's prices cannot be read.
 */
export async function translateCost(k: Kitchen, chars = 150) {
	const [settings, people] = await Promise.all([voiceSettings(k), familyPeople(k)]);
	const system = SYSTEM(
		localDay(),
		localTime(),
		people.map((p) => p.name),
		'',
		[],
		[],
		[]
	);
	return guessCost(settings.model, system.length + chars, 450);
}

// ——— Checking it, in the real world ———

/** Whose kitchen a rule is looked at in: its person's (their private trips and memory), or the house's. */
async function kitchenFor(familyId: string, userId: string | null) {
	return userId ? kitchenOf(userId) : houseKitchen(familyId);
}

/** Trips of a rule's person (the house's: everyone's), with their first and last leg. */
async function tripsFor(k: Kitchen, userId: string | null): Promise<Trip[]> {
	const [trips, me] = await Promise.all([listPlannedTrips(k), userId ? personOf(k, userId) : null]);
	return trips
		.filter((t) => t.legs.length && (!userId || !t.people.length || (me && t.people.includes(me))))
		.map((t) => ({ trip: t, first: t.legs[0]!, last: t.legs.at(-1)! }));
}

// ——— By its meaning (phase 3) ———

const WHAT: Record<Fitted, string> = {
	agenda: 'Cita de la Agenda',
	nevera: 'En la nevera',
	recuerdo: 'Lo que se pide recordar',
	compra: 'Línea de un ticket de compra, con su tipo entre paréntesis'
};
/** The house's Ollama not answering either: not asked again for a while (the clock looks every minute). */
const HOUSE_AGAIN_MS = 10 * 60_000;
const houseQuiet = new Map<string, number>();
/** Its first question loads the model: a few seconds more. */
const HOUSE_MS = 30_000;
/** What its words did not find, kept with its answer: the last few. */
const KEEP_MATCHES = 200;
/** Its answer, at most, in tokens. */
const MATCH_TOKENS = 200;

const MATCH_SYSTEM =
	'Dices si algo que ha pasado en una familia es lo que espera una de sus reglas. Solo true si es claramente eso (sinónimos, formas de decirlo, quién es quién); si dudas, false. En «porque», muy corto, por qué.';
const MATCH_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['encaja', 'porque'],
	properties: { encaja: { type: 'boolean' }, porque: { type: 'string' } }
};
const matchPrompt = (r: Rule, kind: Fitted, text: string) =>
	`Regla: «${r.said}».\n${WHAT[kind]}: «${text}».\n¿Es lo que espera la regla?`;

/**
 * By its meaning, what its words did not find: kept in `matches` from before, or asked now and
 * kept (a rule not saved, only for this time).
 */
async function keptOrAsked(k: Kitchen, r: Rule, kind: Fitted, text: string) {
	const key = matchKey(kind, text);
	const kept = r.matches[key] ?? (await askMeaning(k, r, kind, text));
	if (!kept || r.matches[key]) return kept;
	const matches = Object.fromEntries(
		[...Object.entries(r.matches), [key, kept] as const].slice(-KEEP_MATCHES)
	);
	r.matches = matches;
	if (r.id !== DRAFT_ID)
		await k.run((tx) => tx.update(rule).set({ matches }).where(eq(rule.id, r.id)));
	return kept;
}

/** At most this many lines asked in one question: a long ticket's. */
const MAX_ASKED = 60;
const MANY_SYSTEM =
	'Dices cuáles de las líneas de un ticket de compra son lo que espera una de las reglas de una familia. Cada línea lleva su tipo entre paréntesis. Solo las que claramente lo son (marcas, abreviaturas de ticket, sinónimos); si dudas, no. En «porque», muy corto, por qué.';
const MANY_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['encajan'],
	properties: {
		encajan: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: ['n', 'porque'],
				properties: { n: { type: 'integer' }, porque: { type: 'string' } }
			}
		}
	}
};
const manyPrompt = (r: Rule, kind: Fitted, texts: string[]) =>
	`Regla: «${r.said}».\n${WHAT[kind]}, numeradas:\n${texts.map((t, i) => `${i + 1}. ${t}`).join('\n')}\n¿Cuáles son lo que espera la regla? Sus números.`;

/**
 * Several by their meaning (a purchase's lines, #451): those kept in `matches`, and the rest asked
 * of OpenRouter in one question and kept, each as `keptOrAsked` would. Without OpenRouter, or if it
 * fails, one by one (the house's Ollama). In their order.
 */
async function keptOrAskedMany(k: Kitchen, r: Rule, kind: Fitted, texts: string[]) {
	const answers = texts.map((t) => r.matches[matchKey(kind, t)] ?? null);
	const unknown = texts.map((t, i) => ({ t, i })).filter((x) => !answers[x.i]);
	if (!unknown.length) return answers;
	const apiKey = await openRouterKey(k);
	const asked = unknown.slice(0, MAX_ASKED);
	let got: { encajan: { n: number; porque: string }[] } | null = null;
	if (apiKey)
		try {
			got = await inBackground(() =>
				completeJson<{ encajan: { n: number; porque: string }[] }>({
					apiKey,
					label: 'Encajar una regla',
					system: MANY_SYSTEM,
					prompt: manyPrompt(
						r,
						kind,
						asked.map((x) => x.t)
					),
					name: 'matches',
					schema: MANY_SCHEMA,
					maxTokens: MATCH_TOKENS + 40 * asked.length,
					timeoutMs: 30_000
				})
			);
		} catch (error) {
			console.warn('[reglas] OpenRouter no contesta: una a una', { error: String(error) });
		}
	if (!got) {
		for (const x of asked) answers[x.i] = await keptOrAsked(k, r, kind, x.t);
		return answers;
	}
	const fit = new Map(
		(Array.isArray(got.encajan) ? got.encajan : []).map((e) => [
			Number(e.n),
			String(e.porque ?? '').slice(0, 200)
		])
	);
	const kept = { ...r.matches };
	asked.forEach((x, j) => {
		const why = fit.get(j + 1);
		const answer = { ok: why !== undefined, why: why ?? '' };
		answers[x.i] = answer;
		delete kept[matchKey(kind, x.t)];
		kept[matchKey(kind, x.t)] = answer;
	});
	r.matches = Object.fromEntries(Object.entries(kept).slice(-KEEP_MATCHES));
	if (r.id !== DRAFT_ID)
		await k.run((tx) => tx.update(rule).set({ matches: r.matches }).where(eq(rule.id, r.id)));
	return answers;
}

/**
 * Its meaning asked: of the family's AI in OpenRouter first; if it fails (or there is no key) and
 * the family has a house, of its Ollama; null if neither answers.
 */
async function askMeaning(k: Kitchen, r: Rule, kind: Fitted, text: string) {
	const question = { rule: r.said, item: text, what: WHAT[kind] };
	const apiKey = await openRouterKey(k);
	if (apiKey)
		try {
			// Behind the voice: never taking its room in OpenRouter (ai-lane.ts).
			const a = await inBackground(() =>
				completeJson<{ encaja: boolean; porque: string }>({
					apiKey,
					label: 'Encajar una regla',
					system: MATCH_SYSTEM,
					prompt: matchPrompt(r, kind, text),
					name: 'match',
					schema: MATCH_SCHEMA,
					maxTokens: MATCH_TOKENS,
					timeoutMs: 20_000
				})
			);
			return { ok: a.encaja === true, why: String(a.porque ?? '').slice(0, 200) };
		} catch (error) {
			console.warn('[reglas] OpenRouter no contesta: al salón', { error: String(error) });
		}
	if ((houseQuiet.get(k.familyId) ?? 0) >= Date.now() || !(await familyHasHouse(k.familyId)))
		return null;
	try {
		const a = await sendHouse<{ matches: boolean; why: string }>(
			k.familyId,
			'/reglas/encaja',
			{ method: 'POST', body: JSON.stringify(question) },
			HOUSE_MS
		);
		return { ok: a.matches === true, why: String(a.why ?? '').slice(0, 200) };
	} catch (error) {
		houseQuiet.set(k.familyId, Date.now() + HOUSE_AGAIN_MS);
		console.info('[reglas] El salón tampoco contesta: por las palabras', { error: String(error) });
		return null;
	}
}

/** Open-Meteo's next hours, kept a while for each place: rules look every half hour. */
const WEATHER_MS = 20 * 60_000;
const forecasts = new Map<string, { at: number; hours: Promise<HourAhead[]> }>();

function forecastAt(lat: number, lon: number) {
	const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
	const kept = forecasts.get(key);
	if (kept && Date.now() - kept.at < WEATHER_MS) return kept.hours;
	const hours = hoursAhead(lat, lon, 72).catch((error) => {
		forecasts.delete(key);
		throw error;
	});
	forecasts.set(key, { at: Date.now(), hours });
	return hours;
}

/**
 * The world a family's rules are looked at in: its sources, as they are, seen from `today` at
 * `time`; with `meaning` (and `meanings`, several at once), what its words do not find asked so
 * (by default, kept or asked and kept); with `deduced`, what a simulation deduced, remembered too;
 * with `now`, the real moment, what sounds in the house too (#708), asked once for all its rules.
 */
function worldOf(
	familyId: string,
	at: Pick<World, 'today' | 'time' | 'from' | 'to'>,
	{
		meaning,
		meanings,
		deduced = [],
		now = false,
		asking = false
	}: {
		meaning?: World['meaning'];
		meanings?: World['meanings'];
		deduced?: readonly Deduced[];
		now?: boolean;
		/** Its «pregunta» steps asked of the AI (#710): only when a rule is done, not to try it. */
		asking?: boolean;
	} = {}
): World {
	let sounding: Promise<Sounding[] | string> | null = null;
	const kitchens = new Map<string, Promise<Kitchen>>();
	const kitchen = (r: Rule) => {
		const key = r.userId ?? '';
		if (!kitchens.has(key)) kitchens.set(key, kitchenFor(familyId, r.userId));
		return kitchens.get(key)!;
	};
	return {
		...at,
		trips: async (r) => tripsFor(await kitchen(r), r.userId),
		memories: async (r) => [
			...deduced.filter((d) => !d.userId || d.userId === r.userId),
			...(await listMemories(await kitchen(r), r.userId, false, at.today))
		],
		fridge: async (r) => {
			const fridge = await fridgeState(await kitchen(r));
			return [
				...fridge.notes.map((n) => n.text),
				...fridge.list.items.filter((i) => !i.done).map((i) => i.text)
			];
		},
		agenda: async (r, from, to) => (await agendaBetween(await kitchen(r), from, to)).occurrences,
		doses: async (r, day) => {
			const k = await kitchen(r);
			const [meds, people] = await Promise.all([listMedication(k), agendaPeople(k)]);
			return (await dosesFor(k, meds, day)).map((d) => ({
				time: d.time,
				name: d.name,
				personId: d.personId,
				who: people.find((p) => p.id === d.personId)?.name ?? '',
				taken: Boolean(d.takenAt)
			}));
		},
		home: async (r) => familyPlace(await kitchen(r)),
		solar: async (r) => {
			const s = await solarState(await kitchen(r));
			if (!s) return null;
			if (s.forecast === null) return 'no sé dónde vivís (Ajustes → «Dónde vivís»)';
			if (typeof s.forecast === 'string') return s.forecast;
			return s.forecast.days.length
				? s.forecast.days
				: 'falta lo que gasta la casa al día (Energía → Previsión → Placas)';
		},
		sensors: async (r) => {
			const now = Date.now();
			const sensors = await (await kitchen(r)).run((tx) => sensorsIn(tx, new Date(now), false));
			return sensors.map((s) => ({
				id: s.id,
				name: s.name,
				home: s.home,
				tempC: s.tempC,
				ageMin: s.at === null ? null : Math.round((now - Date.parse(s.at)) / 60_000)
			}));
		},
		...(now
			? {
					soundingAtHome: () => (sounding ??= soundingIn(familyId)),
					...(asking
						? {
								askAi: async (
									r: Rule,
									ask: RuleAsk['ask'],
									known: { because: string; why: string[] }
								) => askInRule(await kitchen(r), r, ask, known)
							}
						: {}),
					placesNow: async (r: Rule) => {
						const places = r.userId ? await owntracks.placesInside(r.userId) : null;
						return places ?? 'no tienes OwnTracks conectado (Ajustes → OwnTracks)';
					}
				}
			: {}),
		forecast: async (lat, lon, day, time) => {
			const from = `${day}T${time.slice(0, 2)}:00`;
			const hours = (await forecastAt(lat, lon)).filter((h) => h.at >= from);
			if (!hours.length) throw new Error('la previsión no llega hasta entonces');
			return hours;
		},
		meaning: meaning ?? (async (r, kind, text) => keptOrAsked(await kitchen(r), r, kind, text)),
		// With its own `meaning` and no `meanings`, one by one through it.
		meanings:
			meanings ??
			(meaning
				? undefined
				: async (r, kind, texts) => keptOrAskedMany(await kitchen(r), r, kind, texts))
	};
}

/** Now: what is due by the clock in its last hour, as a time missed is still told that long after. */
function worldNow(familyId: string, asking = true) {
	const today = localDay();
	const time = localTime();
	const now = minutesOf(today, time);
	return worldOf(
		familyId,
		{ today, time, from: now - LATE_MINUTES + 1, to: now },
		{ now: true, asking }
	);
}

const ASK_SYSTEM =
	'Contestas la pregunta de una regla de una familia en el momento en que se cumple, con lo que se sabe entonces. Si no hay forma de saberlo seguro, lo más probable. En «porque», muy corto, por qué.';
const ASK_TOKENS = 200;

/** The answer's schema, as the step gets it back: yes or no, a number, or one of its choices. */
const askSchema = (ask: RuleAsk['ask']) => ({
	type: 'object',
	additionalProperties: false,
	required: ['respuesta', 'porque'],
	properties: {
		respuesta:
			ask.returns === 'si_no'
				? { type: 'boolean' }
				: ask.returns === 'numero'
					? { type: 'number' }
					: { type: 'string', enum: ask.choices },
		porque: { type: 'string' }
	}
});

/**
 * A rule's «pregunta» asked of the family's AI when it is reached (#710): the rule as it was said,
 * when, what happened and what is known so far. Without a key, or if it does not answer, why not.
 */
async function askInRule(
	k: Kitchen,
	r: Rule,
	ask: RuleAsk['ask'],
	known: { because: string; why: string[] }
): Promise<AskValue | { problem: string }> {
	const apiKey = await openRouterKey(k);
	if (!apiKey)
		return { problem: 'sin la clave de OpenRouter de la familia no puedo preguntar a la IA' };
	const today = localDay();
	try {
		const a = await inBackground(() =>
			completeJson<{ respuesta: AskValue; porque: string }>({
				apiKey,
				label: 'Regla: pregunta',
				system: ASK_SYSTEM,
				prompt: [
					`Regla: «${r.said}».`,
					`Hoy es ${dayName(today, true)}, son las ${localTime()}.`,
					known.because ? `Lo que ha pasado: ${known.because}.` : '',
					known.why.length ? `Lo que se sabe: ${known.why.join('; ')}.` : '',
					`Pregunta: ${ask.question}`
				]
					.filter(Boolean)
					.join('\n'),
				name: 'answer',
				schema: askSchema(ask),
				maxTokens: ASK_TOKENS,
				timeoutMs: 20_000
			})
		);
		const got = a.respuesta;
		if (ask.returns === 'si_no' && typeof got === 'boolean') return got;
		if (ask.returns === 'numero' && typeof got === 'number' && Number.isFinite(got)) return got;
		if (ask.returns === 'opcion' && typeof got === 'string' && ask.choices.includes(got))
			return got;
		return { problem: `la IA no ha contestado a «${ask.question}» como se esperaba` };
	} catch (error) {
		console.warn('[reglas] La IA no contesta a una pregunta', { id: r.id, error: String(error) });
		return { problem: `la IA no ha contestado a «${ask.question}»` };
	}
}

/**
 * What sounds in the family's house now (#708), as it tells it; why not known, if it has none or
 * it does not answer.
 */
async function soundingIn(familyId: string): Promise<Sounding[] | string> {
	if (!(await familyHasHouse(familyId))) return 'la familia no tiene casa conectada';
	try {
		const { sounding } = await sendHouse<SoundingNow>(familyId, '/ahora', { method: 'GET' }, 5000);
		return Array.isArray(sounding) ? sounding : 'la casa no ha dicho qué suena';
	} catch (error) {
		// A house from before #708.
		if (error instanceof HouseProblem && error.status === 404)
			return 'la casa no sabe decir qué suena: hay que actualizarla';
		return 'la casa no contestaba';
	}
}

// ——— Doing it ———

/** Whom a step's notice is for: their accounts. */
async function recipients(k: Kitchen, r: Rule, act: RuleAct) {
	const { notice } = act;
	return notice.to === 'personas'
		? notice.userIds
		: notice.to === 'yo' && r.userId
			? [r.userId]
			: await familyAccounts(k);
}

/**
 * Done: once for `key` (two servers, or a minute again, do nothing), each step it came to (#710)
 * with `because` and the conditions on its way as why; kept with all of them as its last why.
 */
async function fire(
	k: Kitchen,
	r: Rule,
	key: string,
	because: string,
	run: { steps: Step[]; why: string[] },
	chain: number[],
	done?: DoneEvent
) {
	const fired = [...r.fired.filter((f) => f !== key), key].slice(-KEEP_FIRED);
	const [claimed] = await k.run((tx) =>
		tx
			.update(rule)
			.set({
				fired,
				lastFiredAt: new Date(),
				lastWhy: [because, ...run.why].join(' y '),
				...(r.spec.once ? { paused: true } : {})
			})
			.where(
				and(
					eq(rule.id, r.id),
					eq(rule.paused, false),
					sql`not (${rule.fired} @> ${JSON.stringify([key])}::jsonb)`
				)
			)
			.returning({ id: rule.id })
	);
	if (!claimed) return false;
	for (const step of run.steps)
		await doStep(k, r, step.act, key, [because, ...step.why].join(' y '), chain, done);
	return true;
}

/** One step done (#710): its action, with why. */
async function doStep(
	k: Kitchen,
	r: Rule,
	act: RuleAct,
	key: string,
	why: string,
	chain: number[],
	done?: DoneEvent
) {
	if (act.then === 'deducir' && act.deduce) return deduce(k, r, act.deduce, why, chain);
	if (act.then === 'temporizador' && act.timer) {
		const { minutes, label } = act.timer;
		const name = await startTimerAt(k, 'casa', { label, seconds: minutes * 60 });
		console.info(`[reglas] «${r.understood}»: temporizador «${name}», ${minutes} min: ${why}`, {
			id: r.id
		});
		return;
	}
	if (act.then === 'enchufe' && act.plug) return switchFor(k, r, act, act.plug, why);
	if (act.then === 'gasto') {
		if (act.expense && done) await proposeExpense(k, r.id, act.expense, done);
		return;
	}
	if (act.then === 'musica') {
		if (r.userId) musicHome(k, r, r.userId, why);
		return;
	}
	const { notice } = act;
	const to = await recipients(k, r, act);
	await tell(k.familyId, to, {
		kind: 'regla',
		level: notice.level,
		title: `🔔 ${notice.text}`,
		body: `Porque ${why}.`,
		tag: `regla-${r.id}-${key}`,
		url: '/reglas',
		ttl: 6 * 3600
	});
	await sayAtHome(k, r, act, to);
	console.info(`[reglas] «${r.understood}»: ${why}`, { id: r.id });
}

/**
 * What the house is asked to put on: a station, or the songs from the one on, where it is now (it
 * went on playing since its last save); with «Tu música», the house's by id and Seilide's by their
 * title and artist, for the house to find them in its folder. Null, nothing it can (a podcast).
 */
async function houseBody(k: Kitchen, queue: QueueSave, savedAt: number) {
	const startSec = queue.positionSec + (Date.now() - savedAt) / 1000;
	if (queue.radio) return { action: 'radio', uuid: queue.radio };
	if (queue.entries?.length) {
		const ownIds = queue.entries.flatMap((e) => (typeof e === 'number' ? [] : [e.own]));
		const names = await ownSongNames(k, ownIds);
		const songs: HouseSong[] = queue.entries.map((e) =>
			typeof e === 'number' ? e : (names.get(e.own) ?? { title: '', artist: '', durationSec: null })
		);
		return { action: 'play', songs, start: queue.entryIndex ?? 0, startSec, dj: queue.dj };
	}
	if (queue.trackIds.length)
		return { action: 'play', trackIds: queue.trackIds, start: queue.index, startSec, dj: queue.dj };
	return null;
}

/** Tries for the phone's save to come, if it has none recent: on a walk without coverage, it saves when it reaches the house's wifi. */
const MUSIC_TRIES_MS = [0, 20_000, 45_000];

/**
 * A rule's music home (#700): what its person's phone was playing a moment ago goes on in the whole
 * house, where it was, and the phone stops at its next save. Nothing sounding, nothing done; the
 * house not answering, they are told. Not awaited: it may wait for the phone's save.
 */
function musicHome(k: Kitchen, r: Rule, userId: string, why: string, attempt = 0) {
	const left = soundingQueue(userId);
	if (!left) {
		const next = MUSIC_TRIES_MS[attempt + 1];
		if (next !== undefined)
			setTimeout(() => musicHome(k, r, userId, why, attempt + 1), next - MUSIC_TRIES_MS[attempt]);
		else console.info(`[reglas] «${r.understood}»: no sonaba nada en su móvil`, { id: r.id });
		return;
	}
	void houseBody(k, left.queue, left.at)
		.then(async (body) => {
			if (!body) {
				console.info(`[reglas] «${r.understood}»: un podcast no se pone en casa`, { id: r.id });
				return;
			}
			const answer = await askHouse<{ missing?: number }>(userId, left.email, '/musica/snapcast', {
				method: 'POST',
				body: JSON.stringify(body)
			});
			// The phone goes on until they stop it (it says «llegado» some minutes early).
			forgetQueue(userId);
			console.info(`[reglas] «${r.understood}»: su música sigue en casa: ${why}`, { id: r.id });
			// Songs of «Tu música» the house does not have: said, only then.
			const missing = answer?.missing ?? 0;
			if (missing > 0)
				await tell(k.familyId, [userId], {
					kind: 'regla',
					level: 'normal',
					title: `🎵 ${missing === 1 ? 'Una canción' : `${missing} canciones`} de tu música no ${missing === 1 ? 'está' : 'están'} en casa`,
					body: 'Sigue con las demás, las que también hay en la carpeta de música de casa.',
					tag: `regla-${r.id}-musica`,
					url: '/reglas',
					ttl: 3600
				}).catch(() => {});
		})
		.catch(async (err) => {
			const problem =
				err instanceof HouseProblem
					? err.status === 404
						? 'actualiza la casa para seguir con la música en ella'
						: err.message
					: String(err);
			console.warn(`[reglas] «${r.understood}»: no se pudo poner su música en casa`, problem);
			await tell(k.familyId, [userId], {
				kind: 'regla',
				level: 'normal',
				title: '🎵 Tu música no ha podido seguir en casa',
				body: `${problem.charAt(0).toUpperCase()}${problem.slice(1)}.`,
				tag: `regla-${r.id}-musica`,
				url: '/reglas',
				ttl: 3600
			}).catch(() => {});
		});
}

/**
 * A rule's plug switched (#557), with its own timer if it says for how long; what was done kept
 * with why. If it cannot (its padlock, paused, not connected, gone), whom it is for told so: they
 * counted on it.
 */
async function switchFor(k: Kitchen, r: Rule, act: RuleAct, p: RulePlug, why: string) {
	let failed: string | null;
	let heats = false;
	// Kept by its satellite to be asked for (#651, phase 4): it does what was signed, now.
	const asked = p.pause === undefined && (await heldRuleIds(k.familyId)).get(r.id)?.asked;
	// What did it, for the plug's card (plugs/cause.ts), when the change comes.
	const cause: CauseInput = { by: 'regla', ruleId: r.id, rule: r.understood, why };
	try {
		if (asked) {
			expectCause(p.plugId, cause, p.on, { backAfterS: p.minutes ? p.minutes * 60 : undefined });
			failed = await askSatellite(k, p.plugId, r.id);
			if (failed) unexpect(p.plugId, cause);
		} else if (p.pause !== undefined) {
			// Paused, it goes off; woken, a water heater may heat long: either, this rule's doing.
			expectCause(p.plugId, cause, null);
			// Its pause (#557): as on its card; already so, nothing to do but it is done.
			const done = await setPausedIn(k, p.plugId, p.pause);
			if (done.locked || done.gone) unexpect(p.plugId, cause);
			heats = done.heats;
			failed = done.locked
				? 'tiene el candado puesto'
				: done.gone
					? 'ya no está en Enchufes'
					: null;
		} else {
			const done = await switchIn(
				k,
				p.plugId,
				p.on,
				p.minutes ? p.minutes * 60 : undefined,
				undefined,
				cause
			);
			failed =
				done === 'locked'
					? 'tiene el candado puesto'
					: done === 'paused'
						? 'está en pausa'
						: done === 'heating'
							? 'está calentando largo tras la pausa'
							: !done
								? 'ya no está en Enchufes'
								: null;
		}
	} catch (error) {
		unexpect(p.plugId, cause);
		failed =
			error instanceof PlugOffline
				? 'no está conectado'
				: error instanceof PlugRefused
					? asked
						? `no lo deja su satélite (${error.message.replace(/^El satélite no lo deja: /, '')})`
						: 'no deja que Seilide lo haga solo (Enchufes → «Seilide puede hacerlo solo»)'
					: `no ha contestado (${error instanceof Error ? error.message : error})`;
	}
	const did = failed
		? `${why}, pero no he podido: «${p.name}» ${failed}`
		: `${why}: ${plugSaid(p, 'hecho')}${heats ? `, y calienta ${HEAT_MS / 3_600_000} horas seguidas contra la legionela` : ''}`;
	await k.run((tx) => tx.update(rule).set({ lastWhy: did }).where(eq(rule.id, r.id)));
	console.info(`[reglas] «${r.understood}»: ${did}`, { id: r.id });
	if (!failed) {
		// What it did, to look at later (#557, phase 3): in the Buzón, not on the phone.
		await keepQuietly(k.familyId, await recipients(k, r, act), {
			kind: 'regla',
			level: 'normal',
			title: `🔌 ${capital(plugSaid(p, 'hecho'))}`,
			body: `Porque ${why}. Era para: ${ruleSaid(r)}`,
			tag: `regla-${r.id}-hecho`,
			url: '/reglas?ver=encargos',
			ttl: 6 * 3600
		});
		return;
	}
	await tell(k.familyId, await recipients(k, r, act), {
		kind: 'regla',
		level: 'normal',
		title: `🔌 No he podido ${plugVerb(p, 'hacer')} «${p.name}»`,
		body: `«${p.name}» ${failed}. Era para: ${ruleSaid(r)}`,
		tag: `regla-${r.id}-enchufe`,
		url: '/reglas?ver=encargos',
		ttl: 6 * 3600
	});
}

/**
 * What a rule that deduces keeps (phase 4): a memory of its person (or the house's), until its days
 * are over, with why («porque han dicho «voy a poner la lavadora» a las 10:05»); and then the rules
 * waiting for memories are told, as for one said, through this one (`chain`).
 */
async function deduce(k: Kitchen, r: Rule, deduce: Deduction, why: string, chain: number[]) {
	await remember(
		k,
		r.userId,
		deduce.text,
		{ untilDay: addDays(localDay(), deduce.days) },
		{ source: 'regla', ruleId: r.id, because: `porque ${why}`, chain: [...chain, r.id] }
	);
	console.info(`[reglas] Deducido «${deduce.text}»: ${why}`, { id: r.id });
}

/**
 * Whether it goes out loud too, if it says so (the house's, unless it said not): on the family's
 * satellites, when one it is for is at home (not on a trip that day) and it is not the quiet hours
 * (an urgent one, even then). Null, not one for out loud; else the satellites, or why not.
 */
async function aloud(
	k: Kitchen,
	r: Rule,
	act: RuleAct,
	to: string[],
	w: World,
	away: (userId: string) => boolean = () => false
) {
	const { notice } = act;
	if (!(act.say ?? !r.userId)) return null;
	const [satellites, settings] = await Promise.all([
		familySatellites(k.familyId),
		voiceSettings(k)
	]);
	if (!satellites.length) return { satellites: [], why: 'no hay satélites' };
	const minute = parseClock(w.time)!;
	if (notice.level !== 'urgente' && settings.quiet && inQuietHours(settings.quiet, minute))
		return { satellites: [], why: 'son las Horas de silencio' };
	for (const userId of to)
		if (!away(userId) && !awayOn(await tripsFor(await kitchenOf(userId), userId), w.today))
			return { satellites: satellites.map((s) => s.id), why: '' };
	return { satellites: [], why: 'no hay nadie en casa' };
}

/** Out loud too, if it says so and can (`aloud`), once. */
async function sayAtHome(k: Kitchen, r: Rule, act: RuleAct, to: string[]) {
	const out = await aloud(k, r, act, to, worldNow(k.familyId));
	if (!out?.satellites.length) return;
	const names = act.notice.to === 'personas' ? act.notice.names : [];
	// Its words as written; the «Aviso para…» in each satellite's language (#647).
	sayOnSatellites(
		out.satellites,
		(language) => `${OWN_WORDS[language].noticeFor(names)}${act.notice.text}`
	);
}

/**
 * If its conditions hold now, told (or deduced) for `key`, with `because` and them as why. `chain`:
 * the rules what happened came through (a deduction's), none twice and at most `MAX_CHAIN`.
 */
async function tryFire(
	w: World,
	k: Kitchen,
	r: Rule,
	key: string,
	because: string,
	chain: number[] = [],
	done?: DoneEvent
) {
	if (r.paused || r.fired.includes(key)) return false;
	if (chain.includes(r.id) || chain.length >= MAX_CHAIN) {
		if (chain.length) console.info('[reglas] Cadena cortada', { id: r.id, chain });
		return false;
	}
	const run = await walk(w, r, because);
	const { why, unknown } = run;
	if (!run.steps.length) {
		// One day at one time (#557): why not, kept, in case its moment goes by so.
		const not = `${unknown ? NOT_KNOWN : HELD_NOT}${why.join(' y ')}`;
		if (r.spec.when.kind === 'en_fecha' && r.lastWhy !== not) {
			r.lastWhy = not;
			await k.run((tx) => tx.update(rule).set({ lastWhy: not }).where(eq(rule.id, r.id)));
		}
		return false;
	}
	return fire(k, r, key, because, run, chain, done);
}

/** In `lastWhy`, while its moment lasts (#557): what did not hold, or what was not known. */
const HELD_NOT = 'no se cumple: ';
const NOT_KNOWN = 'sin saber: ';

/**
 * One day at one time gone by without being done (#557): paused for good, with why (what did not
 * hold then; else, that the server could not look). Left in the list, to be seen. Not done for
 * what was not known (a sensor with no recent reading): whom it is for told, to do it by hand.
 */
async function missedMoment(k: Kitchen, r: Rule) {
	const unknown = r.lastWhy?.startsWith(NOT_KNOWN);
	const why = r.lastWhy?.startsWith(HELD_NOT)
		? r.lastWhy.slice(HELD_NOT.length)
		: unknown
			? r.lastWhy!.slice(NOT_KNOWN.length)
			: 'no se pudo mirar a su hora';
	// An errand does one thing (#557): its plug, if it switches one, and whom it is for.
	const act = actsOf(r.spec)[0]!;
	const p = act.then === 'enchufe' ? (act.plug ?? null) : null;
	if (unknown) {
		await tell(k.familyId, await recipients(k, r, act), {
			kind: 'regla',
			level: 'normal',
			title: p
				? `🔌 No he ${plugVerb(p, 'hecho')} «${p.name}»`
				: `🔔 No he podido mirar: ${ruleSaid(r)}`,
			body: `${capital(why)}. Era para: ${ruleSaid(r)}${p ? ' Si quieres, hazlo desde Enchufes.' : ''}`,
			tag: `regla-${r.id}-sin-saber`,
			url: p ? '/enchufes' : '/reglas',
			ttl: 6 * 3600
		});
	}
	const [paused] = await k.run((tx) =>
		tx
			.update(rule)
			.set({ paused: true, lastWhy: why })
			.where(and(eq(rule.id, r.id), eq(rule.paused, false)))
			.returning({ id: rule.id })
	);
	// What did not hold (#557, phase 3): in the Buzón, quietly; not known was told above.
	if (paused && !unknown) {
		await keepQuietly(k.familyId, await recipients(k, r, act), {
			kind: 'regla',
			level: 'normal',
			title: p ? `🔌 No he ${plugVerb(p, 'hecho')} «${p.name}»` : '🔔 No ha hecho falta',
			body: `${capital(why)}. Era para: ${ruleSaid(r)}`,
			tag: `regla-${r.id}-no-hecho`,
			url: '/reglas?ver=encargos',
			ttl: 6 * 3600
		});
	}
	console.info(`[reglas] «${r.understood}»: pasó su hora sin hacerse (${why})`, { id: r.id });
}

/**
 * Something happened that rules may wait for: a post-it or something on the list (`nevera`, for
 * every rule), something remembered or deduced (`recuerdo`: a person's, only for their rules; the
 * house's, for all), something said to the voice (`dicho`: by a person, for their rules and the
 * house's; on a satellite, the house's; by its words only, as it is every order), a purchase
 * (`compra`, #451: `onPurchase`), a plug's cycle that starts or ends (`enchufe`, #528: `onPlug`),
 * a person arriving at or leaving a place (`lugar`, #593: `onPlace`), an event marked as done
 * (`cita_hecha`, #600: `onDone`).
 * From rule-events.ts, after it is saved; `chain`, the rules it came through.
 */
export async function onEvent(
	k: Kitchen,
	kind: EventKind,
	text: string,
	ownerId: string | null = null,
	chain: number[] = [],
	bought?: Bought,
	plug?: PlugHappened,
	place?: PlaceHappened,
	done?: DoneEvent
) {
	if (kind === 'cita_hecha') return done ? onDone(k, done) : undefined;
	if (kind === 'compra') return bought ? onPurchase(k, text, bought) : undefined;
	if (kind === 'enchufe') return plug ? onPlug(k, plug) : undefined;
	if (kind === 'lugar') return place ? onPlace(k, place) : undefined;
	const rules = (await allRules(wholeFamilyKitchen(k.familyId))).filter(
		(r) => !r.paused && r.spec.when.kind === kind && waitsFor(r, kind, ownerId)
	);
	const w = worldNow(k.familyId);
	for (const r of rules) {
		const rk = await kitchenFor(k.familyId, r.userId);
		const fit =
			kind === 'dicho'
				? { ok: hasWords(r.spec.when.words, text), why: '' }
				: await fits(w, r, r.spec.when.words, kind, text);
		if (!fit.ok) continue;
		const because =
			kind === 'nevera'
				? `han puesto en la nevera «${text}»`
				: kind === 'dicho'
					? `han dicho «${text}» a las ${w.time}`
					: `me han pedido recordar «${text}»`;
		await tryFire(w, rk, r, `${kind}:${Date.now()}`, because + fit.why, chain);
	}
}

/**
 * A purchase saved in Gastos (#451), for every rule that waits for one: told or deduced once for
 * it (not once per line), if any of its lines is what it waits for, with them in why.
 */
async function onPurchase(k: Kitchen, store: string, bought: Bought) {
	const rules = (await allRules(wholeFamilyKitchen(k.familyId))).filter(
		(r) => !r.paused && r.spec.when.kind === 'compra'
	);
	if (!rules.length) return;
	const w = worldNow(k.familyId);
	for (const r of rules) {
		const found = await fittingAll(w, r, r.spec.when.words, 'compra', bought.items);
		if (!found.length) continue;
		const rk = await kitchenFor(k.familyId, r.userId);
		await tryFire(
			w,
			rk,
			r,
			`compra:${bought.expenseId}`,
			`${boughtWhy(store, found)} el ${w.today}`
		);
	}
}

/**
 * A plug's cycle that started or ended (#528), for every rule that waits for that moment of a plug
 * with its words (the family's, as Enchufes): told or deduced once for it.
 */
async function onPlug(k: Kitchen, p: PlugHappened) {
	const held = await heldRuleIds(k.familyId);
	const rules = (await allRules(wholeFamilyKitchen(k.familyId))).filter(
		(r) => !r.paused && !bySatellite(held, r.id) && plugFits(r, p)
	);
	if (!rules.length) return;
	const w = worldNow(k.familyId);
	for (const r of rules) {
		const rk = await kitchenFor(k.familyId, r.userId);
		await tryFire(w, rk, r, `enchufe:${p.plugId}:${p.moment}:${Date.now()}`, plugWhy(p, w.time));
	}
}

/** Arriving at or leaving a place (#593): the person's own rules waiting for it. */
async function onPlace(k: Kitchen, p: PlaceHappened) {
	const rules = (await allRules(wholeFamilyKitchen(k.familyId))).filter(
		(r) => !r.paused && placeFits(r, p)
	);
	if (!rules.length) return;
	const w = worldNow(k.familyId);
	for (const r of rules) {
		const rk = await kitchenFor(k.familyId, r.userId);
		await tryFire(w, rk, r, `lugar:${p.moment}:${Date.now()}`, placeWhy(p, w.time));
	}
}

/** An event of the Agenda marked as done (#600), for every rule that waits for it: once each. */
async function onDone(k: Kitchen, done: DoneEvent) {
	const rules = (await allRules(wholeFamilyKitchen(k.familyId))).filter(
		(r) => !r.paused && r.spec.when.kind === 'cita_hecha'
	);
	if (!rules.length) return;
	const w = worldNow(k.familyId);
	for (const r of rules) {
		if (r.fired.includes(doneKey(done))) continue;
		const fit = await fits(w, r, r.spec.when.words, 'agenda', done.title);
		if (!fit.ok) continue;
		const rk = await kitchenFor(k.familyId, r.userId);
		const because = `está hecho «${done.title}» del ${dayName(done.day)}${fit.why}`;
		await tryFire(w, rk, r, doneKey(done), because, [], done);
	}
}

/**
 * An event no longer done (#600): these rules' proposals, withdrawn unanswered, may come again if it
 * is marked again.
 */
export async function forgetDone(
	k: Kitchen,
	ruleIds: number[],
	done: Pick<DoneEvent, 'eventId' | 'day'>
) {
	const key = doneKey(done);
	for (const r of await allRules(wholeFamilyKitchen(k.familyId)))
		if (ruleIds.includes(r.id) && r.fired.includes(key))
			// As its owner, as the rest of the engine (#682): whoever unmarked it may not see it.
			await (
				await kitchenFor(k.familyId, r.userId)
			).run((tx) =>
				tx
					.update(rule)
					.set({
						fired: r.fired.filter((f) => f !== key),
						// For once, and it was withdrawn: still to come.
						...(r.spec.once ? { paused: false } : {})
					})
					.where(eq(rule.id, r.id))
			);
}

listenRules(onEvent);

/** The weather a rule waits for (`tiempo`), looked at this often. */
const WEATHER_EVERY_MS = 30 * 60_000;
const weatherLooked = new Map<number, number>();
/** In `fired`: it holds now (told already); and the day it was told. */
const HOLDING = 'tiempo:se_cumple';

/**
 * A rule that waits for the weather: every half hour, told when it comes to hold (once; again if
 * it stops holding and comes back, or the next day), as long as its conditions hold too.
 */
async function checkWeather(w: World, k: Kitchen, r: Rule) {
	const weather = r.spec.when.weather;
	if (!weather || Date.now() - (weatherLooked.get(r.id) ?? 0) < WEATHER_EVERY_MS) return;
	weatherLooked.set(r.id, Date.now());
	const today = w.today;
	const { hit } = await weatherFor(w, r, weather);
	const holding = r.fired.includes(HOLDING);
	const toldToday = r.fired.includes(`tiempo:${today}`);
	if (!hit) {
		if (holding)
			await setFired(
				k,
				r,
				r.fired.filter((f) => f !== HOLDING)
			);
		return;
	}
	if (holding && toldToday) return;
	if (await tryFire(w, k, r, `tiempo:${today}:${Date.now()}`, hit)) {
		const [now] = await k.run((tx) =>
			tx.select({ fired: rule.fired }).from(rule).where(eq(rule.id, r.id))
		);
		await setFired(
			k,
			r,
			[...(now?.fired ?? []).filter((f) => f !== HOLDING), HOLDING, `tiempo:${today}`].slice(
				-KEEP_FIRED
			)
		);
	}
}

async function setFired(k: Kitchen, r: Rule, fired: string[]) {
	await k.run((tx) => tx.update(rule).set({ fired }).where(eq(rule.id, r.id)));
}

/** Every minute, for a family (scheduler.ts): the rules that wait for the clock. */
export async function checkTimedRules(familyId: string) {
	const every = await allRules(wholeFamilyKitchen(familyId));
	await forgetOldErrands(wholeFamilyKitchen(familyId), every);
	// Those a satellite does itself (#651): not here too.
	const held = await heldRuleIds(familyId);
	const rules = every.filter(
		(r) =>
			!r.paused &&
			!bySatellite(held, r.id) &&
			!['nevera', 'recuerdo', 'dicho', 'compra', 'enchufe', 'lugar', 'cita_hecha'].includes(
				r.spec.when.kind
			)
	);
	const w = worldNow(familyId);
	const now = minutesOf(w.today, w.time);
	for (const r of rules) {
		try {
			const k = await kitchenFor(familyId, r.userId);
			if (r.spec.when.kind === 'tiempo') await checkWeather(w, k, r);
			else if (pastItsMoment(r, now)) await missedMoment(k, r);
			else for (const { key, why } of await dueIn(w, r)) await tryFire(w, k, r, key, why);
		} catch (error) {
			console.warn('[reglas] No se pudo mirar', { id: r.id, error: String(error) });
		}
	}
}

/** «Probar»: what it would do now, in a sentence (its conditions, whatever its «when»). */
export async function tryRule(k: Kitchen, userId: string | null, id: number) {
	const r = (await listRules(k, userId)).find((r) => r.id === id);
	if (!r) return null;
	// Its questions to the AI not asked: trying it costs nothing.
	const w = worldNow(k.familyId, false);
	const run = await walk(w, r);
	const doing = run.steps.map((s) => s.act);
	if (run.asking)
		return `Ahora ${doing.length ? `${actsSaid(doing, true)} y luego ` : ''}preguntaría a la IA «${run.asking}»${run.why.length ? ` (${run.why.join(' y ')})` : ''}; lo demás depende de lo que conteste (al probar no se le pregunta).`;
	const { weather } = r.spec.when;
	// Waiting for the weather: it is part of what has to hold now.
	if (r.spec.when.kind === 'tiempo' && weather) {
		const found = await weatherFor(w, r, weather);
		return found.hit && doing.length
			? `Ahora sí ${actsSaid(doing, true)}: ${[found.hit, ...run.why].join(' y ')}.`
			: `Ahora no ${actsSaid(doing.length ? doing : actsOf(r.spec), true)}: ${[found.hit ?? found.none, ...run.why].join(' y ')}.`;
	}
	if (!conditionsIn(r.spec).length)
		return `No tiene condiciones: ${actsSaid(actsOf(r.spec), false)} siempre que llegue su momento.`;
	if (!doing.length) return `Ahora no ${actsSaid(actsOf(r.spec), true)}: ${run.why.join(' y ')}.`;
	return `Ahora sí se cumple (${run.why.join(' y ')}): ${actsSaid(doing, true)} en cuanto llegue su momento.`;
}

// ——— «¿Qué pasaría…?» (#389) ———

/** How far ahead a moment can be tried: the Agenda and the trips know, the weather 3 days. */
export const SIMULATE_DAYS = 7;
/** A rule written to try, understood once and kept a while: trying it again costs nothing. */
const DRAFT_MS = 15 * 60_000;
const drafts = new Map<string, { at: number; made: Awaited<ReturnType<typeof translateRule>> }>();

async function draftOf(k: Kitchen, who: string, said: string) {
	const key = `${k.userId}|${said.trim()}`;
	const kept = drafts.get(key);
	if (kept && Date.now() - kept.at < DRAFT_MS && !('problem' in kept.made)) return kept.made;
	const made = await translateRule(k, said, who);
	for (const [old, d] of drafts) if (Date.now() - d.at >= DRAFT_MS) drafts.delete(old);
	drafts.set(key, { at: Date.now(), made });
	return made;
}

/** «Ana, Luis y Miguel». */
const listed = (names: string[]) =>
	names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : (names[0] ?? '');

/**
 * To whom and how a notice would go then: «te avisaría en el Buzón y en el móvil, y en voz alta en
 * casa»; and, not out loud though it says so, why not.
 */
async function tellsSaid(
	familyId: string,
	r: Rule,
	act: RuleAct,
	w: World,
	away: (userId: string) => boolean
) {
	const k = await kitchenFor(familyId, r.userId);
	const to = await recipients(k, r, act);
	const people = await familyPeople(k);
	const names = to.map((id) => people.find((p) => p.userId === id)?.name ?? '').filter(Boolean);
	const who =
		act.notice.to === 'yo' && r.userId
			? 'te avisaría'
			: names.length
				? `avisaría a ${listed(names)}`
				: 'avisaría (a nadie con cuenta)';
	const out = await aloud(k, r, act, to, w, away);
	const how = `${who} en el Buzón y en el móvil${act.notice.level === 'urgente' ? ' (urgente)' : ''}`;
	if (!out) return { how };
	return out.satellites.length
		? { how: `${how}, y en voz alta en casa` }
		: { how, after: `En voz alta no: ${out.why}.` };
}

export interface SimulationAsked {
	/** `YYYY-MM-DD` and `HH:MM`. */
	day: string;
	time: string;
	/** Till the end of that day; else, that hour. */
	wholeDay: boolean;
	/** A rule written to try too (not saved), and whose it would be. */
	draft: string;
	draftHouse: boolean;
	/** What only its meaning says, asked of the AI too. */
	ai: boolean;
	/** «Y si…» (phase 2). */
	ifs: WhatIf;
}

/**
 * «¿Qué pasaría…?»: the rules `userId` sees (and one written to try), on a day to come, from a
 * time: what each would do then and why, with nothing told nor kept; but for what its words do not
 * say, asked of the AI if `ai` (and its answer kept with the rule, as the server would). Else how
 * many such questions there are, and about what asking them would cost.
 */
export async function simulateRules(k: Kitchen, userId: string, who: string, o: SimulationAsked) {
	const today = localDay();
	if (o.day < today || o.day > addDays(today, SIMULATE_DAYS) || !parseClock(o.time))
		return { problem: `Elige un momento de aquí a ${SIMULATE_DAYS} días.` };
	const rules = await listRules(k, userId);
	if (o.draft.trim()) {
		const made = await draftOf(k, who, o.draft);
		if ('problem' in made) return { problem: made.problem };
		rules.unshift({
			id: DRAFT_ID,
			userId: o.draftHouse ? null : userId,
			said: o.draft.trim().slice(0, MAX_RULE),
			understood: made.understood,
			spec: made.spec,
			paused: false,
			lastFiredAt: null,
			lastWhy: null,
			fired: [],
			matches: {}
		});
	}
	if (!rules.length) return { problem: 'No hay reglas que probar: escribe una.' };
	const from = minutesOf(o.day, o.time);
	const to = o.wholeDay
		? minutesOf(o.day, '23:59')
		: Math.min(from + 59, minutesOf(o.day, '23:59'));
	/** What would be asked by its meaning, and its prompt's letters. */
	const unasked = new Map<string, number>();
	const meaning: World['meaning'] = async (r, kind, text) => {
		const key = matchKey(kind, text);
		if (r.matches[key]) return r.matches[key];
		if (o.ai) return keptOrAsked(await kitchenFor(k.familyId, r.userId), r, kind, text);
		unasked.set(`${r.id}|${key}`, MATCH_SYSTEM.length + matchPrompt(r, kind, text).length);
		return null;
	};
	// A purchase's lines, with the AI, in one question; else one by one, to count them.
	const meanings: World['meanings'] = o.ai
		? async (r, kind, texts) =>
				keptOrAskedMany(await kitchenFor(k.familyId, r.userId), r, kind, texts)
		: undefined;
	const outcomes = await simulate({
		rules,
		from,
		to,
		happens: o.ifs.happens && { ...o.ifs.happens, ownerId: userId },
		world: (minute, deduced) => {
			const then = momentOf(minute);
			return withIfs(
				worldOf(
					k.familyId,
					{ today: then.day, time: then.time, from, to },
					{ meaning, meanings, deduced }
				),
				o.ifs,
				userId
			);
		},
		tells: (r, act, w) => tellsSaid(k.familyId, r, act, w, (id) => o.ifs.away && id === userId)
	});
	let cost: number | null = 0;
	for (const letters of unasked.values()) {
		const one = await guessCost(DEFAULT_MODEL, letters, MATCH_TOKENS);
		cost = one === null || cost === null ? null : cost + one;
	}
	return { outcomes, unasked: unasked.size, cost: unasked.size ? cost : null };
}

// ——— «Ahora mismo» (#666) ———

/** What may come today of something deduced: at what time (null, when something happens) and what. */
export interface FactComes {
	ruleId: number;
	rule: string;
	at: string | null;
	said: string;
}

/** Something a rule deduced that still holds, and what it may bring today. */
export interface FactNow {
	/** The memory's: to forget it («Ya está»). */
	id: number;
	text: string;
	/** Theirs (null, the house's). */
	mine: boolean;
	/** The rule that deduced it, as read; null, gone since. */
	rule: string | null;
	because: string | null;
	/** `HH:MM` if today; else its day, `YYYY-MM-DD`. */
	since: { day: string; time: string };
	/** Its last day; null, for good. */
	until: string | null;
	comes: FactComes[];
}

/** Whether `r` has `text` as a condition (not negated): by its words, or by its meaning kept. */
const waitsOnFact = (r: Rule, text: string) =>
	conditionsIn(r.spec).some(
		(c) =>
			c.kind === 'recuerdo' &&
			!c.negate &&
			(hasWords(c.words, text) || r.matches[matchKey('recuerdo', text)]?.ok === true)
	);

/**
 * «Ahora mismo» (#666): what the rules `userId` sees deduced and still holds (theirs and the
 * house's), each with the rules that wait on it and what they would do in the rest of today,
 * worked out as «¿Qué pasaría…?» does from now, with the world as it is: what is said is what the
 * server will do. Nothing told nor kept, and no AI asked (only meanings already kept).
 */
export async function rulesNow(k: Kitchen, userId: string): Promise<FactNow[]> {
	const facts = (await listMemories(k, userId)).filter((m) => m.ruleId !== null);
	if (!facts.length) return [];
	const rules = await listRules(k, userId);
	const today = localDay();
	const now = minutesOf(today, localTime());
	const end = minutesOf(today, '23:59');
	const related = (m: (typeof facts)[number]) =>
		rules.filter(
			(r) => !r.paused && (m.userId === null || r.userId === m.userId) && waitsOnFact(r, m.text)
		);
	const waiting = [...new Map(facts.flatMap(related).map((r) => [r.id, r])).values()];
	const outcomes =
		waiting.length && now < end
			? await simulate({
					rules: waiting,
					from: now + 1,
					to: end,
					world: (minute, deduced) => {
						const then = momentOf(minute);
						return worldOf(
							k.familyId,
							{ today: then.day, time: then.time, from: now + 1, to: end },
							{ meaning: async (r, kind, text) => r.matches[matchKey(kind, text)] ?? null, deduced }
						);
					},
					tells: (r, act, w) => tellsSaid(k.familyId, r, act, w, () => false)
				})
			: [];
	return facts.map((m) => {
		const at = m.updatedAt;
		const comes = related(m).flatMap((r): FactComes[] => {
			const base = { ruleId: r.id, rule: ruleSaid(r) };
			const firedToday = r.lastFiredAt && localDay(r.lastFiredAt) === today;
			const done: FactComes[] = firedToday
				? [
						{
							...base,
							at: localTime(r.lastFiredAt!),
							said: `Ya lo hizo hoy${r.lastWhy ? `: ${r.lastWhy}` : ''}.`
						}
					]
				: [];
			// The weather's, told today while it still holds: not again (as checkWeather).
			if (firedToday && (r.spec.once || r.spec.when.kind === 'tiempo')) return done;
			const o = outcomes.find((x) => x.id === r.id);
			// Done today and nothing more to come: only that.
			if (!o || (firedToday && !o.does)) return done;
			const said = o.said.startsWith('Entonces no le toca')
				? `Hoy ya no le toca: se mira ${whenSaid(r.spec.when)}.`
				: o.said;
			return [...done, { ...base, at: o.does ? o.at : null, said }];
		});
		// By the clock first, in its order; then what waits for something to happen.
		comes.sort((a, b) => (a.at ?? '99:99').localeCompare(b.at ?? '99:99'));
		return {
			id: m.id,
			text: m.text,
			mine: m.userId !== null,
			rule: rules.find((r) => r.id === m.ruleId)?.understood ?? null,
			because: m.because,
			since: { day: localDay(at), time: localTime(at) },
			until: m.untilDay,
			comes
		};
	});
}

/** A failure the satellite tells later than this (it was offline): kept, not told on the phone. */
const SATELLITE_TELL_MS = 30 * 60_000;

/**
 * What a satellite did with one of its rules (#651, phase 3), as it tells it (also late, after
 * being without internet): kept as Seilide keeps what it does itself (`fire`, `switchFor`): its
 * last time and why, once paused, what it did in the Buzón; if it could not, whom it is for told,
 * unless that was more than half an hour ago (then only kept). Its moment missed, an errand is
 * paused with why, as `missedMoment`. Only a plug rule of the family, and each time once.
 */
export async function satelliteDid(k: Kitchen, satelliteName: string, d: RuleDone) {
	// Its rule may be someone's (#682): the route took only what was offered to that satellite.
	const wk = wholeFamilyKitchen(k.familyId);
	const [r] = await wk.run((tx) =>
		tx
			.select(COLUMNS)
			.from(rule)
			.where(and(eq(rule.familyId, k.familyId), eq(rule.id, d.id)))
	);
	// A satellite keeps only a rule of one plug alone (satellite-rule-of.ts).
	const act = r ? simpleOf(r.spec)?.act : undefined;
	const p = act?.then === 'enchufe' ? act.plug : null;
	if (!r || !act || !p) return false;
	const key = `satelite:${d.key}`;
	if (r.fired.includes(key)) return false;
	const when = new Date(d.at);
	const time = localTime(when);
	const rk = await kitchenFor(k.familyId, r.userId);
	const did = d.missed
		? `su hora pasó sin que «${satelliteName}» pudiera hacerlo (sin hora o apagado)`
		: d.failed
			? `a las ${time}, «${satelliteName}» no ha podido: «${p.name}» ${d.failed}`
			: `a las ${time}, «${satelliteName}»: ${plugSaid(p, 'hecho')}`;
	const fired = [...r.fired.filter((f) => f !== key), key].slice(-KEEP_FIRED);
	await wk.run((tx) =>
		tx
			.update(rule)
			.set({
				fired,
				lastWhy: did,
				...(d.missed ? {} : { lastFiredAt: when }),
				...(r.spec.once ? { paused: true } : {})
			})
			.where(eq(rule.id, r.id))
	);
	console.info(`[reglas] «${r.understood}»: ${did}`, { id: r.id, satellite: satelliteName });
	if (d.missed) return true;
	if (!d.failed) {
		// For the plug's card: the change it heard was only guessed until now.
		const on = p.pause !== undefined ? !p.pause : p.on;
		await satelliteSwitched(k.familyId, p.plugId, {
			on,
			at: when.toISOString(),
			by: 'regla',
			ruleId: r.id,
			rule: r.understood,
			who: satelliteName,
			...(p.minutes && p.pause === undefined
				? { until: new Date(d.at + p.minutes * 60_000).toISOString() }
				: {})
		});
		await keepQuietly(k.familyId, await recipients(rk, r, act), {
			kind: 'regla',
			level: 'normal',
			title: `🔌 ${capital(plugSaid(p, 'hecho'))}`,
			body: `Lo ha hecho «${satelliteName}» a las ${time}. Era para: ${ruleSaid(r)}`,
			tag: `regla-${r.id}-hecho`,
			url: '/reglas?ver=encargos',
			ttl: 6 * 3600
		});
		return true;
	}
	if (Date.now() - d.at <= SATELLITE_TELL_MS)
		await tell(k.familyId, await recipients(rk, r, act), {
			kind: 'regla',
			level: 'normal',
			title: `🔌 No he podido ${plugVerb(p, 'hacer')} «${p.name}»`,
			body: `«${p.name}» ${d.failed}. Era para: ${ruleSaid(r)}`,
			tag: `regla-${r.id}-enchufe`,
			url: '/reglas?ver=encargos',
			ttl: 6 * 3600
		});
	return true;
}
