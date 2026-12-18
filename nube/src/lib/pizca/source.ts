import type { CollectionDecl, FieldType, RecordDecl } from './manifest.ts';

/**
 * A source of Pizca's (#711): a public address that answers JSON, saved by a family as data, not
 * code («Reglas → Fuentes»). Its address with holes for what is asked (each only of its kind, so
 * nothing else can go in it), and which of its fields are read, of what type. An order reads it as
 * a collection (`proton(app: w.steam_app)`); what comes from it is marked as from outside.
 */

/** What may fill a hole of the address: digits (an id), one word, or any short text, encoded. */
export const PARAM_KINDS = ['digits', 'word', 'text'] as const;
export type ParamKind = (typeof PARAM_KINDS)[number];

export type SourceFieldType = 'text' | 'number' | 'bool' | { oneOf: string[] };

export interface SourceField {
	/**
	 * Where it is in the JSON: «tier», «data.price», «items.0.name»; with a hole of the address where
	 * the answer is keyed by what was asked («{app}.data.price_overview.final», Steam's).
	 */
	path: string;
	type: SourceFieldType;
	about: string;
}

export interface SourceDef {
	/** As an order writes it: «proton». */
	name: string;
	/** What it gives, for the AI: «ProtonDB’s rating of a Steam game». */
	about: string;
	/** For the family, in Spanish: its name and what it is for («ProtonDB», «Cómo va…»). */
	label?: string;
	does?: string;
	/** Its address: https, with holes `{app}`. */
	url: string;
	/** Each hole: for the AI (`about`), for the family (`label`), and what may fill it. */
	params: Record<string, { about: string; label?: string; kind: ParamKind }>;
	/** Where its list is in the JSON; none, the whole answer is one. */
	list?: string;
	/**
	 * At most this many of its list, up to SOURCE_LIMIT; none, SOURCE_MAX. For a list that only
	 * makes sense whole: the 24 hours of a day's electricity price.
	 */
	max?: number;
	fields: Record<string, SourceField>;
}

/** Names an order already has: never a source's. */
const TAKEN = new Set([
	'events',
	'wishes',
	'ask',
	'answer',
	'notify',
	'remind',
	'now',
	'rule',
	'expand',
	'return',
	'today'
]);
const NAME = /^[a-z][a-z0-9_]{1,30}$/;
const HOLE = /\{([a-z][a-z0-9_]{0,30})\}/g;
/** At most this many results from one source: an order's loop ends, and soon. */
export const SOURCE_MAX = 10;
/** A source's own `max`, at most: a day's hours. */
export const SOURCE_LIMIT = 24;
const maxOf = (d: SourceDef) => d.max ?? SOURCE_MAX;

const kindOk: Record<ParamKind, (v: string) => boolean> = {
	digits: (v) => /^\d{1,20}$/.test(v),
	word: (v) => /^[\p{L}\p{N}._-]{1,64}$/u.test(v),
	text: (v) => v.length > 0 && v.length <= 200
};

/** The host a source asks, or null if its address is not a plain https one. */
export function sourceHost(url: string) {
	try {
		const u = new URL(url.replace(HOLE, 'x'));
		if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
		return u.hostname;
	} catch {
		return null;
	}
}

/** What is wrong with a definition, in Spanish; null if nothing. */
export function sourceProblem(d: SourceDef): string | null {
	if (!NAME.test(d.name)) return 'El nombre: minúsculas, números y _, empezando por una letra.';
	if (TAKEN.has(d.name)) return `«${d.name}» ya es otra cosa de Pizca.`;
	if (!d.about?.trim() || d.about.length > 300) return 'Falta decir qué da (hasta 300 letras).';
	if ((d.label?.length ?? 0) > 60 || (d.does?.length ?? 0) > 300)
		return 'El nombre para la familia, hasta 60 letras; qué hace, hasta 300.';
	if (!sourceHost(d.url)) return 'La dirección tiene que ser https://, sin usuario ni puerto.';
	const holes = [...d.url.matchAll(HOLE)].map((m) => m[1]!);
	const params = Object.keys(d.params ?? {});
	if (holes.some((h) => !params.includes(h)) || params.some((p) => !holes.includes(p)))
		return 'Cada hueco {…} de la dirección, con su parámetro, y al revés.';
	if (/\{[^}]*\}/.test(d.url.replace(HOLE, ''))) return 'Un hueco: {nombre}, en minúsculas.';
	// Only in the path or the query: never the site's name.
	if (d.url.split('/').slice(0, 3).join('/').includes('{'))
		return 'Los huecos no pueden ir en el nombre del sitio.';
	for (const [p, decl] of Object.entries(d.params))
		if (!PARAM_KINDS.includes(decl.kind)) return `«${p}»: digits, word o text.`;
	if (d.max !== undefined && !(Number.isInteger(d.max) && d.max >= 1 && d.max <= SOURCE_LIMIT))
		return `Cuántos como mucho: de 1 a ${SOURCE_LIMIT}.`;
	if (d.list && [...d.list.matchAll(HOLE)].some((m) => !params.includes(m[1]!)))
		return 'La lista: un hueco de su ruta que no está en la dirección.';
	const fields = Object.entries(d.fields ?? {});
	if (!fields.length || fields.length > 12) return 'Entre 1 y 12 campos.';
	for (const [f, decl] of fields) {
		if (!NAME.test(f)) return `El campo «${f}»: minúsculas, números y _.`;
		if (!decl.path?.trim()) return `El campo «${f}»: falta dónde está.`;
		if ([...decl.path.matchAll(HOLE)].some((m) => !params.includes(m[1]!)))
			return `El campo «${f}»: un hueco de su ruta que no está en la dirección.`;
		const t = decl.type;
		if (
			typeof t === 'object'
				? !t.oneOf?.length || t.oneOf.some((w) => !NAME.test(w))
				: !['text', 'number', 'bool'].includes(t)
		)
			return `El campo «${f}»: text, number, bool o una lista de palabras.`;
	}
	return null;
}

