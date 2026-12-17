import { addDays, dayName, localDay, localTime } from 'comun/agenda.ts';
import { inBackground } from '#lib/server/ai-lane.ts';
import {
	agendaBetween,
	agendaPeople,
	familyAccounts,
	setEventRemind
} from '#lib/server/agenda/agenda.ts';
import { openRouterKey } from '#lib/server/family-settings.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { tell } from '#lib/server/inbox.ts';
import { readSource } from '#lib/server/sources/read.ts';
import { listSources } from '#lib/server/sources/store.ts';
import type { SourceDef } from '#lib/pizca/source.ts';
import type { Manifest } from '#lib/pizca/manifest.ts';
import type { Progress } from '#lib/server/chat-progress.ts';
import { listWishes } from '#lib/server/wishes.ts';
import { weatherOf } from '#lib/server/weather-read.ts';
import { searchExpenses } from '#lib/server/expenses/expenses.ts';
import { expenseSums } from '#lib/server/expenses/analysis.ts';
import { findNotes } from '#lib/server/notes.ts';
import { addMonths, EXPENSE_CATEGORIES, isCategory } from 'comun/expenses.ts';
import { steamApp } from '#lib/wishes.ts';
import type { OrderProposal } from '#lib/server/inbox-store.ts';
import { completeJson, completeText } from '#lib/server/openrouter.ts';
import { voiceSettings } from '#lib/server/voice/settings.ts';
import { effectSaid } from '#lib/order-said.ts';
import { askPizca, codeOf } from '#lib/pizca/ask.ts';
import {
	EXPENSES_MAX,
	MAX_DAYS,
	NOTES_MAX,
	PIZCA_NOW_SYSTEM,
	SPENDING_MONTHS,
	WEATHER_DAYS,
	REMIND,
	REMINDER_OF,
	REMINDERS,
	SEILIDE_MANIFEST,
	withSources
} from '#lib/pizca-seilide.ts';
import { readCheckedOrder } from '#lib/pizca/now.ts';
import { plugsOf, setSkipIn } from '#lib/server/plugs/plugs.ts';
import { momentSaid } from '#lib/server/plugs/voice.ts';
import { PLUG_KINDS, type PlugView } from '#lib/plugs.ts';
import {
	nextStart,
	runsBetween,
	scheduleText,
	windowFor,
	type WallMoment
} from '#lib/plug-schedules.ts';
import {
	FROM,
	runOrder,
	RunError,
	type AskAs,
	type Host,
	type PlannedEffect,
	type Rec
} from '#lib/pizca/run.ts';

/**
 * Seilide as Pizca's host (#711, phase 5): what an order may read (the Agenda's events, the
 * wishes, the weather, the expenses and their monthly sums, the notes, the family's sources) and do
 * (tell, set events' reminders), its manifest; then an order said by voice understood, evaluated,
 * what may be done alone done, and the rest offered in the Buzón, all at once.
 */

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** A family's events as records: each event once, at its next time from today, not done. */
async function readEvents(k: Kitchen, args: Record<string, unknown>): Promise<Rec[]> {
	const today = localDay();
	const days = Math.max(1, Math.min(MAX_DAYS, Math.round(Number(args.days) || 30)));
	const [{ events, occurrences }, people] = await Promise.all([
		agendaBetween(k, today, addDays(today, days)),
		agendaPeople(k)
	]);
	const byId = new Map(events.map((e) => [e.id, e]));
	const nameOf = new Map(people.map((p) => [p.id, p.name]));
	const words = ((args.words as string[] | undefined) ?? []).map(plain);
	const whom = ((args.people as string[] | undefined) ?? []).map(plain);
	const seen = new Set<number>();
	const out: Rec[] = [];
	for (const o of occurrences) {
		const e = byId.get(o.eventId);
		if (!e || seen.has(e.id) || o.day < today || (e.doneDays ?? []).includes(o.day)) continue;
		const names = e.people.map((id) => nameOf.get(id) ?? '').filter(Boolean);
		if (!words.every((w) => plain(e.title).includes(w))) continue;
		if (whom.length && !names.some((n) => whom.includes(plain(n)))) continue;
		seen.add(e.id);
		out.push({
			record: 'event',
			id: String(e.id),
			fields: {
				title: e.title,
				day: o.day,
				time: o.startTime,
				at: o.startTime ? `${o.day} ${o.startTime}` : null,
				when: `${dayName(o.day)}${o.startTime ? `, a las ${o.startTime}` : ''}`,
				people: names,
				repeats: o.repeats,
				reminder: REMINDER_OF(e.remind)
			}
		});
	}
	return out.sort(
		(a, b) =>
			String(a.fields.day).localeCompare(String(b.fields.day)) ||
			String(a.fields.time ?? '').localeCompare(String(b.fields.time ?? ''))
	);
}

