/**
 * A rule of the family (#331, phases 2 and 3) as data: when it is looked at, what has to hold
 * then, and whom it tells what. The AI writes it from what was said (server/rules.ts,
 * `translateRule`); the server checks it itself, without the AI. Words are matched as the voice's
 * memory does: accents and case aside, the same first five letters («tendida», «tendido»).
 */

import { dayName } from 'comun/agenda.ts';
import {
	euros,
	EXPENSE_CATEGORIES,
	isCategory,
	MAX_CENTS,
	type ExpenseCategory
} from 'comun/expenses.ts';
import { timeLabel } from 'comun/timer-names.ts';
import { SOUNDING, type SoundingWhat } from 'comun/sounding.ts';
import { fold } from 'comun/music.ts';

/**
 * When: an agenda event that starts (`minutesBefore` it), a post-it or something on the list
 * that goes up, something the voice is asked to remember, a trip that starts or ends (theirs; the
 * house's, anyone's), every day at `time`; the weather that comes to be (looked at every half
 * hour), a dose still not marked `minutesAfter` its time, something said to the voice (phase 4:
 * «cuando diga que pongo la lavadora», by its words or its meaning), a purchase saved in Gastos (#451:
 * «si compro bebida», by what it has), a plug's appliance that starts or ends a cycle (#528:
 * «cuando acabe la lavadora», by the plug's name or kind), one day at one time (#557, an
 * errand: «mañana a las 9», once), or arriving at or leaving a place (#593: «cuando llegue a
 * casa», by OwnTracks on the person's phone; only their own rules), or an event of the Agenda
 * marked as done (#600: «cuando marque como hecha la peluquería», by its title), or every day at
 * sunset where the family lives, or `minutesBefore` it (#666: «una hora antes de anochecer»).
 */
export const TRIGGERS = [
	'agenda',
	'nevera',
	'recuerdo',
	'dicho',
	'viaje_empieza',
	'viaje_acaba',
	'cada_dia',
	'tiempo',
	'toma_sin_marcar',
	'compra',
	'enchufe',
	'en_fecha',
	'lugar',
	'cita_hecha',
	'anochecer'
] as const;
export type TriggerKind = (typeof TRIGGERS)[number];

/**
 * A plug's moment (#528), as plugs/watch.ts reads its watts: a cycle starts (working a few
 * minutes: a wash, not a blip) or ends (idle a few minutes after one).
 */
export const PLUG_MOMENTS = ['empieza', 'termina'] as const;
export type PlugMoment = (typeof PLUG_MOMENTS)[number];

/** A place's moment (#593), as OwnTracks tells it from the phone: arriving or leaving. */
export const PLACE_MOMENTS = ['llega', 'sale'] as const;
export type PlaceMoment = (typeof PLACE_MOMENTS)[number];

/**
 * What has to hold too (or not, `negate`): being away on a trip today, something remembered, a
 * post-it or something on the list, something in today's agenda, the weather in the next hours,
 * what the solar panels will do (Energía → Previsión, #513), or the temperature a sensor reads at
 * home (#508, #557: «si en casa hay menos de 15 grados»), or something sounding in the house now
 * (#708: «salvo que haya algo sonando»); being now at one of one's places (#708, OwnTracks, only
 * one's own), the time and the day of the week, or night where the family lives.
 */
export const CONDITIONS = [
	'de_viaje',
	'recuerdo',
	'nevera',
	'agenda_hoy',
	'tiempo',
	'placas',
	'temperatura',
	'casa_suena',
	'en_lugar',
	'franja',
	'de_noche',
	'respuesta'
] as const;
export type ConditionKind = (typeof CONDITIONS)[number];

