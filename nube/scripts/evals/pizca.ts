/**
 * Pizca's experiment (#711, phase 1): the same rules understood by the AI as JSON (today's way,
 * `RULE_SCHEMA`) and as Pizca (`PIZCA_SYSTEM`, read back with retries that tell it what was
 * wrong), both checked by the same `specOf`. Which works more often, how many retries, what it
 * costs and how long it takes, and whether both understood the same.
 *
 *   OPENROUTER_API_KEY=sk-or-… bun scripts/evals/pizca.ts                   (from nube/)
 *   … bun scripts/evals/pizca.ts --model=openai/gpt-5-mini --runs=2 elsif   (only names with «elsif»)
 */
import { localDay, localTime } from 'comun/agenda.ts';
import {
	isAsk,
	isDo,
	RULE_SCHEMA,
	specOf,
	type RuleNode,
	type RuleSpec
} from '../../src/lib/rules.ts';
import { PIZCA_SYSTEM, SYSTEM } from '../../src/lib/server/rule-prompt.ts';
import { PizcaError, readRule } from '../../src/lib/pizca/parse.ts';
import { translatedOf } from '../../src/lib/pizca/translated.ts';
import { RULE_CASES } from './pizca-casos.ts';

const key = process.env.OPENROUTER_API_KEY;
if (!key) {
	console.error('Falta OPENROUTER_API_KEY: OPENROUTER_API_KEY=sk-or-… bun scripts/evals/pizca.ts');
	process.exit(1);
}
const arg = (name: string) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const MODEL = arg('model') ?? 'anthropic/claude-haiku-5.5';
const RUNS = Number(arg('runs') ?? 1);
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
/** Pizca read again after an error, at most this many times. */
const RETRIES = 2;

// The example family.
const accounts = [
	{ userId: 'u-ana', name: 'Ana' },
	{ userId: 'u-luis', name: 'Luis' },
	{ userId: 'u-maria', name: 'María' }
];
const plugs = [
	{ id: 'p-termo', name: 'Termo', kind: 'termo' },
	{ id: 'p-lampara', name: 'Lámpara salón', kind: 'lámpara' },
	{ id: 'p-lavadora', name: 'Lavadora', kind: 'lavadora' }
];
const sensors = [
	{ id: 's-salon', name: 'Salón', home: true },
	{ id: 's-dormitorio', name: 'Dormitorio', home: false }
];
const today = localDay();
const now = localTime();
const context = [
	today,
	now,
	accounts.map((a) => a.name),
	'Quien habla es Ana.',
	plugs.map((p) => `${p.name} (${p.kind})`),
	sensors.map((s) => (s.home ? `${s.name} (el de casa)` : s.name)),
	['Casa', 'Trabajo']
] as [string, string, string[], string, string[], string[], string[]];
const resolve = (name: string) =>
	accounts.find((a) => a.name.toLowerCase() === name.trim().toLowerCase()) ?? null;
const check = (t: Parameters<typeof specOf>[0]) =>
	specOf(t, resolve, { plugs, sensors, now: { day: today, time: now } });

type Message = { role: 'system' | 'user' | 'assistant'; content: string };
type Usage = { prompt_tokens?: number; completion_tokens?: number; cost?: number };

async function ask(messages: Message[], json: boolean) {
	const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
		method: 'POST',
		headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
		body: JSON.stringify({
			model: MODEL,
			messages,
			// Room for a reasoning model's thinking too.
			max_tokens: 8_000,
			...(json
				? {
						response_format: {
							type: 'json_schema',
							json_schema: { name: 'rule', strict: true, schema: RULE_SCHEMA }
						},
						provider: { require_parameters: true }
					}
				: {})
		}),
		signal: AbortSignal.timeout(60_000)
	});
	const body = (await res.json().catch(() => null)) as {
		choices?: { message?: { content?: string } }[];
		usage?: Usage;
		error?: { message?: string };
	} | null;
	if (!res.ok)
		throw new Error(
			`OpenRouter ${res.status}: ${body?.error?.message ?? ''} ${JSON.stringify((body?.error as { metadata?: unknown })?.metadata ?? '').slice(0, 400)}`
		);
	return { text: body?.choices?.[0]?.message?.content ?? '', usage: body?.usage ?? {} };
}