/** What of a record may go to the AI: its fields marked so, only. */
const forAi = (m: Manifest, r: Rec) =>
	Object.fromEntries(
		Object.entries(r.fields).filter(([f]) => m.records[r.record]?.fields[f]?.toAi)
	);

const ANSWER: Record<AskAs, (choices: string[]) => object> = {
	yes_no: () => ({ type: 'boolean' }),
	number: () => ({ type: 'number' }),
	choice: (choices) => ({ type: 'string', enum: choices })
};

/**
 * The wishes who asks may see (Deseos' own rules: a gift's giver hidden from whom it is for), as
 * records; none said by a satellite, where no one is known.
 */
async function readWishes(
	k: Kitchen,
	userId: string | null,
	args: Record<string, unknown>
): Promise<Rec[]> {
	if (!userId) return [];
	const { people, wishes } = await listWishes(k, userId, false);
	const nameOf = new Map(people.map((p) => [p.id, p.name]));
	const whom = ((args.people as string[] | undefined) ?? []).map(plain);
	const shop = typeof args.shop === 'string' ? plain(args.shop) : null;
	return wishes
		.filter((w) => args.bought === true || !w.bought)
		.filter((w) => !whom.length || whom.includes(plain(nameOf.get(w.personId) ?? '')))
		.filter((w) => !shop || plain(w.shop) === shop)
		.map((w) => ({
			record: 'wish',
			id: String(w.id),
			fields: {
				title: w.title,
				shop: w.shop,
				person: nameOf.get(w.personId) ?? '',
				price: w.priceCents === null ? null : w.priceCents / 100,
				currency: w.currency,
				bought: Boolean(w.bought),
				steam_app: steamApp(w.url)
			}
		}));
}

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v: unknown): v is string =>
	typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const words = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** A day argument, if given: as "YYYY-MM-DD", or the order is wrong. */
const dayArg = (collection: string, name: string, v: unknown) => {
	if (v === undefined || v === null) return null;
	if (!isDay(v)) throw new RunError('unknown', `\`${collection}\`’s \`${name}\` must be a day`);
	return v;
};

/**
 * The weather of some days (weather-read.ts, as Preguntar's read_weather), a record a day; why
 * not, as an error (the order goes on without it, and says so).
 */
async function readWeatherDays(k: Kitchen, args: Record<string, unknown>): Promise<Rec[]> {
	const from = dayArg('weather', 'from', args.from) ?? localDay();
	const days = Math.max(1, Math.min(WEATHER_DAYS, Math.round(Number(args.days) || 1)));
	const got = await weatherOf(k, {
		from_day: from,
		to_day: addDays(from, days - 1),
		place: words(args.place) ?? undefined
	});
	if ('problem' in got) throw new Error(got.problem);
	return got.days.map((d) => ({
		record: 'weather_day',
		id: `weather:${d.day}`,
		fields: {
			day: d.day,
			min: d.min,
			max: d.max,
			mean: d.mean,
			rain: d.rain,
			sky: d.sky,
			forecast: d.forecast
		}
	}));
}

/** «supermercado» is «Supermercado»: the category as Dinero writes it; one that is not, an error. */
function categoryArg(v: unknown) {
	const asked = words(v);
	if (!asked) return null;
	const found = EXPENSE_CATEGORIES.find((c) => plain(c) === plain(asked));
	if (!found)
		throw new RunError(
			'unknown',
			`«${asked}» is not a category: ${EXPENSE_CATEGORIES.map((c) => `«${c}»`).join(', ')}`
		);
	return found;
}

