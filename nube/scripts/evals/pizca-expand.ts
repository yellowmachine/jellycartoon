/**
 * Pizca's `expand` (#711, phase 3): what the family's AI writes when a rule reaches one, for
 * invented situations, read (`readBlock`, with retries) and checked as a rule's steps are.
 *
 *   OPENROUTER_API_KEY=sk-or-… bun scripts/evals/pizca-expand.ts [--model=…] [--runs=2]
 */
import { localDay, localTime } from 'comun/agenda.ts';
import { isDo, specOf, type RuleNode } from '../../src/lib/rules.ts';
import { PIZCA_EXPAND_SYSTEM } from '../../src/lib/server/rule-prompt.ts';
import { askPizca, codeOf, type Message } from '../../src/lib/pizca/ask.ts';
import { readBlock } from '../../src/lib/pizca/parse.ts';
import { translatedOf } from '../../src/lib/pizca/translated.ts';
import { ACTION_NAMES } from '../../src/lib/pizca/shape.ts';

const key = process.env.OPENROUTER_API_KEY;
if (!key) {
	console.error('Falta OPENROUTER_API_KEY');
	process.exit(1);
}
const arg = (name: string) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const MODEL = arg('model') ?? 'anthropic/claude-haiku-5.5';
const RUNS = Number(arg('runs') ?? 1);

// The example family, invented (as pizca-casos.ts's).
const plugs = [
	{ id: 'p-termo', name: 'Termo' },
	{ id: 'p-lampara', name: 'Lámpara salón' }
];
const sensors = [{ id: 's-salon', name: 'Salón' }];
const context = [
	localDay(),
	localTime(),
	['Ana', 'Luis', 'María'],
	'Quien habla es Ana.',
	['Termo (termo)', 'Lámpara salón (lámpara)'],
	['Salón'],
	['Casa', 'Trabajo']
] as [string, string, string[], string, string[], string[], string[]];

const AGENDA_RULE =
	'el día antes de cada cita de la Agenda, recuérdame lo que tenga que llevar según la cita';
const AGENDA_PROMPT = '¿Qué tiene que llevar quien va a esta cita? Si hace falta algo, avísalo.';
const CASES = [
	{
		name: 'dentista',
		rule: AGENDA_RULE,
		happened: 'mañana a las 10:00 empieza «Dentista»',
		prompt: AGENDA_PROMPT
	},
	{
		name: 'cumpleaños',
		rule: AGENDA_RULE,
		happened: 'mañana a las 18:00 empieza «Cumpleaños de Luis»',
		prompt: AGENDA_PROMPT
	},
	{
		name: 'nada',
		rule: AGENDA_RULE,
		happened: 'mañana a las 9:00 empieza «Llamar a la gestoría»',
		prompt: AGENDA_PROMPT
	},
	{
		name: 'helada',
		rule: 'cuando vaya a helar esta noche, piensa qué conviene hacer en casa y avísame; los enchufes, pregúntame antes',
		happened: 'empieza a cumplirse: esta noche, helada de -3 °C en casa',
		prompt: '¿Qué conviene hacer en casa con la helada de esta noche? Avisa de ello.'
	},
	{
		name: 'compra',
		rule: 'cuando compre algo, si hay que guardarlo de forma especial, dímelo',
		happened: 'se guarda en Gastos una compra en Mercadona: leche, helado de vainilla, pan, pollo',
		prompt: '¿Hay algo de esta compra que haya que guardar de forma especial?'
	}
];
const allow = ['avisar'] as const;

let cost = 0;
let ok = 0;
for (const c of CASES)
	for (let run = 0; run < RUNS; run++) {
		const t0 = performance.now();
		let text = '';
		const got = await askPizca(
			async (messages: Message[]) => {
				const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
					method: 'POST',
					headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
					body: JSON.stringify({ model: MODEL, messages, max_tokens: 4_000 }),
					signal: AbortSignal.timeout(60_000)
				});
				const body = (await res.json()) as {
					choices?: { message?: { content?: string } }[];
					usage?: { cost?: number };
				};
				cost += body.usage?.cost ?? 0;
				text = body.choices?.[0]?.message?.content ?? '';
				return text;
			},
			PIZCA_EXPAND_SYSTEM(...context),
			[
				`Regla: «${c.rule}».`,
				`Lo que ha pasado: ${c.happened}.`,
				`En qué pensar: ${c.prompt}`,
				`Puede hacer sola: ${allow.map((a) => ACTION_NAMES.out[a]).join(', ')}; lo demás se propone antes.`
			].join('\n'),
			2,
			readBlock
		);
		const ms = Math.round(performance.now() - t0);
		let verdict: string;
		let nodes: RuleNode[] = [];
		if ('problem' in got) verdict = `✗ sin leer: ${got.why}`;
		else {
			nodes = got.read;
			const made = nodes.length
				? specOf(
						translatedOf({
							when: { kind: 'agenda', words: [], minutesBefore: 0, time: null },
							nodes,
							once: false
						}),
						() => null,
						{ plugs, sensors }
					)
				: null;
			verdict = made && 'problem' in made ? `✗ no vale: ${made.problem}` : '✓';
			if (verdict === '✓') ok++;
		}
		const attempts = got.attempts;
		console.log(
			`${verdict}  ${c.name}  (${attempts} int., ${ms} ms, ${nodes.filter(isDo).length} acciones)`
		);
		console.log(`${codeOf(text)}\n`);
	}
console.log(`Bien ${ok} de ${CASES.length * RUNS}, $${cost.toFixed(4)}`);