interface Outcome {
	spec: RuleSpec | null;
	/** Why not: the AI said so (`possible` false), or a check failed. */
	problem: string | null;
	attempts: number;
	ms: number;
	tokensIn: number;
	tokensOut: number;
	cost: number;
	/** Pizca's errors, each retry's. */
	errors: string[];
	text: string;
}

const add = (o: Outcome, u: Usage) => {
	o.tokensIn += u.prompt_tokens ?? 0;
	o.tokensOut += u.completion_tokens ?? 0;
	o.cost += u.cost ?? 0;
};
const blank = (): Outcome => ({
	spec: null,
	problem: null,
	attempts: 0,
	ms: 0,
	tokensIn: 0,
	tokensOut: 0,
	cost: 0,
	errors: [],
	text: ''
});

async function byJson(said: string): Promise<Outcome> {
	const o = blank();
	const t0 = performance.now();
	try {
		const { text, usage } = await ask(
			[
				{ role: 'system', content: SYSTEM(...context) },
				{ role: 'user', content: said }
			],
			true
		);
		o.attempts = 1;
		add(o, usage);
		o.text = text;
		const t = JSON.parse(text);
		const made = check(t);
		if ('problem' in made) o.problem = made.problem;
		else o.spec = made.spec;
	} catch (e) {
		o.problem = `error: ${e instanceof Error ? e.message : e}`;
	}
	o.ms = performance.now() - t0;
	return o;
}

/** Its code, without ``` around it if the AI put them. */
const codeOf = (text: string) =>
	text
		.trim()
		.replace(/^```[a-z]*\n?/i, '')
		.replace(/\n?```$/, '')
		.trim();

async function byPizca(said: string): Promise<Outcome> {
	const o = blank();
	const t0 = performance.now();
	const messages: Message[] = [
		{ role: 'system', content: PIZCA_SYSTEM(...context) },
		{ role: 'user', content: said }
	];
	try {
		for (let i = 0; i <= RETRIES; i++) {
			const { text, usage } = await ask(messages, false);
			o.attempts++;
			add(o, usage);
			o.text = codeOf(text);
			try {
				const made = check(translatedOf(readRule(o.text)));
				if ('problem' in made) o.problem = made.problem;
				else o.spec = made.spec;
				break;
			} catch (e) {
				if (!(e instanceof PizcaError)) throw e;
				o.errors.push(`${e.message}\n       ${o.text.split('\n')[e.line - 1] ?? ''}`);
				messages.push(
					{ role: 'assistant', content: text },
					{
						role: 'user',
						content: `Eso no es Pizca válido: ${e.message}. Escribe la regla entera otra vez, solo el código.`
					}
				);
			}
		}
		if (!o.spec && !o.problem) o.problem = `Pizca sin leer tras ${o.attempts} intentos`;
	} catch (e) {
		o.problem = `error: ${e instanceof Error ? e.message : e}`;
	}
	o.ms = performance.now() - t0;
	return o;
}

/** What a rule does, without ids or sentences: two that do the same, equal. */
function shape(spec: RuleSpec) {
	const nodes = spec.nodes ?? [];
	const unfold = (id: string | null): unknown => {
		const n: RuleNode | undefined = nodes.find((x) => x.id === id);
		if (!n) return null;
		if (isDo(n)) {
			const { notice, ...act } = n.do;
			// The notice's text, as the AI words it, may differ: who and how urgent, not the words.
			return {
				do: { ...act, to: notice.to, userIds: notice.userIds, level: notice.level },
				next: unfold(n.next)
			};
		}
		if (isAsk(n))
			return { ask: { returns: n.ask.returns, choices: n.ask.choices }, next: unfold(n.next) };
		return { if: n.if, then: unfold(n.then), else: unfold(n.else) };
	};
	// An answer's own name, as either wrote it, does not matter.
	const named = JSON.stringify({
		when: spec.when,
		once: spec.once,
		steps: unfold(nodes[0]?.id ?? null)
	});
	return named.replace(/"name":"[a-z0-9_]+","compare"/g, '"name":"_","compare"');
}