/** The family's expenses (Dinero → Búsqueda's search), the newest first. */
async function readExpenses(k: Kitchen, args: Record<string, unknown>): Promise<Rec[]> {
	const found = await searchExpenses(
		k,
		{
			text: words(args.words) ?? '',
			from: dayArg('expenses', 'from', args.from),
			to: dayArg('expenses', 'to', args.to)
		},
		{ limit: EXPENSES_MAX, category: categoryArg(args.category) }
	);
	return found.map((e) => ({
		record: 'expense',
		id: String(e.id),
		fields: {
			day: e.date,
			shop: e.store,
			total: e.total / 100,
			category: e.category,
			fixed: e.fixed,
			lines: e.lines.map((l) => l.text),
			by: e.by
		}
	}));
}

/** What was spent, by month and category (as Análisis sums it), the oldest month first. */
async function readSpending(k: Kitchen, args: Record<string, unknown>): Promise<Rec[]> {
	const month = (name: string, v: unknown, otherwise: string) => {
		if (v === undefined || v === null) return otherwise;
		if (!isMonth(v)) throw new RunError('unknown', `\`spending\`’s \`${name}\` must be "YYYY-MM"`);
		return v;
	};
	const now = localDay().slice(0, 7);
	const a = month('from', args.from, addMonths(now, -11));
	const b = month('to', args.to, now);
	const [first, last] = a <= b ? [a, b] : [b, a];
	const months =
		(Number(last.slice(0, 4)) - Number(first.slice(0, 4))) * 12 +
		Number(last.slice(5)) -
		Number(first.slice(5)) +
		1;
	if (months > SPENDING_MONTHS)
		throw new RunError('unknown', `\`spending\` sums at most ${SPENDING_MONTHS} months at once`);
	const rows = await expenseSums(k, first, last);
	return rows.map((r) => ({
		record: 'month_spending',
		id: `spending:${r.month}:${r.category}`,
		fields: {
			month: r.month,
			category: isCategory(r.category) ? r.category : 'Otros',
			total: r.total / 100,
			count: r.count
		}
	}));
}

/** The notes who asks may see (their own and the house's; none known, the house's), the newest first. */
async function readNotes(
	k: Kitchen,
	userId: string | null,
	args: Record<string, unknown>
): Promise<Rec[]> {
	const found = await findNotes(
		k,
		userId,
		{
			words: words(args.words),
			fromDay: dayArg('notes', 'from', args.from),
			untilDay: dayArg('notes', 'to', args.to)
		},
		NOTES_MAX
	);
	return found.map((n) => ({
		record: 'note',
		id: String(n.id),
		fields: { day: n.day, text: n.text ?? '', photo: n.photo, author: n.author ?? null }
	}));
}

const wallAt = (d: Date): WallMoment => ({ day: localDay(d), time: localTime(d) });
const dateOf = (m: WallMoment) => new Date(`${m.day}T${m.time}`);

/** Its exception going on or to come (#741, #557), said; null, none. */
function exceptionSaid(p: PlugView) {
	if (!p.skipFrom || !p.skipUntil) return null;
	const span = `de ${momentSaid(wallAt(new Date(p.skipFrom)))} a ${momentSaid(wallAt(new Date(p.skipUntil)))}`;
	return p.skipOn ? `encendido ${span}, en vez de su horario` : `no se enciende solo ${span}`;
}

/** The family's plugs (#741) as records: their schedules, and when these switch them on next. */
async function readPlugs(k: Kitchen, args: Record<string, unknown>): Promise<Rec[]> {
	const want = (Array.isArray(args.words) ? args.words : [])
		.filter((w): w is string => typeof w === 'string' && !!w.trim())
		.map(plain);
	const now = wallAt(new Date());
	return (await plugsOf(k))
		.filter((p) => want.every((w) => plain(p.name).includes(w)))
		.map((p) => {
			const next = nextStart(p.schedules, now);
			const run = next && runsBetween(p.schedules, next, { day: next.day, time: '23:59' })[0];
			return {
				record: 'plug',
				id: p.id,
				fields: {
					name: p.name,
					kind: PLUG_KINDS[p.kind].label,
					on: p.output,
					schedules: p.schedules.map(scheduleText),
					next_day: run?.from.day ?? null,
					next_start: run?.from.time ?? null,
					next_end: run?.to.time ?? null,
					next_at: run ? `${run.from.day} ${run.from.time}` : null,
					next_end_at: run ? `${run.to.day} ${run.to.time}` : null,
					exception: exceptionSaid(p)
				}
			};
		});
}