/** The days of the week, as a rule says them; `getUTCDay`'s order from Monday. */
export const WEEKDAYS = [
	'lunes',
	'martes',
	'miercoles',
	'jueves',
	'viernes',
	'sabado',
	'domingo'
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/**
 * A span of the day and the week (#708): from `from` to `to` (`HH:MM`; null, from midnight or to
 * midnight; `from` after `to`, across midnight), on `days` (none, every day).
 */
export interface TimeWindow {
	from: string | null;
	to: string | null;
	days: Weekday[];
}

/**
 * The panels' (#513 phase 4), as Energía → Previsión forecasts them: sun to spare today (still to
 * come), the battery not lasting tonight, or little sun tomorrow (less than half of today's).
 */
export const SOLAR_CHECKS = ['sobra_sol', 'bateria_no_llega', 'poco_sol_manana'] as const;
export type SolarCheck = (typeof SOLAR_CHECKS)[number];

/** The weather looked at (Open-Meteo): rain, frost, heat, wind or snow. */
export const WEATHERS = ['lluvia', 'helada', 'calor', 'viento', 'nieve'] as const;
export type WeatherKind = (typeof WEATHERS)[number];

/**
 * The weather in the next `hours` hours, at home or where its person is (on a trip, where they
 * arrived; else at home): rain from `threshold` % on, frost at or under `threshold` °C, heat at or
 * over it, wind from `threshold` km/h, any snow.
 */
export interface WeatherCheck {
	what: WeatherKind;
	hours: number;
	threshold: number;
	where: 'casa' | 'donde_este';
}

/** Each one's threshold when none is said. */
export const WEATHER_THRESHOLD: Record<WeatherKind, number> = {
	lluvia: 60,
	helada: 0,
	calor: 35,
	viento: 50,
	nieve: 0
};

/** A dose still not marked this long after its time, by default. */
export const DOSE_LATE_MIN = 30;

export interface Trigger {
	kind: TriggerKind;
	/**
	 * For agenda, cita_hecha, nevera, recuerdo and compra: the words it has to have («padres»); for toma_sin_marcar,
	 * whose doses (their names); for enchufe, the plug's name or kind («lavadora»); none, any.
	 */
	words: string[];
	/** For agenda and the trips: this long before it starts; 0, when it starts; for anochecer, before sunset. */
	minutesBefore: number;
	/** For cada_dia and en_fecha: `HH:MM`. */
	time: string | null;
	/** For en_fecha (#557): `YYYY-MM-DD`. */
	day?: string | null;
	/** For tiempo. */
	weather?: WeatherCheck | null;
	/** For toma_sin_marcar: this long after its time (unset: `DOSE_LATE_MIN`). */
	minutesAfter?: number;
	/** For enchufe: when its cycle starts or ends. */
	plug?: PlugMoment;
	/** For lugar (#593): arriving or leaving; its words, the place's name («casa»). */
	place?: PlaceMoment;
}

/**
 * A sensor's temperature (#557): under or over `degrees` °C, in that sensor (its id, and its name
 * then, to show) or, with none, in the one of «la casa» (marked in Enchufes → Temperatura, or the
 * only one), as it is when looked at. Only a recent reading counts (rule-check.ts).
 */
export interface TemperatureCheck {
	sensorId: string | null;
	name: string | null;
	below: boolean;
	degrees: number;
}

/** «en casa hay menos de 15 °C», «en «Dormitorio» hay más de 25 °C». */
export const temperatureSaid = (t: TemperatureCheck) =>
	`en ${t.name ? `«${t.name}»` : 'casa'} hay ${t.below ? 'menos' : 'más'} de ${t.degrees.toLocaleString('es-ES')} °C`;

export interface Condition {
	kind: ConditionKind;
	words: string[];
	negate: boolean;
	/** For tiempo. */
	weather?: WeatherCheck | null;
	/** For placas. */
	solar?: SolarCheck | null;
	/** For temperatura. */
	temperature?: TemperatureCheck | null;
	/** For casa_suena (#708): what has to sound, music, the TV or anything. */
	sounding?: SoundingWhat;
	/** For franja (#708). */
	window?: TimeWindow;
	/** For respuesta (#710): what an earlier «pregunta» got, compared. */
	answer?: AnswerCheck;
}

/** What a step that asks the AI gets back (#710): yes or no, a number, or one of its choices. */
export const ASK_RETURNS = ['si_no', 'numero', 'opcion'] as const;
export type AskReturns = (typeof ASK_RETURNS)[number];
export type AskValue = boolean | number | string;

/**
 * An answer looked at (#710): `into`'s, the name a «pregunta» kept it as; `si`, a yes (with
 * `negate`, a no), `mas_de`/`menos_de` a number, `es` one of its choices.
 */
export interface AnswerCheck {
	name: string;
	compare: 'si' | 'mas_de' | 'menos_de' | 'es';
	value: number | string | null;
}

export interface RuleNotice {
	/** Who is told: whose it is, the whole family, or these people of it. */
	to: 'yo' | 'casa' | 'personas';
	/** For `personas`: their accounts, and their names to show. */
	userIds: string[];
	names: string[];
	text: string;
	level: 'normal' | 'urgente';
}

/**
 * What a rule that deduces (phase 4) keeps: a memory of its person (the house's, if it is the
 * house's), «Hay ropa tendida», until `days` from the day it is deduced (0, that day).
 */
export interface Deduction {
	text: string;
	days: number;
}

/**
 * What a rule that starts a timer keeps: one of the house's, `minutes` from then, rung in the whole
 * house with `label` (alarms.ts, `startTimerAt`): «Saca las bebidas del congelador», an hour after
 * the purchase.
 */
export interface RuleTimer {
	minutes: number;
	label: string;
}

/** What it would do, in words: «pondría un temporizador de 1 hora en casa: «Sacar las bebidas…»». */
export const timerSaid = (t: RuleTimer, verb: string) =>
	`${verb} un temporizador de ${timeLabel(t.minutes * 60)} en casa: «${t.label}»`;

/**
 * What a rule that switches a plug keeps (#557, an errand: «a las 9 pon el termo una hora»): which
 * plug of Enchufes (its id, and its name as it was then, to show), on or off, and for how long
 * (null, it stays so), with the plug's own timer (`toggle_after`), so it goes back even without
 * Seilide. Its padlock and its pause are looked at when it is done, as by voice.
 */
export interface RulePlug {
	plugId: string;
	name: string;
	on: boolean;
	minutes: number | null;
	/**
	 * Set: its pause put (true) or taken off (false) instead of switching it («pon el termo en pausa
	 * el lunes»); `on` and `minutes`, then, unused. Unset (older ones): switched.
	 */
	pause?: boolean;
}

/** A rule switches a plug for at most this long: a misunderstood one is a heater on all day. */
export const MAX_PLUG_MIN = 4 * 60;

/** How a plug's action is said: done, would do, will do, or to do. */
export type PlugTense = 'hecho' | 'haria' | 'hara' | 'hacer';
const PLUG_VERBS: Record<'on' | 'off' | 'pause' | 'unpause', Record<PlugTense, string>> = {
	on: { hecho: 'encendido', haria: 'encendería', hara: 'encenderá', hacer: 'encender' },
	off: { hecho: 'apagado', haria: 'apagaría', hara: 'apagará', hacer: 'apagar' },
	pause: {
		hecho: 'puesto en pausa',
		haria: 'pondría en pausa',
		hara: 'pondrá en pausa',
		hacer: 'poner en pausa'
	},
	unpause: {
		hecho: 'quitado la pausa de',
		haria: 'quitaría la pausa de',
		hara: 'quitará la pausa de',
		hacer: 'quitar la pausa de'
	}
};

/** «encendería», «puesto en pausa», «quitar la pausa de»: the verb, without the plug. */
export const plugVerb = (p: RulePlug, tense: PlugTense) =>
	PLUG_VERBS[p.pause === undefined ? (p.on ? 'on' : 'off') : p.pause ? 'pause' : 'unpause'][tense];

/** «encendería «Termo» 1 hora», «apagado «Tele»», «pondrá en pausa «Termo»». */
export const plugSaid = (p: RulePlug, tense: PlugTense) =>
	`${plugVerb(p, tense)} «${p.name}»${p.pause === undefined && p.minutes ? ` ${timeLabel(p.minutes * 60)}` : ''}`;

/**
 * What a rule that proposes an expense keeps (#600): offered to who marked the event as done, under
 * it and in their Buzón; nothing goes into Dinero without their yes. `total` in cents.
 */
export interface RuleExpense {
	total: number;
	store: string;
	category: ExpenseCategory;
}

/** What it would do, in words: «propondría un gasto de 10,00 € en «Peluquería»». */
export const expenseSaid = (e: RuleExpense, verb: string) =>
	`${verb} un gasto de ${euros(e.total)} en «${e.store}»`;

/** A rule's timer lasts at most a day (`MAX_TIMER_SEC`). */
const MAX_TIMER_MIN = 24 * 60;

/** A deduction lasts at most this long. */
const MAX_DEDUCED_DAYS = 30;
/** Rules paused or resumed at once by one action (#741). */
export const MAX_SWITCHED_RULES = 10;

export const ACTIONS = [
	'avisar',
	'deducir',
	'temporizador',
	'enchufe',
	'gasto',
	'musica',
	'pausar_reglas',
	'reanudar_reglas'
] as const;

/** Rules paused or resumed by another (#741, phase 3b): by their numbers, said as they read. */
export interface RuleSwitch {
	ids: number[];
	said: string[];
}

/** «pausaría «Si falta leche, avisa» y 1 más». */
export function rulesSaid(rs: RuleSwitch, paused: boolean, would: boolean) {
	const verb = paused ? (would ? 'pausaría' : 'pausará') : would ? 'reanudaría' : 'reanudará';
	const shown = rs.said.slice(0, 2).map((s) => `«${s}»`);
	const more = rs.said.length - shown.length;
	return `${verb} ${shown.join(', ')}${more > 0 ? ` y ${more} más` : ''}`;
}

/**
 * What a rule that takes its person's music home does (#700): what their phone plays, if it was
 * sounding, goes on in the whole house (Snapcast), where it was; the phone stops.
 */
export const musicSaid = (verb: string) => `${verb} con tu música en toda la casa`;
export type RuleAction = (typeof ACTIONS)[number];

/**
 * What a step does, in words (#710): «deduciría «Hay ropa tendida»», «pondrá un temporizador…»,
 * «avisaría»; `would`, as it would now, else as it will.
 */
export function actSaid(
	act: Pick<RuleAct, 'then' | 'deduce' | 'timer' | 'plug' | 'expense' | 'rules'>,
	would: boolean
) {
	if (act.then === 'deducir' && act.deduce)
		return `${would ? 'deduciría' : 'deducirá'} «${act.deduce.text}»`;
	if (act.then === 'temporizador' && act.timer)
		return timerSaid(act.timer, would ? 'pondría' : 'pondrá');
	if (act.then === 'enchufe' && act.plug) return plugSaid(act.plug, would ? 'haria' : 'hara');
	if (act.then === 'gasto' && act.expense)
		return expenseSaid(act.expense, would ? 'propondría' : 'propondrá');
	if (act.then === 'musica') return musicSaid(would ? 'seguiría' : 'seguirá');
	if ((act.then === 'pausar_reglas' || act.then === 'reanudar_reglas') && act.rules)
		return rulesSaid(act.rules, act.then === 'pausar_reglas', would);
	return would ? 'avisaría' : 'avisará';
}

/** As `actSaid`, and if it needs a yes (#711), said so: «encendería «Termo» 1 hora si lo apruebas». */
export const actWithYes = (
	act: Parameters<typeof actSaid>[0] & { supervised?: boolean },
	would: boolean
) => `${actSaid(act, would)}${act.supervised ? ' si lo apruebas' : ''}`;

/** Several, «avisaría y encendería «Lámpara» 30 min». */
export const actsSaid = (
	acts: (Parameters<typeof actSaid>[0] & { supervised?: boolean })[],
	would: boolean
) =>
	acts.length
		? acts.map((a) => actWithYes(a, would)).join(' y ')
		: // Only an `expand` (#711): the AI decides what.
			`${would ? 'dejaría' : 'dejará'} decidir a la IA qué hacer`;

/**
 * What one step of a rule does (#710): what a whole rule did before, one action: tell (`notice`),
 * deduce (`deduce`), start a timer in the house (`timer`), switch a plug (`plug`, #557; its notice,
 * only if it cannot), propose an expense (`expense`, #600) or take its person's music home
 * (`musica`, #700).
 */
export interface RuleAct {
	then: RuleAction;
	deduce?: Deduction | null;
	timer?: RuleTimer | null;
	plug?: RulePlug | null;
	expense?: RuleExpense | null;
	/** For «pausar_reglas» and «reanudar_reglas» (#741): which. */
	rules?: RuleSwitch | null;
	notice: RuleNotice;
	/**
	 * Said out loud too, on the family's satellites, when one it is for is at home (not on a trip)
	 * and it is not the quiet hours (an urgent one, even then). Unset: the house's.
	 */
	say?: boolean;
	/**
	 * Only with its person's yes (#711, Pizca's `supervised`): not done when reached, but offered
	 * in their Buzón with the others of that time, all done or none. Unset: done (`autonomous`).
	 */
	supervised?: boolean;
}

/**
 * A rule's tree (#710), as a list (a strict schema takes no recursion): a node asks (`if`, all its
 * conditions at once) and goes on by `then` or `else`, or does (`do`) and goes on by `next`; null,
 * the end. The first is where it starts. `said`, the step in words, for its card: «si no suena nada
 * en casa», «sigo con tu música en toda la casa».
 */
export interface RuleIf {
	id: string;
	said: string;
	if: Condition[];
	then: string | null;
	else: string | null;
}
export interface RuleDo {
	id: string;
	said: string;
	do: RuleAct;
	next: string | null;
}
/**
 * A step that asks the family's AI when it is reached (#710), with what is known then: its answer
 * kept as `into`, for the conditions «respuesta» after it. Never an action of its own.
 */
export interface RuleAsk {
	id: string;
	said: string;
	ask: { question: string; returns: AskReturns; choices: string[]; into: string };
	next: string | null;
}
/**
 * A step whose steps are not written yet (#711, Pizca's `expand`): when it is reached, the family's
 * AI writes them, for what happened then (`prompt`, what to think about). What they do is done by
 * itself only if it is of a kind in `allow` (and a notice, only to whom the rule is for); anything
 * else, offered (`supervised`). Then on, by `next`.
 */
export interface RuleExpand {
	id: string;
	said: string;
	expand: { prompt: string; allow: RuleAction[] };
	next: string | null;
}
/**
 * What can fail in a rule (#711, phase 4): the AI not answering a question or an `expand`
 * («ia_falla»), something not known now («sin_saber»), a plug not connected or not answering
 * («desconectado»), or one that does not let it (padlock, pause, not allowed: «no_deja»).
 */
export const RULE_ERRORS = ['ia_falla', 'sin_saber', 'desconectado', 'no_deja'] as const;
export type RuleError = (typeof RULE_ERRORS)[number];

/**
 * Pizca's `begin … rescue … end` (#711, phase 4): its steps (`body`, ending in null, back here),
 * and if one fails with one of `errors` (none: any), tried again up to `retry` times, `waitS`
 * apart, then `rescue`'s steps; if one of those fails too, the rule stops there, unless
 * `onFailure` is «seguir». Then on, by `next`. Never inside another.
 */
export interface RuleTry {
	id: string;
	said: string;
	try: {
		body: string | null;
		rescue: string | null;
		errors: RuleError[];
		retry: number;
		waitS: number;
		onFailure: 'parar' | 'seguir';
	};
	next: string | null;
}
export type RuleNode = RuleIf | RuleDo | RuleAsk | RuleExpand | RuleTry;

export const isDo = (n: RuleNode): n is RuleDo => 'do' in n;
export const isAsk = (n: RuleNode): n is RuleAsk => 'ask' in n;
export const isIf = (n: RuleNode): n is RuleIf => 'if' in n;
export const isExpand = (n: RuleNode): n is RuleExpand => 'expand' in n;
export const isTry = (n: RuleNode): n is RuleTry => 'try' in n;
/** Where a step goes on to: an if's two sides, a `begin`'s steps, rescue and after, or its next. */
export const nextsOf = (n: RuleNode) =>
	isIf(n) ? [n.then, n.else] : isTry(n) ? [n.try.body, n.try.rescue, n.next] : [n.next];

/** Tried again at most this many times, and waited at most this long between (#711). */
export const MAX_RETRY = 3;
export const MAX_RETRY_WAIT_S = 60;
/** And at most this many `begin` in a rule. */
export const MAX_TRIES = 2;

/**
 * What an `expand` wrote may do by itself (#711): what the rule allowed when it was saved, and a
 * notice only to whom the rule is for; anything else needs a yes.
 */
export const granted = (act: RuleAct, allow: readonly RuleAction[]) =>
	!act.supervised && allow.includes(act.then) && (act.then !== 'avisar' || act.notice.to === 'yo');

/** «sí», «no», «3», «lluvia». */
export const answerSaid = (v: AskValue) =>
	typeof v === 'boolean'
		? v
			? 'sí'
			: 'no'
		: typeof v === 'number'
			? v.toLocaleString('es-ES')
			: v;

/** At most this many steps in a rule, and of them doing. */
export const MAX_NODES = 8;
export const MAX_ACTS = 4;
/** And of them asking the AI (#710): each one, a request when it is reached. */
export const MAX_ASKS = 2;
/** And of them written by the AI when reached (#711): one, a request each time it fires. */
export const MAX_EXPANDS = 1;

export interface RuleSpec {
	when: Trigger;
	/** Its tree (#710). Unset: one from before, or a template: its conditions and its action below. */
	nodes?: RuleNode[];
	/** Told once, and then paused. */
	once: boolean;
	/** Activated from one ready (rule-templates.ts, phase 7): which. */
	template?: string;
	// Before #710 (and the templates): all its conditions, and one action.
	conditions?: Condition[];
	then?: RuleAction;
	deduce?: Deduction | null;
	timer?: RuleTimer | null;
	plug?: RulePlug | null;
	expense?: RuleExpense | null;
	notice?: RuleNotice;
	say?: boolean;
}

const NO_NOTICE: RuleNotice = { to: 'yo', userIds: [], names: [], text: '', level: 'normal' };

/**
 * A rule's tree (#710): its own; one from before, its conditions (if any) and then its action, as
 * a tree of one or two steps.
 */
export function nodesOf(spec: RuleSpec): RuleNode[] {
	if (spec.nodes?.length) return spec.nodes;
	const act: RuleAct = {
		then: spec.then ?? 'avisar',
		deduce: spec.deduce ?? null,
		timer: spec.timer ?? null,
		plug: spec.plug ?? null,
		expense: spec.expense ?? null,
		notice: spec.notice ?? NO_NOTICE,
		...(spec.say === undefined ? {} : { say: spec.say })
	};
	const does: RuleDo = { id: 'haz', said: '', do: act, next: null };
	const conditions = spec.conditions ?? [];
	return conditions.length
		? [{ id: 'si', said: '', if: conditions, then: 'haz', else: null }, does]
		: [does];
}

/** All it may do, in its order. */
export const actsOf = (spec: RuleSpec) =>
	nodesOf(spec)
		.filter(isDo)
		.map((n) => n.do);

/** All the conditions it may look at. */
export const conditionsIn = (spec: RuleSpec) => nodesOf(spec).flatMap((n) => (isIf(n) ? n.if : []));

/**
 * The rule as it was before #710, if it is one: its conditions (all at once) and one action, with
 * no «si no» nor «después»; null, a tree. What one action alone is about (an errand, a plug kept
 * by its satellite) asks this.
 */
export function simpleOf(spec: RuleSpec): { conditions: Condition[]; act: RuleAct } | null {
	const nodes = nodesOf(spec);
	const [first, second] = nodes;
	if (nodes.length === 1 && isDo(first!) && first.next === null)
		return { conditions: [], act: first.do };
	if (
		nodes.length === 2 &&
		isIf(first!) &&
		first.else === null &&
		isDo(second!) &&
		first.then === second.id &&
		second.next === null
	)
		return { conditions: first.if, act: second.do };
	return null;
}

/**
 * Its tree as its card reads it (#710), in lines with their depth: «Si no suena nada en casa:»,
 * then what it does, «Si no:» and the other side; what comes after a step, at its depth. Empty for
 * one from before (its sentence says it all).
 */
export function treeLines(spec: RuleSpec): { depth: number; text: string }[] {
	if (!spec.nodes?.length || simpleOf(spec)) return [];
	const byId = new Map(spec.nodes.map((n) => [n.id, n]));
	const next = (n: RuleNode) => (isIf(n) ? [n.then, n.else] : [n.next]);
	// Every step reachable from `id`, nearest first.
	const reach = (id: string | null) => {
		const found: string[] = [];
		const queue = [id];
		while (queue.length) {
			const at = queue.shift();
			const n = at ? byId.get(at) : undefined;
			if (!n || found.includes(n.id)) continue;
			found.push(n.id);
			queue.push(...next(n));
		}
		return found;
	};
	const lines: { depth: number; text: string }[] = [];
	const from = (id: string | null, depth: number, stop: string | null) => {
		while (id && id !== stop && lines.length < 3 * MAX_NODES) {
			const n = byId.get(id);
			if (!n) return;
			if (isDo(n)) {
				// One that needs a yes (#711), marked: ✋.
				lines.push({ depth, text: `→ ${n.do.supervised ? '✋ ' : ''}${capitalized(n.said)}` });
				id = n.next;
				continue;
			}
			if (isTry(n)) {
				// A `begin` (#711): what it tries, and what if it fails.
				const { retry, rescue, body } = n.try;
				lines.push({ depth, text: `🔁 ${capitalized(n.said || 'intento')}:` });
				from(body, depth + 1, null);
				lines.push({
					depth,
					text: `Si falla${retry ? `, tras intentarlo ${retry} ${retry === 1 ? 'vez' : 'veces'} más` : ''}:`
				});
				if (rescue) from(rescue, depth + 1, null);
				else lines.push({ depth: depth + 1, text: '→ Sigo' });
				id = n.next;
				continue;
			}
			if (isExpand(n)) {
				lines.push({ depth, text: `🪄 ${capitalized(n.said)}` });
				id = n.next;
				continue;
			}
			if (isAsk(n)) {
				lines.push({ depth, text: `❓ ${capitalized(n.said)}` });
				id = n.next;
				continue;
			}
			// Where both sides meet again: after them, at this depth.
			const other = reach(n.else);
			const join = reach(n.then).find((x) => other.includes(x)) ?? null;
			lines.push({ depth, text: `${capitalized(n.said)}:` });
			from(n.then, depth + 1, join);
			if (n.else && n.else !== join) {
				lines.push({ depth, text: 'Si no:' });
				from(n.else, depth + 1, join);
			}
			if (join) lines.push({ depth, text: 'Después:' });
			id = join;
		}
	};
	from(spec.nodes[0]!.id, 0, null);
	return lines;
}

const capitalized = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** «Al anochecer» before sunset (#666) at most this long: further, it is an afternoon. */
export const MAX_BEFORE_SUNSET_MIN = 6 * 60;

/** «al anochecer», «1 hora antes de anochecer». */
export const sunsetSaid = (minutesBefore: number) =>
	minutesBefore ? `${timeLabel(minutesBefore * 60)} antes de anochecer` : 'al anochecer';

/** An errand's moment (#557): «el sábado 21 a las 09:00»; empty for other rules. */
export const errandWhen = (when: Pick<Trigger, 'kind' | 'day' | 'time'>) =>
	when.kind === 'en_fecha' && when.day && when.time
		? `el ${dayName(when.day)} a las ${when.time}`
		: '';

/**
 * A rule as it is read (#557, phase 3): an errand's sentence carries no day nor time, so it can be
 * moved without the AI; they go first, from its data: «El sábado 21 a las 09:00: si en casa…».
 */
export function ruleSaid(r: { understood: string; spec: Pick<RuleSpec, 'when'> }) {
	const at = errandWhen(r.spec.when);
	if (!at) return r.understood;
	return `${at.charAt(0).toUpperCase()}${at.slice(1)}: ${r.understood.charAt(0).toLowerCase()}${r.understood.slice(1)}`;
}

export const MAX_RULE = 500;
const MAX_WORDS = 8;
const MAX_CONDITIONS = 4;

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
	typeof v === 'string' && (list as readonly string[]).includes(v);

const wordList = (v: unknown) =>
	(Array.isArray(v) ? v : [])
		.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
		.map((w) => w.trim().slice(0, 40))
		.slice(0, MAX_WORDS);

const clock = (v: unknown) =>
	typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null;

/**
 * A rule's span of time (#708) checked: its times as `HH:MM` or null, its days known ones, once
 * each, in order; null if it says nothing (all day, every day) or from and to are the same.
 */
export function windowOf(v: unknown): TimeWindow | null {
	if (!v || typeof v !== 'object') return null;
	const w = v as Record<string, unknown>;
	const from = clock(w.from);
	const to = clock(w.to);
	const said = Array.isArray(w.days) ? w.days : [];
	const days = WEEKDAYS.filter((d) => said.includes(d));
	if (from && from === to) return null;
	if (!from && !to && (!days.length || days.length === WEEKDAYS.length)) return null;
	return { from, to, days: days.length === WEEKDAYS.length ? [] : days };
}

/** `YYYY-MM-DD`, a real day. */
const dayOf = (v: unknown) => {
	if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
	const d = new Date(`${v}T12:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
};

const within = (n: unknown, min: number, max: number, otherwise: number) => {
	const v = Math.round(Number(n));
	return Number.isFinite(v) && v !== 0 ? Math.max(min, Math.min(max, v)) : otherwise;
};

/** As the AI writes it: `ninguno` where there is none. */
export interface TranslatedWeather {
	what: string;
	hours: number;
	threshold: number | null;
	where: string;
}

/** The AI's weather, checked: null if none, or not one there is. */
function weatherOf(w: TranslatedWeather | undefined): WeatherCheck | null {
	if (!w || !isOneOf(WEATHERS, w.what)) return null;
	const threshold = Number(w.threshold);
	return {
		what: w.what,
		hours: within(w.hours, 1, 72, 12),
		threshold:
			w.threshold !== null && Number.isFinite(threshold) ? threshold : WEATHER_THRESHOLD[w.what],
		where: w.where === 'donde_este' ? 'donde_este' : 'casa'
	};
}

/** The AI's temperature, checked: the sensor by its name, or why not. */
function temperatureOf(
	v: { sensor: string; compare: string; degrees: number } | undefined,
	sensors: { id: string; name: string }[]
): TemperatureCheck | string {
	if (!sensors.length) return 'La familia no tiene sensores de temperatura en Enchufes.';
	const degrees = Number(v?.degrees);
	if (!v || !['menos_de', 'mas_de'].includes(v.compare) || !Number.isFinite(degrees))
		return 'Falta qué temperatura esperar.';
	const said = (v.sensor ?? '').trim();
	const sensor = /^(la )?casa$/i.test(said) || !said ? null : sensors.find((s) => s.name === said);
	if (sensor === undefined)
		return `No hay un sensor «${said}»: los hay ${sensors.map((s) => `«${s.name}»`).join(', ')}.`;
	return {
		sensorId: sensor?.id ?? null,
		name: sensor?.name ?? null,
		below: v.compare === 'menos_de',
		degrees: Math.round(degrees * 10) / 10
	};
}

/** A condition as the AI answers it (`RULE_SCHEMA`). */
export interface TranslatedCondition {
	kind: string;
	words: string[];
	negate: boolean;
	weather: TranslatedWeather;
	/** `ninguno` where there is none. */
	solar?: string;
	/** For temperatura: the sensor's name as in the list or «casa», and `ninguno` elsewhere. */
	temperature?: { sensor: string; compare: string; degrees: number };
	/** For casa_suena: `cualquiera`, `musica` or `tele`; `ninguno` elsewhere. */
	sounding?: string;
	/** For franja; elsewhere, nulls and no days. */
	window?: { from: string | null; to: string | null; days: string[] };
	/** For respuesta: the answer's name, how, and to what (as text); elsewhere, empty. */
	answer?: { name: string; compare: string; value: string };
}

/** An action as the AI answers it: what a step that does keeps. */
export interface TranslatedAct {
	then: string;
	deduce: { text: string; days: number };
	timer: { minutes: number; label: string };
	/**
	 * For «enchufe»: the plug's name as in the list, on or off, and minutes (0, it stays so); or its
	 * pause put or taken off (`ninguno`, switched).
	 */
	plug_switch?: { plug: string; on: boolean; minutes: number; pause?: string };
	/** For «gasto»: in euros. */
	expense?: { amount: number; store: string; category: string };
	/** For «pausar_reglas» and «reanudar_reglas» (#741): the rules' numbers, as in the list. */
	rule_switch?: { ids: number[] };
	notice: { to: string; people: string[]; text: string; level: string };
	say: boolean;
	/** Pizca's `supervised` (#711): only with its person's yes. The JSON has none. */
	supervised?: boolean;
}

/**
 * A step of the tree (#710) as the AI answers it: `si` asks (its conditions; `yes` and `no`, the
 * ids where it goes) or `haz` does (its action; `next`). What a kind does not use, empty.
 */
export interface TranslatedNode extends TranslatedAct {
	id: string;
	kind: string;
	said: string;
	conditions: TranslatedCondition[];
	yes: string | null;
	no: string | null;
	next: string | null;
	/** For `pregunta` (#710): what to ask, what it gets back, its choices, and its name. */
	question?: string;
	returns?: string;
	choices?: string[];
	into?: string;
	/** For `expandir` (#711): what the AI thinks about when it is reached, and what it may do alone. */
	prompt?: string;
	allow?: string[];
	/** For `intenta` (#711, phase 4): its steps, its rescue, what it attends to and how. */
	body?: string | null;
	rescue?: string | null;
	errors?: string[];
	retry?: number;
	wait?: number;
	on_failure?: string;
}

/** What the AI answered, as the AI's schema has it (`RULE_SCHEMA`). */
export interface TranslatedRule {
	possible: boolean;
	why_not: string | null;
	understood: string;
	when: {
		kind: string;
		words: string[];
		minutes_before: number;
		minutes_after: number;
		time: string | null;
		weather: TranslatedWeather;
		/** `ninguno` where there is none. */
		plug?: string;
		/** For en_fecha: `YYYY-MM-DD`; null in the others. */
		day?: string | null;
		/** For lugar: `llega` or `sale`; `ninguno` in the others. */
		place?: string;
	};
	/** Its steps, the first where it starts (#710). */
	nodes: TranslatedNode[];
	once: boolean;
}

type Checked<T> = T | { problem: string };
const failed = <T>(x: Checked<T>): x is { problem: string } =>
	typeof x === 'object' && x !== null && 'problem' in x;

interface SpecContext {
	resolve: (name: string) => { userId: string; name: string } | null;
	/** The family's plugs (#557), to switch one by its name. */
	plugs: { id: string; name: string }[];
	/** Its temperature sensors (#557), to look at one by its name. */
	sensors: { id: string; name: string }[];
	/** The rules who says it sees (#741), to pause or resume them by their numbers. */
	rules: { id: number; said: string }[];
	when: TriggerKind;
	/** The answers its «pregunta» steps keep (#710): what each gets back. */
	answers: Map<string, { returns: AskReturns; choices: string[] }>;
}

/** An answer's name as kept: «llueve», «personas». */
const answerName = (v: unknown) =>
	fold(String(v ?? ''))
		.replace(/[^a-z0-9_]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.slice(0, 30);

/** An answer looked at, checked against what its «pregunta» gets back; null if it does not fit. */
function answerOf(
	v: TranslatedCondition['answer'],
	answers: SpecContext['answers']
): AnswerCheck | null {
	const name = answerName(v?.name);
	const asked = answers.get(name);
	if (!asked) return null;
	const compare = v?.compare;
	if (asked.returns === 'si_no') return compare === 'si' ? { name, compare, value: null } : null;
	if (asked.returns === 'numero') {
		const value = Number(String(v?.value ?? '').replace(',', '.'));
		return (compare === 'mas_de' || compare === 'menos_de') && Number.isFinite(value)
			? { name, compare, value }
			: null;
	}
	const choice = asked.choices.find((c) => fold(c) === fold(String(v?.value ?? '')));
	return compare === 'es' && choice ? { name, compare, value: choice } : null;
}

/** A step's conditions checked: the ones the server can look at, at most `MAX_CONDITIONS`. */
function conditionsOf(list: unknown, ctx: SpecContext): Checked<Condition[]> {
	const said = (Array.isArray(list) ? list : []) as TranslatedCondition[];
	// A sensor's temperature (#557): by its name, or «la casa»'s; one there is not, said.
	const temperatures = said.map((c) =>
		c?.kind === 'temperatura' ? temperatureOf(c.temperature, ctx.sensors) : null
	);
	const wrong = temperatures.find((x) => typeof x === 'string');
	if (wrong) return { problem: wrong };
	return said
		.map((c, i) => ({ c, temperature: temperatures[i] }))
		.filter(
			({ c }) =>
				isOneOf(CONDITIONS, c?.kind) &&
				(c.kind !== 'tiempo' || weatherOf(c.weather)) &&
				(c.kind !== 'placas' || isOneOf(SOLAR_CHECKS, c.solar)) &&
				(c.kind !== 'franja' || windowOf(c.window)) &&
				(c.kind !== 'respuesta' || answerOf(c.answer, ctx.answers))
		)
		.slice(0, MAX_CONDITIONS)
		.map(({ c, temperature }) => ({
			kind: c.kind as ConditionKind,
			words: wordList(c.words),
			negate: c.negate === true,
			...(c.kind === 'tiempo' ? { weather: weatherOf(c.weather) } : {}),
			...(c.kind === 'placas' ? { solar: c.solar as SolarCheck } : {}),
			...(c.kind === 'temperatura' && temperature && typeof temperature !== 'string'
				? { temperature }
				: {}),
			// «Salvo que haya algo sonando»: anything, unless it says music or the TV.
			...(c.kind === 'casa_suena'
				? { sounding: isOneOf(SOUNDING, c.sounding) ? c.sounding : 'cualquiera' }
				: {}),
			...(c.kind === 'franja' ? { window: windowOf(c.window)! } : {}),
			...(c.kind === 'respuesta' ? { answer: answerOf(c.answer, ctx.answers)! } : {})
		}));
}

/** A step's action checked: what it needs, there. */
function actOf(t: TranslatedAct, ctx: SpecContext): Checked<RuleAct> {
	const { plugs, resolve } = ctx;
	const then = isOneOf(ACTIONS, t.then) ? t.then : 'avisar';
	const asked = t.plug_switch;
	const switched = then === 'enchufe' ? (plugs.find((p) => p.name === asked?.plug) ?? null) : null;
	if (then === 'enchufe' && !switched)
		return {
			problem: plugs.length
				? `No hay un enchufe «${asked?.plug ?? ''}»: los hay ${plugs.map((p) => `«${p.name}»`).join(', ')}.`
				: 'La familia no tiene enchufes en Enchufes.'
		};
	const pause = asked?.pause === 'poner' ? true : asked?.pause === 'quitar' ? false : undefined;
	const plugMinutes = pause === undefined ? Math.round(Number(asked?.minutes) || 0) : 0;
	if (then === 'enchufe' && (plugMinutes < 0 || plugMinutes > MAX_PLUG_MIN))
		return { problem: `Un enchufe se programa como mucho ${timeLabel(MAX_PLUG_MIN * 60)}.` };
	const deduced = (t.deduce?.text ?? '').trim().slice(0, MAX_RULE);
	if (then === 'deducir' && !deduced) return { problem: 'Falta qué deducir.' };
	const minutes = Math.round(Number(t.timer?.minutes));
	if (then === 'temporizador' && !(minutes > 0))
		return { problem: 'Falta cuánto tiene que durar el temporizador.' };
	const label = (t.timer?.label ?? '').trim().slice(0, 60);
	if (then === 'temporizador' && !label) return { problem: 'Falta para qué es el temporizador.' };
	const total = Math.round(Number(t.expense?.amount) * 100);
	const store = (t.expense?.store ?? '').trim().slice(0, 120);
	if (then === 'gasto') {
		if (ctx.when !== 'cita_hecha')
			return { problem: 'Un gasto solo se propone al marcar como hecha una cita de la Agenda.' };
		if (!(total > 0) || total > MAX_CENTS) return { problem: 'Falta de cuánto es el gasto.' };
		if (!store) return { problem: 'Falta en qué es el gasto.' };
	}
	// Other rules by their numbers (#741): only those who says it sees.
	const switching = then === 'pausar_reglas' || then === 'reanudar_reglas';
	const ids = switching
		? [...new Set((t.rule_switch?.ids ?? []).map(Number).filter(Number.isInteger))]
		: [];
	const named = ids.map((id) => ctx.rules.find((r) => r.id === id));
	if (switching && !ids.length) return { problem: 'Falta qué reglas pausar o reanudar.' };
	if (switching && named.some((r) => !r))
		return {
			problem: `No hay ninguna regla con el número ${ids.filter((_, i) => !named[i]).join(', ')}.`
		};
	if (ids.length > MAX_SWITCHED_RULES)
		return { problem: `Como mucho ${MAX_SWITCHED_RULES} reglas a la vez.` };
	const text = (t.notice?.text ?? '').trim().slice(0, MAX_RULE);
	if (then === 'avisar' && !text) return { problem: 'Falta qué avisar.' };
	const to = isOneOf(['yo', 'casa', 'personas'] as const, t.notice?.to) ? t.notice.to : 'yo';
	const people =
		to === 'personas' ? (t.notice.people ?? []).map((n) => ({ n, p: resolve(n) })) : [];
	const missing = people.filter((x) => !x.p).map((x) => x.n);
	if (missing.length)
		return { problem: `No hay nadie con cuenta llamado ${missing.join(', ')} en la familia.` };
	if (then === 'avisar' && to === 'personas' && !people.length)
		return { problem: 'Falta a quién avisar.' };
	return {
		then,
		deduce:
			then === 'deducir'
				? { text: deduced, days: within(t.deduce.days, 0, MAX_DEDUCED_DAYS, 0) }
				: null,
		timer: then === 'temporizador' ? { minutes: Math.min(minutes, MAX_TIMER_MIN), label } : null,
		...(then === 'enchufe' && switched
			? {
					plug: {
						plugId: switched.id,
						name: switched.name,
						on: pause === undefined && asked?.on !== false,
						minutes: plugMinutes || null,
						...(pause === undefined ? {} : { pause })
					}
				}
			: {}),
		...(switching ? { rules: { ids, said: named.map((r) => r!.said) } } : {}),
		...(then === 'gasto'
			? {
					expense: {
						total,
						store,
						category: isCategory(t.expense?.category) ? t.expense.category : 'Otros'
					}
				}
			: {}),
		notice: {
			to,
			userIds: people.map((x) => x.p!.userId),
			names: people.map((x) => x.p!.name),
			text,
			level: t.notice?.level === 'urgente' ? 'urgente' : 'normal'
		},
		// A timer rings in the whole house by itself; a plug only tells if it cannot.
		say:
			then === 'temporizador' ||
			then === 'enchufe' ||
			then === 'gasto' ||
			then === 'musica' ||
			switching
				? false
				: t.say === true,
		...(t.supervised === true ? { supervised: true } : {})
	};
}

/**
 * Its steps checked (#710): known kinds, ids once each, where they go there or null, no going back
 * (no loops), at most `MAX_NODES` steps and `MAX_ACTS` doing, something to do; the steps it never
 * reaches from the first, left out.
 */
function nodesOfAnswer(list: unknown, ctx: SpecContext): Checked<RuleNode[]> {
	const said = (Array.isArray(list) ? list : []) as TranslatedNode[];
	if (!said.length) return { problem: 'No he entendido qué hacer.' };
	if (said.length > MAX_NODES)
		return { problem: `Demasiados pasos para una regla: como mucho ${MAX_NODES}.` };
	const ids = said.map((n) => String(n?.id ?? '').trim());
	if (ids.some((id) => !id) || new Set(ids).size !== ids.length)
		return { problem: 'No he entendido los pasos de la regla.' };
	const ref = (v: unknown) => {
		const id = typeof v === 'string' ? v.trim() : '';
		return id && ids.includes(id) ? id : null;
	};
	// What each «pregunta» gets back, first: the conditions after it look at it by its name.
	ctx.answers.clear();
	for (const n of said) {
		if (n.kind !== 'pregunta') continue;
		const into = answerName(n.into);
		const returns = isOneOf(ASK_RETURNS, n.returns) ? n.returns : null;
		const choices = [
			...new Set((n.choices ?? []).map((c) => String(c).trim().slice(0, 40)).filter(Boolean))
		].slice(0, 6);
		if (!into || !returns || ctx.answers.has(into) || (returns === 'opcion' && choices.length < 2))
			return { problem: 'No he entendido qué preguntar a la IA.' };
		ctx.answers.set(into, { returns, choices: returns === 'opcion' ? choices : [] });
	}
	const nodes: RuleNode[] = [];
	for (const [i, n] of said.entries()) {
		const id = ids[i]!;
		const text = String(n.said ?? '')
			.trim()
			.slice(0, 200);
		if (n.kind === 'si') {
			const conditions = conditionsOf(n.conditions, ctx);
			if (failed(conditions)) return conditions;
			if (!conditions.length) return { problem: 'No he entendido qué mirar antes de hacerlo.' };
			nodes.push({ id, said: text, if: conditions, then: ref(n.yes), else: ref(n.no) });
		} else if (n.kind === 'intenta') {
			const errors = [...new Set((n.errors ?? []).filter((e) => isOneOf(RULE_ERRORS, e)))];
			if ((n.errors ?? []).length !== errors.length)
				return { problem: 'No he entendido qué fallos atender.' };
			nodes.push({
				id,
				said: text,
				try: {
					body: ref(n.body),
					rescue: ref(n.rescue),
					errors,
					retry: within(n.retry, 0, MAX_RETRY, 0),
					waitS: within(n.wait, 0, MAX_RETRY_WAIT_S, 0),
					onFailure: n.on_failure === 'seguir' ? 'seguir' : 'parar'
				},
				next: ref(n.next)
			});
		} else if (n.kind === 'expandir') {
			const prompt = String(n.prompt ?? '')
				.trim()
				.slice(0, 300);
			if (!prompt) return { problem: 'No he entendido qué tiene que pensar la IA.' };
			const allow = [...new Set((n.allow ?? []).filter((a) => isOneOf(ACTIONS, a)))];
			nodes.push({ id, said: text, expand: { prompt, allow }, next: ref(n.next) });
		} else if (n.kind === 'pregunta') {
			const question = String(n.question ?? '')
				.trim()
				.slice(0, 300);
			if (!question) return { problem: 'No he entendido qué preguntar a la IA.' };
			const into = answerName(n.into);
			const { returns, choices } = ctx.answers.get(into)!;
			nodes.push({ id, said: text, ask: { question, returns, choices, into }, next: ref(n.next) });
		} else {
			const act = actOf(n, ctx);
			if (failed(act)) return act;
			nodes.push({ id, said: text, do: act, next: ref(n.next) });
		}
	}
	// From the first, never back to a step on the way (a loop); what it reaches, kept.
	const byId = new Map(nodes.map((n) => [n.id, n]));
	const reached = new Set<string>();
	const go = (id: string | null, path: string[]): boolean => {
		if (!id) return true;
		if (path.includes(id)) return false;
		reached.add(id);
		const n = byId.get(id)!;
		const on = [...path, id];
		return nextsOf(n).every((next) => go(next, on));
	};
	if (!go(nodes[0]!.id, [])) return { problem: 'Los pasos de la regla dan vueltas sin acabar.' };
	const kept = nodes.filter((n) => reached.has(n.id));
	// A `begin`'s steps and its rescue are its own (#711): they end there, never in another's,
	// nor in what comes after, and hold no other `begin`.
	const region = (id: string | null) => {
		const found = new Set<string>();
		const queue = [id];
		while (queue.length) {
			const at = queue.shift();
			const n = at ? byId.get(at) : undefined;
			if (!n || found.has(n.id)) continue;
			found.add(n.id);
			queue.push(...nextsOf(n));
		}
		return found;
	};
	const tries = kept.filter(isTry);
	for (const t of tries) {
		const [body, rescue, after] = [region(t.try.body), region(t.try.rescue), region(t.next)];
		const meet = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));
		if (!body.size || meet(body, rescue) || meet(body, after) || meet(rescue, after))
			return { problem: 'No he entendido qué intentar y qué hacer si falla.' };
		if ([...body, ...rescue].some((id) => isTry(byId.get(id)!)))
			return { problem: 'Un intento no puede ir dentro de otro.' };
	}
	if (tries.length > MAX_TRIES)
		return { problem: `Como mucho ${MAX_TRIES} intentos en una regla.` };
	const acts = kept.filter(isDo).length;
	const expands = kept.filter(isExpand).length;
	if (!acts && !expands) return { problem: 'No he entendido qué hacer.' };
	if (expands > MAX_EXPANDS)
		return { problem: `Como mucho ${MAX_EXPANDS} paso que decida la IA en una regla.` };
	if (acts > MAX_ACTS)
		return { problem: `Demasiadas cosas que hacer en una regla: como mucho ${MAX_ACTS}.` };
	if (kept.filter(isAsk).length > MAX_ASKS)
		return { problem: `Demasiadas preguntas a la IA en una regla: como mucho ${MAX_ASKS}.` };
	return kept;
}

/**
 * The AI's answer checked, with the people's names already made accounts (`people`, from the
 * family's, by `resolve`): null if it is not one the server can check, with why.
 */
export function specOf(
	t: TranslatedRule,
	resolve: (name: string) => { userId: string; name: string } | null,
	{
		plugs = [],
		sensors = [],
		rules = [],
		now = null
	}: {
		/** The family's plugs (#557), to switch one by its name. */
		plugs?: { id: string; name: string }[];
		/** Its temperature sensors (#557), to look at one by its name. */
		sensors?: { id: string; name: string }[];
		/** The rules who says it sees (#741), to pause or resume them by their numbers. */
		rules?: { id: number; said: string }[];
		/** The wall's day and time: a moment already gone is not one to wait for. */
		now?: { day: string; time: string } | null;
	} = {}
): { spec: RuleSpec } | { problem: string } {
	if (!t.possible) return { problem: t.why_not || 'Esa regla no la sé comprobar todavía.' };
	if (!isOneOf(TRIGGERS, t.when?.kind)) return { problem: 'No he entendido cuándo mirarla.' };
	const time = clock(t.when.time);
	if ((t.when.kind === 'cada_dia' || t.when.kind === 'en_fecha') && !time)
		return { problem: 'Falta a qué hora mirarla.' };
	const day = dayOf(t.when.day);
	if (t.when.kind === 'en_fecha' && !day) return { problem: 'Falta qué día.' };
	if (t.when.kind === 'en_fecha' && now && `${day} ${time}` < `${now.day} ${now.time}`)
		return { problem: `Las ${time} del ${day} ya han pasado.` };
	const weather = weatherOf(t.when.weather);
	if (t.when.kind === 'tiempo' && !weather) return { problem: 'Falta qué tiempo esperar.' };
	const nodes = nodesOfAnswer(t.nodes, {
		resolve,
		plugs,
		sensors,
		rules,
		when: t.when.kind,
		answers: new Map()
	});
	if (failed(nodes)) return nodes;
	return {
		spec: {
			when: {
				kind: t.when.kind,
				words: wordList(t.when.words),
				minutesBefore: Math.max(
					0,
					Math.min(
						t.when.kind === 'anochecer' ? MAX_BEFORE_SUNSET_MIN : 7 * 24 * 60,
						Math.round(Number(t.when.minutes_before) || 0)
					)
				),
				time,
				...(t.when.kind === 'en_fecha' ? { day } : {}),
				...(t.when.kind === 'tiempo' ? { weather } : {}),
				...(t.when.kind === 'toma_sin_marcar'
					? { minutesAfter: within(t.when.minutes_after, 1, 24 * 60, DOSE_LATE_MIN) }
					: {}),
				// «Cuando la lavadora…», without saying which: when it ends, as the template's.
				...(t.when.kind === 'enchufe'
					? { plug: isOneOf(PLUG_MOMENTS, t.when.plug) ? t.when.plug : 'termina' }
					: {}),
				// «Cuando llegue a casa…»: arriving, unless it says leaving.
				...(t.when.kind === 'lugar'
					? { place: isOneOf(PLACE_MOMENTS, t.when.place) ? t.when.place : 'llega' }
					: {})
			},
			nodes,
			// One day at one time: once, whatever it said.
			once: t.once === true || t.when.kind === 'en_fecha'
		}
	};
}

const words = { type: 'array', items: { type: 'string' } };
const weatherSchema = {
	type: 'object',
	additionalProperties: false,
	required: ['what', 'hours', 'threshold', 'where'],
	properties: {
		what: { type: 'string', enum: ['ninguno', ...WEATHERS] },
		hours: { type: 'integer' },
		threshold: { type: ['number', 'null'] },
		where: { type: 'string', enum: ['casa', 'donde_este'] }
	}
};

/** The AI's answer, strict (every property, no others): what `specOf` takes. */
export const RULE_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['possible', 'why_not', 'understood', 'when', 'nodes', 'once'],
	properties: {
		possible: { type: 'boolean' },
		why_not: { type: ['string', 'null'] },
		understood: { type: 'string' },
		when: {
			type: 'object',
			additionalProperties: false,
			required: [
				'kind',
				'words',
				'minutes_before',
				'minutes_after',
				'time',
				'day',
				'weather',
				'plug',
				'place'
			],
			properties: {
				kind: { type: 'string', enum: [...TRIGGERS] },
				words,
				minutes_before: { type: 'integer' },
				minutes_after: { type: 'integer' },
				time: { type: ['string', 'null'] },
				day: { type: ['string', 'null'] },
				weather: weatherSchema,
				plug: { type: 'string', enum: ['ninguno', ...PLUG_MOMENTS] },
				place: { type: 'string', enum: ['ninguno', ...PLACE_MOMENTS] }
			}
		},
		nodes: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: [
					'id',
					'kind',
					'said',
					'conditions',
					'yes',
					'no',
					'next',
					'then',
					'deduce',
					'timer',
					'plug_switch',
					'expense',
					'notice',
					'say',
					'question',
					'returns',
					'choices',
					'into'
				],
				properties: {
					id: { type: 'string' },
					kind: { type: 'string', enum: ['si', 'haz', 'pregunta'] },
					question: { type: 'string' },
					returns: { type: 'string', enum: ['ninguno', ...ASK_RETURNS] },
					choices: words,
					into: { type: 'string' },
					said: { type: 'string' },
					yes: { type: ['string', 'null'] },
					no: { type: ['string', 'null'] },
					next: { type: ['string', 'null'] },
					conditions: {
						type: 'array',
						items: {
							type: 'object',
							additionalProperties: false,
							required: [
								'kind',
								'words',
								'negate',
								'weather',
								'solar',
								'temperature',
								'sounding',
								'window',
								'answer'
							],
							properties: {
								kind: { type: 'string', enum: [...CONDITIONS] },
								words,
								negate: { type: 'boolean' },
								weather: weatherSchema,
								solar: { type: 'string', enum: ['ninguno', ...SOLAR_CHECKS] },
								temperature: {
									type: 'object',
									additionalProperties: false,
									required: ['sensor', 'compare', 'degrees'],
									properties: {
										sensor: { type: 'string' },
										compare: { type: 'string', enum: ['ninguno', 'menos_de', 'mas_de'] },
										degrees: { type: 'number' }
									}
								},
								sounding: { type: 'string', enum: ['ninguno', ...SOUNDING] },
								window: {
									type: 'object',
									additionalProperties: false,
									required: ['from', 'to', 'days'],
									properties: {
										from: { type: ['string', 'null'] },
										to: { type: ['string', 'null'] },
										days: { type: 'array', items: { type: 'string', enum: [...WEEKDAYS] } }
									}
								},
								answer: {
									type: 'object',
									additionalProperties: false,
									required: ['name', 'compare', 'value'],
									properties: {
										name: { type: 'string' },
										compare: {
											type: 'string',
											enum: ['ninguno', 'si', 'mas_de', 'menos_de', 'es']
										},
										value: { type: 'string' }
									}
								}
							}
						}
					},
					then: { type: 'string', enum: [...ACTIONS] },
					deduce: {
						type: 'object',
						additionalProperties: false,
						required: ['text', 'days'],
						properties: { text: { type: 'string' }, days: { type: 'integer' } }
					},
					timer: {
						type: 'object',
						additionalProperties: false,
						required: ['minutes', 'label'],
						properties: { minutes: { type: 'integer' }, label: { type: 'string' } }
					},
					plug_switch: {
						type: 'object',
						additionalProperties: false,
						required: ['plug', 'on', 'minutes', 'pause'],
						properties: {
							plug: { type: 'string' },
							on: { type: 'boolean' },
							minutes: { type: 'integer' },
							pause: { type: 'string', enum: ['ninguno', 'poner', 'quitar'] }
						}
					},
					expense: {
						type: 'object',
						additionalProperties: false,
						required: ['amount', 'store', 'category'],
						properties: {
							amount: { type: 'number' },
							store: { type: 'string' },
							category: { type: 'string', enum: [...EXPENSE_CATEGORIES] }
						}
					},
					notice: {
						type: 'object',
						additionalProperties: false,
						required: ['to', 'people', 'text', 'level'],
						properties: {
							to: { type: 'string', enum: ['yo', 'casa', 'personas'] },
							people: words,
							text: { type: 'string' },
							level: { type: 'string', enum: ['normal', 'urgente'] }
						}
					},
					say: { type: 'boolean' }
				}
			}
		},
		once: { type: 'boolean' }
	}
} as const;