const cases = RULE_CASES.filter((c) => !only.length || only.some((o) => c.name.includes(o)));
type Row = { name: string; run: number; json: Outcome; pizca: Outcome; possible: boolean };
const rows: Row[] = [];
const queue = cases.flatMap((c) => Array.from({ length: RUNS }, (_, run) => ({ c, run })));
await Promise.all(
	Array.from({ length: 4 }, async () => {
		for (let next = queue.shift(); next; next = queue.shift()) {
			const [json, pizca] = await Promise.all([byJson(next.c.said), byPizca(next.c.said)]);
			rows.push({
				name: next.c.name,
				run: next.run,
				json,
				pizca,
				possible: next.c.possible !== false
			});
			process.stdout.write('.');
		}
	})
);
console.log('\n');

/** Right: a rule when it is possible, a problem when it is not. */
const right = (o: Outcome, possible: boolean) => (possible ? !!o.spec : !o.spec && !!o.problem);
const sum = (list: Row[], f: (r: Row) => number) => list.reduce((s, r) => s + f(r), 0);
const pct = (n: number) => `${Math.round((100 * n) / rows.length)} %`;

console.log(`Modelo ${MODEL}, ${cases.length} reglas × ${RUNS} = ${rows.length}\n`);
for (const r of rows.sort((a, b) => a.name.localeCompare(b.name) || a.run - b.run)) {
	const mark = (o: Outcome) => (right(o, r.possible) ? '✓' : '✗');
	const same =
		r.json.spec && r.pizca.spec ? (shape(r.json.spec) === shape(r.pizca.spec) ? '=' : '≠') : ' ';
	console.log(
		`${mark(r.json)} JSON  ${mark(r.pizca)} Pizca (${r.pizca.attempts} int.) ${same}  ${r.name}${RUNS > 1 ? ` #${r.run + 1}` : ''}`
	);
	if (!right(r.json, r.possible))
		console.log(`     JSON: ${r.json.problem ?? 'hizo una regla y no se podía'}`);
	if (!right(r.pizca, r.possible))
		console.log(`     Pizca: ${r.pizca.problem ?? 'hizo una regla y no se podía'}`);
	for (const e of r.pizca.errors) console.log(`     Pizca, error: ${e}`);
	if (arg('show')) console.log(`${r.pizca.text}\n`);
}
const both = rows.filter((r) => r.json.spec && r.pizca.spec);
console.log(`
                JSON        Pizca
Bien            ${pct(sum(rows, (r) => +right(r.json, r.possible))).padEnd(12)}${pct(sum(rows, (r) => +right(r.pizca, r.possible)))}
Reintentos      -           ${sum(rows, (r) => r.pizca.attempts - 1)} (en ${sum(rows, (r) => +(r.pizca.attempts > 1))} reglas)
Tokens entrada  ${String(Math.round(sum(rows, (r) => r.json.tokensIn) / rows.length)).padEnd(12)}${Math.round(sum(rows, (r) => r.pizca.tokensIn) / rows.length)}   (media)
Tokens salida   ${String(Math.round(sum(rows, (r) => r.json.tokensOut) / rows.length)).padEnd(12)}${Math.round(sum(rows, (r) => r.pizca.tokensOut) / rows.length)}   (media)
Tiempo          ${`${(sum(rows, (r) => r.json.ms) / rows.length / 1000).toFixed(1)} s`.padEnd(12)}${(sum(rows, (r) => r.pizca.ms) / rows.length / 1000).toFixed(1)} s   (media)
Coste total     ${`$${sum(rows, (r) => r.json.cost).toFixed(4)}`.padEnd(12)}$${sum(rows, (r) => r.pizca.cost).toFixed(4)}
Lo mismo        ${both.filter((r) => shape(r.json.spec!) === shape(r.pizca.spec!)).length} de ${both.length} en que los dos hicieron regla`);

const out = arg('out');
if (out) await Bun.write(out, JSON.stringify(rows, null, 2));