/** A family's source (sources/read.ts): its results as records from outside; failing, none. */
async function readFrom(d: SourceDef, args: Record<string, unknown>): Promise<Rec[]> {
	const results = await readSource(d, args);
	return results.map((fields, i) => ({ record: d.name, id: `${d.name}:${i}`, fields }));
}

/** Each collection read by an order: how many times, how many came back, and why not if it failed. */
type Reads = Map<string, { times: number; results: number; failed?: string }>;

function hostOf(
	k: Kitchen,
	apiKey: string | null,
	userId: string | null,
	sources: SourceDef[],
	m: Manifest,
	reads: Reads = new Map(),
	progress: Progress = () => {},
	signal?: AbortSignal
): Host {
	/**
	 * A source that fails gives none and the order goes on, but it is said (to the AI, in «Miré»
	 * and aloud): an empty list is not «nothing there».
	 */
	// Several at once (a `map`'s items, run.ts): each one counted when it starts and when it ends.
	const entry = (collection: string) => {
		const r = reads.get(collection) ?? { times: 0, results: 0 };
		reads.set(collection, r);
		return r;
	};
	const counted = async (
		collection: string,
		got: () => Promise<Rec[]>,
		/**
		 * May fail (a source outside, the weather): then none and the order goes on, but it is said;
		 * with its card while it runs (#711): which one asked, and how it went: «ProtonDB · 870780 ✓».
		 */
		mayFail = false,
		args: Record<string, unknown> = {}
	) => {
		const r = entry(collection);
		r.times++;
		const label = collectionLabel(collection, sources);
		if (mayFail) progress(`Consultando ${label} (${r.times})…`);
		const said = (mark: string) => {
			if (!mayFail) return;
			const asked = Object.values(args)
				.map((v) => String(v))
				.join(', ');
			progress(`Consultando ${label} (${r.times})…`, {
				what: label,
				text: `${asked} ${mark}`.trim()
			});
		};
		try {
			const results = await got();
			r.results += results.length;
			said(results.length ? '✓' : '· nada');
			return results;
		} catch (error) {
			if (!mayFail || error instanceof RunError) throw error;
			const why = error instanceof Error ? error.message : String(error);
			console.warn('[orden] Fuente sin leer', { source: collection, why });
			r.failed = why;
			said('✗');
			return [];
		}
	};
	const stopped = () => {
		if (signal?.aborted) throw new Error('la pregunta se paró');
	};
	return {
		today: () => localDay(),
		now: () => `${localDay()} ${localTime()}`,
		read: (collection, args) => {
			stopped();
			if (collection === 'events') return counted(collection, () => readEvents(k, args));
			if (collection === 'wishes') return counted(collection, () => readWishes(k, userId, args));
			if (collection === 'weather')
				return counted(collection, () => readWeatherDays(k, args), true, args);
			if (collection === 'expenses') return counted(collection, () => readExpenses(k, args));
			if (collection === 'spending') return counted(collection, () => readSpending(k, args));
			if (collection === 'notes') return counted(collection, () => readNotes(k, userId, args));
			if (collection === 'plugs') return counted(collection, () => readPlugs(k, args));
			const source = sources.find((d) => d.name === collection);
			return source
				? counted(collection, () => readFrom(source, args), true, args)
				: Promise.resolve([]);
		},
		askMany: async (questions, as, choices) => {
			stopped();
			if (!apiKey) throw new Error('sin la clave de OpenRouter de la familia');
			progress(
				`Preguntando a la IA por ${questions.length === 1 ? 'una cosa' : `${questions.length} cosas`}…`,
				{
					what: 'IA',
					text: `${questions[0]!.question.slice(0, 100)}${questions.length > 1 ? ` (×${questions.length})` : ''}`
				}
			);
			const got = await inBackground(() =>
				completeJson<{ answers: (boolean | number | string)[] }>({
					apiKey,
					label: 'Orden: pregunta',
					system:
						'Contestas preguntas sobre cosas de una familia, una por cada una, en el mismo orden, con lo que se ve en cada una; si no se puede saber, lo más probable.',
					prompt: questions
						.map(
							(q, i) =>
								`${i + 1}. ${q.question}${q.about ? ` Sobre: ${JSON.stringify(forAi(m, q.about))}` : ''}`
						)
						.join('\n'),
					name: 'answers',
					schema: {
						type: 'object',
						additionalProperties: false,
						required: ['answers'],
						properties: { answers: { type: 'array', items: ANSWER[as](choices) } }
					},
					maxTokens: 100 + 20 * questions.length,
					timeoutMs: 30_000
				})
			);
			return questions.map((_, i) => got.answers[i] ?? null);
		}
	};
}

