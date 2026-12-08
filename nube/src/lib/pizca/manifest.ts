/**
 * What a host offers Pizca (#711, phase 5): the collections it can read, the records they hold
 * (their fields, of what type, which may go to the AI and which may be written), and the effects it
 * can do. Pizca knows nothing else: a name that is not here is an error where it is written, said
 * so the AI can write it again. Generic: Seilide's is one (server/pizca-seilide.ts).
 */

/** A field's or a value's type. `null` may be any of them where `nullable`. */
export type FieldType =
	| { k: 'text' }
	| { k: 'number' }
	| { k: 'bool' }
	| { k: 'day' }
	| { k: 'time' }
	/** A day and a time together (#742), «2026-12-09 04:00», in the family's time. */
	| { k: 'moment' }
	| { k: 'texts' }
	| { k: 'symbol'; oneOf: readonly string[] };

export interface FieldDecl {
	type: FieldType;
	/** Explained to the AI writing it. */
	about: string;
	/** May be nil («not known», or none, as a time of a whole-day event). */
	nullable?: boolean;
	/** May be sent to the AI (`ask(…, about: x)`): what is private, never. */
	toAi?: boolean;
	/**
	 * May leave Seilide (#711): a public catalogue's id (a Steam game's), sent to a source outside
	 * even if the family's data or the AI chose which: it is one of the family's own anyway.
	 */
	mayLeave?: boolean;
	/** `x.field = value` is this effect, with the value as its argument `value` (Ruby's `field=`). */
	writable?: string;
}

export interface RecordDecl {
	about: string;
	/** Read from outside Seilide (#711): its fields are not the family's, nor checked by anyone. */
	outside?: boolean;
	fields: Record<string, FieldDecl>;
}

export interface ArgDecl {
	type: FieldType;
	about: string;
	optional?: boolean;
	/**
	 * Delicate (to whom, which plug, an amount): chosen by the AI or from outside, the effect waits
	 * for a yes (#711, values marked by where they come from).
	 */
	delicate?: boolean;
	/** Leaves Seilide (an address asked): never with the family's data nor what the AI said. */
	leaves?: boolean;
}

export interface CollectionDecl {
	/** The record each one is. */
	of: string;
	about: string;
	args: Record<string, ArgDecl>;
	/** At most this many come back: a loop always ends, and soon. */
	max: number;
}

export interface EffectDecl {
	about: string;
	/** What it acts on: one record of this kind, or a list of them when `many`. */
	target?: { record: string; many: boolean; delicate?: boolean };
	/** Its first argument without a name (`notify("…")`). */
	positional?: string;
	args: Record<string, ArgDecl>;
	/**
	 * Done without asking only if so; otherwise (or within a loop over more than `MAX_ALONE`
	 * records), offered for a yes, all at once.
	 */
	autonomous: boolean;
	/** What its records must have for it to be done on them (an hour before needs a time). */
	needs?: NeedDecl[];
}

/**
 * A field an effect needs its records to have (not nil), maybe only with some arguments: told to
 * the AI with the effect, to leave those out and name them; and checked when it runs, where the
 * records without it are left out of it and said with `lacking` and `instead` (2026-12-08: an hour
 * before on two events without time, «Hecho» while nothing was set).
 */
export interface NeedDecl {
	/** Only with these arguments (symbols by their name): `{ value: 'hour_before' }`. None, always. */
	when?: Record<string, string>;
	field: string;
	/** Said of those without it, one and several: «no tiene hora», «no tienen hora». */
	lacking: [string, string];
	/** What may be done instead, for one and for several: «puedo avisar el día antes…». */
	instead?: [string, string];
}

/** The needs of an effect that apply with these arguments. */
export const needsWith = (d: EffectDecl, args: Record<string, unknown>) =>
	(d.needs ?? []).filter((n) => Object.entries(n.when ?? {}).every(([k, v]) => args[k] === v));

export interface Manifest {
	records: Record<string, RecordDecl>;
	collections: Record<string, CollectionDecl>;
	effects: Record<string, EffectDecl>;
}

/** Done alone on at most this many records at once: more, always offered (#711). */
export const MAX_ALONE = 3;

/** «text», «list of texts», «:hour_before, :day_before or :none», as the prompt explains them. */
export function typeSaid(t: FieldType): string {
	switch (t.k) {
		case 'text':
			return 'text';
		case 'number':
			return 'number';
		case 'bool':
			return 'true or false';
		case 'day':
			return 'day "YYYY-MM-DD"';
		case 'time':
			return 'time "HH:MM"';
		case 'moment':
			return 'moment "YYYY-MM-DD HH:MM"';
		case 'texts':
			return 'list of texts';
		case 'symbol':
			return t.oneOf.map((w) => `:${w}`).join(', ');
	}
}

/** The manifest written out for the AI: what it may read, its fields, and what it may do. */
export function manifestSaid(m: Manifest): string {
	const out: string[] = [];
	for (const [name, c] of Object.entries(m.collections)) {
		const args = Object.entries(c.args).map(
			([a, d]) => `${a}: ${typeSaid(d.type)}${d.optional ? ' (optional)' : ''} — ${d.about}`
		);
		out.push(
			`- ${name}(${Object.keys(c.args).join(', ')}): ${c.about}; a list of ${c.of} (at most ${c.max}).`,
			...args.map((a) => `    ${a}`)
		);
	}
	for (const [name, r] of Object.entries(m.records)) {
		out.push(`- A ${name}: ${r.about}. Fields:`);
		for (const [f, d] of Object.entries(r.fields))
			out.push(
				`    .${f}: ${typeSaid(d.type)}${d.nullable ? ' or nil' : ''} — ${d.about}${d.writable ? ` (can be set: \`x.${f} = …\`)` : ''}`
			);
	}
	for (const [name, e] of Object.entries(m.effects)) {
		const args = [
			...(e.target
				? [`${e.target.many ? `a ${e.target.record} or a list of them` : `a ${e.target.record}`}`]
				: []),
			...(e.positional ? [`"${e.positional}"`] : []),
			...Object.entries(e.args)
				.filter(([a]) => a !== e.positional)
				.map(([a, d]) => `${a}: ${typeSaid(d.type)}${d.optional ? ' (optional)' : ''}`)
		];
		out.push(`- ${name}(${args.join(', ')}): ${e.about}`);
		for (const n of e.needs ?? [])
			out.push(
				`    Needs${
					n.when
						? ` with ${Object.entries(n.when)
								.map(([k, v]) => `${k}: :${v}`)
								.join(', ')}`
						: ''
				}: each ${e.target?.record ?? 'record'} with \`.${n.field}\` (not nil). Pass only those (\`select { |x| x.${n.field}.present? }\`), and say in the answer which were left out (\`reject { |x| x.${n.field}.present? }\`) and why.`
			);
	}
	return out.join('\n');
}