const argText = (v: unknown) =>
	typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';

/** Its address for these arguments, each checked of its kind; or why not. */
export function sourceUrl(
	d: SourceDef,
	args: Record<string, unknown>
): string | { problem: string } {
	let problem: string | null = null;
	const url = d.url.replace(HOLE, (_, p: string) => {
		const text = argText(args[p]);
		if (!kindOk[d.params[p]!.kind](text)) problem ??= `«${p}» no vale: ${d.params[p]!.kind}`;
		return encodeURIComponent(text);
	});
	return problem ? { problem } : url;
}

/** «a.b.0.c» in a JSON value; a hole, what was asked for it. */
const at = (v: unknown, path: string, args: Record<string, unknown>) =>
	path
		.replace(HOLE, (_, p: string) => argText(args[p]))
		.split('.')
		.reduce<unknown>(
			(x, k) => (x && typeof x === 'object' ? (x as Record<string, unknown>)[k] : undefined),
			v
		);

/** A word of a closed list as a symbol: «Very Positive» → `very_positive` (Steam's reviews). */
export const asWord = (v: string) =>
	v
		.trim()
		.toLowerCase()
		.replace(/[\s-]+/g, '_');

/**
 * A text without the site's marks: Wikipedia's search wraps what matched in
 * `<span class="searchmatch">`, which is no part of what it says, and writes «"» as `&quot;`.
 */
const plain = (v: string) =>
	v
		.replace(/<[^<>]*>/g, '')
		.replace(/&(quot|amp|lt|gt|#39);/g, (_, e: string) => ENTITIES[e]!)
		.replace(/\s+/g, ' ')
		.trim();
const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', '#39': "'" };

/** One result's fields, each of its type; what is not, nil. */
function fieldsOf(d: SourceDef, item: unknown, args: Record<string, unknown>) {
	return Object.fromEntries(
		Object.entries(d.fields).map(([f, decl]) => {
			const v = at(item, decl.path, args);
			const t = decl.type;
			const got =
				typeof t === 'object'
					? typeof v === 'string' && t.oneOf.includes(asWord(v))
						? asWord(v)
						: null
					: t === 'number'
						? typeof v === 'number' && Number.isFinite(v)
							? v
							: typeof v === 'string' && v.trim() && Number.isFinite(Number(v))
								? Number(v)
								: null
						: t === 'bool'
							? typeof v === 'boolean'
								? v
								: null
							: typeof v === 'string' || typeof v === 'number'
								? plain(String(v)).slice(0, 500) || null
								: null;
			return [f, got];
		})
	);
}

/** Its answer as results: its list's, or the whole one; those with nothing read, left out. */
export function sourceResults(d: SourceDef, body: unknown, args: Record<string, unknown> = {}) {
	const items = d.list ? at(body, d.list, args) : [body];
	return (Array.isArray(items) ? items : [])
		.slice(0, maxOf(d))
		.map((item) => fieldsOf(d, item, args))
		.filter((f) => Object.values(f).some((v) => v !== null));
}

const typeOf = (t: SourceFieldType): FieldType =>
	typeof t === 'object' ? { k: 'symbol', oneOf: t.oneOf } : { k: t };

/** It as the manifest has it: a record from outside, and a collection that reads it. */
export function sourceDecls(d: SourceDef): { record: RecordDecl; collection: CollectionDecl } {
	const host = sourceHost(d.url);
	return {
		record: {
			about: `${d.about}, read from ${host}`,
			outside: true,
			fields: Object.fromEntries(
				Object.entries(d.fields).map(([f, decl]) => [
					f,
					// To the AI only as `about:`, as data (run.ts never lets it into a question).
					{ type: typeOf(decl.type), about: decl.about, nullable: true, toAi: true }
				])
			)
		},
		collection: {
			of: d.name,
			about: `${d.about} (from ${host}): a list, empty if it has none`,
			args: Object.fromEntries(
				Object.entries(d.params).map(([p, decl]) => [p, { type: { k: 'text' }, about: decl.about }])
			),
			max: maxOf(d)
		}
	};
}

/**
 * A source the AI suggests in Preguntar (#711): written from what it knows of the site, so to try
 * («Probar») before it is added («Añadir», into «Reglas → Fuentes»). Only its own definition, kept
 * with the message: the page never sends one.
 */
export interface SourceCard {
	kind: 'fuente';
	def: SourceDef;
	/** Why this one, for the person. */
	why: string;
	added: boolean;
}

/** What the AI is told of the card later. */
export const sourceLine = (c: SourceCard) =>
	`[Tarjeta de fuente: «${c.def.label ?? c.def.name}» (${c.def.name}, ${sourceHost(c.def.url) ?? '?'}) ${c.added ? 'añadida a las fuentes de la familia' : 'sin añadir'}]`;