/**
 * «Dentista, jueves 10 17:30»; one that repeats, «Natación, lunes 7 17:00 y las siguientes»: its
 * reminder is the event's, for every time (Preguntar's AI took it for that one only, 2026-12-06).
 */
const labelOf = (r: Rec) =>
	r.record === 'plug'
		? String(r.fields.name)
		: `${String(r.fields.title)}, ${dayName(String(r.fields.day))}${r.fields.time ? ` ${String(r.fields.time)}` : ''}${r.fields.repeats ? ' y las siguientes' : ''}`;

export type SavedEffect = OrderProposal['effects'][number];
const saved = (e: PlannedEffect): SavedEffect => ({
	effect: e.effect,
	targets: e.targets.map((t) => ({ id: t.id, label: labelOf(t) })),
	args: e.args
});

/**
 * A plug's exception asked in an order (#741), worked out now on its schedules, to be seen on its
 * card as it will be: its moments as dates, and said. Not possible, why.
 */
async function windowPlanned(
	k: Kitchen,
	e: SavedEffect
): Promise<SavedEffect | { problem: string }> {
	const p = (await plugsOf(k)).find((x) => x.id === e.targets[0]?.id);
	if (!p) return { problem: 'Ese enchufe ya no está.' };
	const a = e.args;
	const num = (v: unknown) =>
		typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined;
	const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
	const now = wallAt(new Date());
	const w = windowFor(
		p.schedules,
		{
			day: str(a.day),
			from: str(a.from),
			to: str(a.to),
			start_by: num(a.start_by),
			end_by: num(a.end_by)
		},
		now
	);
	if ('problem' in w) return { problem: `${p.name}: ${w.problem}.` };
	return {
		...e,
		args: {
			from: dateOf(w.from).toISOString(),
			until: dateOf(w.to).toISOString(),
			skipFrom: dateOf(w.skipFrom).toISOString(),
			said: `de ${momentSaid(w.from, now.day)} a ${momentSaid(w.to, now.day)}`
		}
	};
}

/**
 * One effect done: what came of it, in words; `done`, what was done, `not`, what could not be
 * (said apart, never after «Hecho», as the voice did on 2026-12-08 with two events without time).
 */
async function apply(
	k: Kitchen,
	userId: string | null,
	e: SavedEffect
): Promise<{ done?: string; not?: string }> {
	if (e.effect === 'plug_window') {
		const t = e.targets[0]!;
		const [from, until, skipFrom] = [e.args.from, e.args.until, e.args.skipFrom].map(
			(v) => new Date(String(v))
		);
		if (from!.getTime() <= Date.now())
			return { not: `${t.label}: esa hora ya ha pasado, no lo he cambiado` };
		const done = await setSkipIn(k, t.id, skipFrom!, until!, from!);
		if (done.gone) return { not: `${t.label} ya no está en Enchufes` };
		if (done.locked) return { not: `${t.label} tiene el candado puesto: no lo he cambiado` };
		if (done.long) return { not: `${t.label}: como mucho una noche, no lo he cambiado` };
		if (done.full)
			return { not: `${t.label} tiene todos sus horarios ocupados: no cabe, no lo he cambiado` };
		return { done: effectSaid(e) };
	}
	if (e.effect === 'remind') {
		const remind = REMIND[e.args.value as (typeof REMINDERS)[number]] ?? null;
		const set: SavedEffect['targets'] = [];
		const missed: string[] = [];
		for (const t of e.targets)
			if (await setEventRemind(k, Number(t.id), remind)) set.push(t);
			else missed.push(`«${t.label}»`);
		const why = `${missed.length === 1 ? 'ya no está' : 'ya no están'}${remind === 'hora' ? (missed.length === 1 ? ' o no tiene hora' : ' o no tienen hora') : ''}`;
		return {
			done: set.length ? effectSaid({ ...e, targets: set }) : undefined,
			not: missed.length
				? `${set.length ? 'En' : 'No he puesto ningún aviso: en'} ${missed.join(', ')}, no, porque ${why}`
				: undefined
		};
	}
	const to = e.args.to === 'home' || !userId ? await familyAccounts(k) : [userId];
	await tell(k.familyId, to, {
		kind: 'voz',
		title: `✅ ${String(e.args.text ?? '')}`,
		body: 'Lo que pediste.',
		tag: '',
		url: '/buzon',
		ttl: 6 * 3600
	});
	return { done: effectSaid(e) };
}

/** An offered order waits this long for its yes. */
export const ORDER_MS = 24 * 3_600_000;

/** An order understood and evaluated, nothing done yet: what it would do, alone or with a yes. */
export interface PlannedOrder {
	/** How the AI understood it («pon un aviso de una hora antes a las citas de médicos»). */
	understood: string | null;
	/** The order in Pizca, to see on the card while Pizca is young. */
	code: string;
	/**
	 * What the order comes to (`return`), as its runner means it: Preguntar's answer, the voice's.
	 * `private`: it carries what may not go to the AI (said aloud, yes; to Preguntar's AI, no).
	 */
	answer: { text: string; private: boolean } | null;
	/** What may be done alone (the notices included). */
	alone: SavedEffect[];
	/** What waits for a yes (`supervised`, or touching more than a few). */
	offered: SavedEffect[];
	/** What it read, by name for the family: «Agenda», «ProtonDB (3 consultas)», «X (no contestó)». */
	read: string[];
	/** The sources that did not answer, and why: «Opiniones de Steam no contestó: …». */
	failed: string[];
	/** The family's sources it asked (answered or not), by name: Preguntar then offers the web too. */
	sourced: string[];
	/** What was left out of what was asked, and why: «Dentista» no tiene hora: … */
	skipped: string[];
}

/** Why it could not; with what it got to write and read, to see it (Preguntar's «Miré»). */
export interface OrderProblem {
	problem: string;
	code?: string;
	read?: string[];
}

/** What an order comes to, in words: a number as said here, yes or no, a list with commas. */
export function answerSaid(v: unknown): string {
	if (v === null || v === undefined) return '';
	if (typeof v === 'number') return v.toLocaleString('es-ES');
	if (typeof v === 'boolean') return v ? 'Sí' : 'No';
	if (Array.isArray(v)) return v.map(answerSaid).filter(Boolean).join(', ');
	return typeof v === 'string' ? v.trim() : '';
}

/** Seilide's own collections, by name for the family. */
const LABELS: Record<string, string> = {
	events: 'Agenda',
	wishes: 'Deseos',
	weather: 'El tiempo',
	expenses: 'Gastos',
	spending: 'Gastos por mes',
	notes: 'Notas'
};

/** A collection by name for the family: Seilide’s, or a source’s label. */
function collectionLabel(name: string, sources: SourceDef[]) {
	const d = sources.find((x) => x.name === name);
	return d ? (d.label ?? d.name) : (LABELS[name] ?? name);
}

/** What an order read, by name for the family. */
function readSaid(reads: Reads, sources: SourceDef[]) {
	const label = (name: string) => collectionLabel(name, sources);
	return {
		read: [...reads].map(([name, r]) =>
			r.failed
				? `${label(name)} (no contestó)`
				: sources.some((x) => x.name === name)
					? `${label(name)} (${r.times} ${r.times === 1 ? 'consulta' : 'consultas'})`
					: label(name)
		),
		failed: [...reads]
			.filter(([, r]) => r.failed)
			.map(([name, r]) => `${label(name)} no contestó: ${r.failed}`),
		sourced: [...reads.keys()].filter((name) => sources.some((x) => x.name === name)).map(label)
	};
}

/**
 * An order (by voice or in Preguntar): understood in Pizca (asked again with what was wrong) and
 * evaluated on the family's data, nothing done. What it would do; or why not, in words.
 */
export async function planOrder(
	k: Kitchen,
	userId: string | null,
	who: string | null,
	said: string,
	/** What it is doing, to whoever waits (Preguntar's progress, chat-progress.ts). */
	progress: Progress = () => {},
	/** Stopped from Preguntar («Parar»): no more reads nor questions. */
	signal?: AbortSignal
): Promise<PlannedOrder | OrderProblem> {
	const [apiKey, settings, people, familySources] = await Promise.all([
		openRouterKey(k),
		voiceSettings(k),
		agendaPeople(k),
		listSources(k)
	]);
	if (!apiKey) return { problem: 'Sin la clave de OpenRouter de la familia no sé hacer órdenes.' };
	const sources = familySources.map((x) => x.def);
	const manifest = withSources(SEILIDE_MANIFEST, sources);
	let code = '';
	progress('Escribiendo la orden en Pizca…');
	const got = await askPizca(
		async (messages) =>
			(code = await completeText({
				apiKey,
				label: 'Entender una orden',
				messages,
				model: settings.model,
				maxTokens: 4_000,
				timeoutMs: 45_000
			})),
		PIZCA_NOW_SYSTEM(
			localDay(),
			localTime(),
			people.map((p) => p.name),
			who ? `Quien lo pide es ${who}.` : 'Se pide en un satélite: es para toda la casa.',
			manifest
		),
		said,
		2,
		readCheckedOrder(manifest),
		// What the AI reaches for that Pizca lacks (#711): to grow it by what is missed most.
		// Only the reason, without where («`sum` is not known»), to count them alike.
		(why) => console.info('[pizca] rechazada', { why: why.replace(/^line \d+, column \d+: /, '') })
	);
	if ('problem' in got) {
		console.warn('[orden] Pizca sin leer', { said, why: got.why });
		return {
			problem: 'No lo he entendido bien: prueba a decirlo de otra forma.',
			code: codeOf(code)
		};
	}
	const order = got.read;
	if (order.whyNot !== undefined) return { problem: order.whyNot || 'Eso no lo sé hacer.' };
	if (order.understood) progress('Haciendo la orden…', { what: 'Orden', text: order.understood });
	let plan;
	const reads: Reads = new Map();
	try {
		plan = await runOrder(
			order,
			manifest,
			hostOf(k, apiKey, userId, sources, manifest, reads, progress, signal)
		);
	} catch (error) {
		if (error instanceof RunError) {
			if (error.kind === 'refused')
				console.warn('[orden] Pizca no deja', { said, why: error.message });
			return {
				code: codeOf(code),
				read: readSaid(reads, sources).read,
				problem:
					error.kind === 'ai_failed'
						? 'La IA no ha contestado: prueba otra vez.'
						: error.kind === 'refused'
							? 'No lo hago: mandaría datos de la familia adonde no deben ir.'
							: `No lo sé: ${error.message}.`
			};
		}
		throw error;
	}
	const effects = plan.effects;
	// What was left out for lacking what its effect needs (the manifest's `needs`), said.
	const skipped = plan.left.map(({ targets, need }) => {
		const i = targets.length === 1 ? 0 : 1;
		return `${targets.map((t) => `«${labelOf(t)}»`).join(', ')} ${need.lacking[i]}${need.instead ? `: ${need.instead[i]}` : ''}`;
	});
	// A plug's exception (#741), worked out now: its card shows it as it will be.
	for (const e of effects) if (e.effect === 'plug_window') e.supervised = true;
	const resolved = async (list: SavedEffect[]) => {
		const out: SavedEffect[] = [];
		for (const e of list) {
			const r = e.effect === 'plug_window' ? await windowPlanned(k, e) : e;
			if ('problem' in r) return r;
			out.push(r);
		}
		return out;
	};
	const offered = await resolved(effects.filter((e) => e.supervised).map(saved));
	if ('problem' in offered)
		return { code: codeOf(code), read: readSaid(reads, sources).read, problem: offered.problem };
	const asked = sources.filter((d) => reads.has(d.name));
	// Each source asked, in the log also when it answers: what an answer rests on.
	if (asked.length)
		console.info('[orden] Fuentes leídas', {
			said,
			sources: Object.fromEntries(asked.map((d) => [d.name, reads.get(d.name)]))
		});
	return {
		understood: order.understood ?? null,
		code: codeOf(code),
		answer:
			plan.value && answerSaid(plan.value.v)
				? { text: answerSaid(plan.value.v), private: (plan.value.o & FROM.private) !== 0 }
				: null,
		alone: effects.filter((e) => !e.supervised).map(saved),
		offered,
		...readSaid(reads, sources),
		skipped
	};
}

/** Effects done, in order: what came of each, in words. */
export async function applyEffects(k: Kitchen, userId: string | null, effects: SavedEffect[]) {
	const said: string[] = [];
	for (const e of effects) {
		const r = await apply(k, userId, e);
		said.push(...[r.done, r.not].filter((x) => x !== undefined));
	}
	return said;
}

/**
 * An order said by voice: planned, what may be done alone done, the rest offered in the Buzón.
 * What to answer, in words; or why not.
 */
export async function doOrder(
	k: Kitchen,
	userId: string | null,
	who: string | null,
	said: string
): Promise<
	| {
			said: string;
			/**
			 * The family's sources it asked and got nothing from (none, or not answering), by name: the
			 * voice then searches the web, if it may (#373).
			 */
			sourcedEmpty: string[];
	  }
	| { problem: string }
> {
	const planned = await planOrder(k, userId, who, said);
	if ('problem' in planned) return planned;
	const { alone, offered } = planned;
	const done: string[] = [];
	const not: string[] = [];
	// Its notices after what they tell of: first what is done alone.
	for (const e of alone.filter((e) => e.effect !== 'notify')) {
		const r = await apply(k, userId, e);
		if (r.done) done.push(r.done);
		if (r.not) not.push(r.not);
	}
	if (offered.length) {
		const to = userId ? [userId] : await familyAccounts(k);
		const until = new Date(Date.now() + ORDER_MS);
		await tell(k.familyId, to, {
			kind: 'propuesta',
			title: `✋ ${planned.understood ?? said}`,
			body: '¿Lo hago?',
			tag: `orden-${until.getTime()}`,
			url: '/buzon',
			ttl: ORDER_MS / 1000,
			proposal: {
				type: 'orden',
				said,
				effects: offered,
				until: until.toISOString(),
				code: planned.code
			}
		});
	}
	// What it tells: said aloud, as the answer; to the whole family, also in their Buzón. A notice
	// telling what was done, only once nothing is waiting for a yes.
	const told: string[] = !offered.length && planned.answer ? [planned.answer.text] : [];
	for (const e of alone.filter((e) => e.effect === 'notify'))
		if (!offered.length) {
			told.push(String(e.args.text ?? ''));
			if (e.args.to === 'home') await apply(k, userId, e);
		}
	const parts = [
		...told.map((t) => (/[.!?…]$/.test(t) ? t : `${t}.`)),
		...(done.length ? [`Hecho: ${done.join('; ')}.`] : []),
		...(offered.length
			? [
					`Te lo he dejado en el Buzón para que digas que sí: ${offered.map(effectSaid).join('; ')}.`
				]
			: []),
		...not.map((n) => `${n}.`),
		...planned.skipped.map((n) => `${n}.`),
		...planned.failed.map((f) => `${f}.`),
		...(!done.length &&
		!offered.length &&
		!told.length &&
		!not.length &&
		!planned.skipped.length &&
		!planned.failed.length
			? ['No había nada que hacer.']
			: [])
	];
	console.info('[orden]', {
		said,
		understood: planned.understood,
		done,
		not,
		skipped: planned.skipped,
		offered: offered.length
	});
	return {
		said: parts.join(' '),
		// Asked, and nothing to tell nor do came of it.
		sourcedEmpty:
			planned.sourced.length && !told.length && !done.length && !offered.length
				? planned.sourced
				: []
	};
}

/**
 * An offered order answered in the Buzón: with a yes, if in time, each effect done (an event gone
 * meanwhile, skipped and said). What came of it, or why not.
 */
export async function answerOrder(
	k: Kitchen,
	userId: string,
	offer: OrderProposal
): Promise<{ problem: string } | { said: string }> {
	if (Date.parse(offer.until) < Date.now()) return { problem: 'Ha caducado: ya no vale.' };
	return { said: (await applyEffects(k, userId, offer.effects)).join('; ') };
}
