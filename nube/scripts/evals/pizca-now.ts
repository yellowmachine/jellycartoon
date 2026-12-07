/**
 * Pizca's orders (#711, phase 5): what the family's AI writes for orders said by voice
 * (`PIZCA_NOW_SYSTEM`), read and checked against Seilide's manifest, and run on an invented
 * Agenda; its questions to the AI asked for real. What each would do, to judge by eye.
 *
 *   OPENROUTER_API_KEY=sk-or-… bun scripts/evals/pizca-now.ts [--model=…] [--runs=2] [nombre…]
 */
import { addDays, dayName, localDay, localTime } from 'comun/agenda.ts';
import { askPizca, codeOf, type Message } from '../../src/lib/pizca/ask.ts';
import { readCheckedOrder } from '../../src/lib/pizca/now.ts';
import { runOrder, type Host, type Rec } from '../../src/lib/pizca/run.ts';
import { PIZCA_NOW_SYSTEM, SEILIDE_MANIFEST, withSources } from '../../src/lib/pizca-seilide.ts';
import { PROTONDB } from '../../src/lib/pizca-sources.ts';

// The family has ProtonDB among its sources («Reglas → Fuentes»).
const MANIFEST = withSources(SEILIDE_MANIFEST, [PROTONDB]);
import { effectSaid } from '../../src/lib/order-said.ts';

const key = process.env.OPENROUTER_API_KEY;
if (!key) {
	console.error('Falta OPENROUTER_API_KEY');
	process.exit(1);
}
const arg = (name: string) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const MODEL = arg('model') ?? 'anthropic/claude-haiku-5.5';
const RUNS = Number(arg('runs') ?? 1);
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));

// An invented family's Agenda: Ana (who speaks), Luis and María.
const today = localDay();
const ev = (
	id: number,
	title: string,
	inDays: number,
	time: string | null,
	people: string[]
): Rec => ({
	record: 'event',
	id: String(id),
	fields: {
		title,
		day: addDays(today, inDays),
		time,
		when: `${dayName(addDays(today, inDays))}${time ? `, a las ${time}` : ''}`,
		people,
		repeats: false,
		reminder: 'none'
	}
});
const EVENTS = [
	ev(1, 'Dentista', 2, '10:00', ['Ana']),
	ev(2, 'Pediatra', 5, '17:30', ['Luis']),
	ev(3, 'Cumpleaños de María', 6, null, ['María']),
	ev(4, 'Reunión del cole', 9, '18:00', ['Ana', 'Luis']),
	ev(5, 'Oculista', 12, '09:15', ['María']),
	ev(6, 'Cena con los Pérez', 15, '21:00', []),
	ev(7, 'Análisis de sangre', 20, '08:00', ['Ana']),
	ev(8, 'Fútbol', 3, '18:00', ['Luis']),
	ev(9, 'ITV del coche', 25, '11:00', [])
];
// Their wishes (Ana's and Luis's), and ProtonDB made up: never asked for real here.
const wish = (
	id: number,
	title: string,
	shop: string,
	person: string,
	price: number | null,
	app: string | null
): Rec => ({
	record: 'wish',
	id: String(id),
	fields: { title, shop, person, price, currency: 'EUR', bought: false, steam_app: app }
});
const WISHES = [
	wish(1, 'Hades', 'Steam', 'Ana', 8.99, '1145360'),
	wish(2, 'Celeste', 'Steam', 'Ana', 4.99, '504230'),
	wish(3, 'Anti-cheat Shooter', 'Steam', 'Ana', 6.5, '999001'),
	wish(4, 'Elden Ring', 'Steam', 'Ana', 39.99, '1245620'),
	wish(5, 'Auriculares', 'Amazon', 'Ana', 29.99, null),
	wish(6, 'Stardew Valley', 'Steam', 'Luis', 9.99, '413150')
];
const PROTON: Record<string, string> = {
	'1145360': 'platinum',
	'504230': 'gold',
	'999001': 'borked',
	'1245620': 'gold',
	'413150': 'platinum'
};
// Their weather (rain the day after tomorrow, colder towards the weekend), expenses and notes.
const WEATHER = Array.from({ length: 16 }, (_, i): Rec => {
	const day = addDays(today, i);
	const rain = i === 2 ? 6.4 : i === 5 ? 1.2 : 0;
	return {
		record: 'weather_day',
		id: `weather:${day}`,
		fields: {
			day,
			min: 6 - (i % 7),
			max: 15 - (i % 7),
			mean: 10 - (i % 7),
			rain,
			sky: rain > 5 ? 'lluvia' : rain ? 'lluvia débil' : 'despejado',
			forecast: true
		}
	};
});
const expense = (
	id: number,
	daysAgo: number,
	shop: string,
	total: number,
	category: string,
	lines: string[] = []
): Rec => ({
	record: 'expense',
	id: String(id),
	fields: {
		day: addDays(today, -daysAgo),
		shop,
		total,
		category,
		fixed: false,
		lines,
		by: 'Ana'
	}
});
const EXPENSES = [
	expense(1, 1, 'Mercadona', 62.4, 'Supermercado', ['Leche', 'Pan', 'Huevos']),
	expense(2, 3, 'Repsol', 55, 'Gasolina'),
	expense(3, 6, 'Mercadona', 48.15, 'Supermercado', ['Fruta', 'Pollo']),
	expense(4, 9, 'Farmacia Ruiz', 12.3, 'Farmacia y salud', ['Ibuprofeno']),
	expense(5, 12, 'Lidl', 33.9, 'Supermercado', ['Yogures', 'Pasta']),
	expense(6, 40, 'Mercadona', 71.2, 'Supermercado', ['Aceite', 'Pescado']),
	expense(7, 45, 'Iberdrola', 84.6, 'Facturas')
];
const SPENDING = [-2, -1, 0].flatMap((m, i) => {
	const month = addDays(today, m * 30).slice(0, 7);
	return [
		['Supermercado', 310 + i * 20, 9],
		['Gasolina', 110 - i * 10, 2],
		['Facturas', 140 + i * 5, 3]
	].map(([category, total, count]) => ({
		record: 'month_spending',
		id: `spending:${month}:${category}`,
		fields: { month, category, total, count }
	}));
});
const NOTES: Rec[] = [
	{ id: '1', day: -2, text: 'La clave del wifi de casa es gato-azul-42' },
	{ id: '2', day: -10, text: 'Comprar pilas para el mando' },
	{ id: '3', day: -20, text: 'El coche está en la planta -2, plaza 37' }
].map((n) => ({
	record: 'note',
	id: n.id,
	fields: { day: addDays(today, n.day), text: n.text, photo: false, author: null }
}));
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const between = (day: unknown, from: unknown, to: unknown) =>
	(typeof from !== 'string' || String(day) >= from) &&
	(typeof to !== 'string' || String(day) <= to);

let cost = 0;
async function ask(messages: Message[], json?: object) {
	const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
		method: 'POST',
		headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
		body: JSON.stringify({
			model: MODEL,
			messages,
			max_tokens: 4_000,
			...(json
				? {
						response_format: {
							type: 'json_schema',
							json_schema: { name: 'answers', strict: true, schema: json }
						}
					}
				: {})
		}),
		signal: AbortSignal.timeout(60_000)
	});
	const body = (await res.json()) as {
		choices?: { message?: { content?: string } }[];
		usage?: { cost?: number };
	};
	cost += body.usage?.cost ?? 0;
	return body.choices?.[0]?.message?.content ?? '';
}

const host: Host = {
	read: async (c, args) => {
		if (c === 'wishes') {
			const whom = ((args.people as string[] | undefined) ?? []).map(plain);
			const shop = typeof args.shop === 'string' ? plain(args.shop) : null;
			return WISHES.filter(
				(w) =>
					(!whom.length || whom.includes(plain(String(w.fields.person)))) &&
					(!shop || plain(String(w.fields.shop)) === shop)
			);
		}
		if (c === 'proton') {
			const tier = PROTON[String(args.app)];
			return tier
				? [{ record: 'proton', id: String(args.app), fields: { tier, reports: 50 } }]
				: [];
		}
		if (c === 'weather') {
			const from = typeof args.from === 'string' ? args.from : today;
			const to = addDays(from, (Number(args.days) || 1) - 1);
			return WEATHER.filter((w) => between(w.fields.day, from, to));
		}
		if (c === 'expenses') {
			const w = typeof args.words === 'string' ? plain(args.words) : '';
			return EXPENSES.filter(
				(e) =>
					between(e.fields.day, args.from, args.to) &&
					(!args.category || plain(String(e.fields.category)) === plain(String(args.category))) &&
					(!w ||
						plain(String(e.fields.shop)).includes(w) ||
						(e.fields.lines as string[]).some((l) => plain(l).includes(w)))
			);
		}
		if (c === 'spending') return SPENDING;
		if (c === 'notes') {
			const w = typeof args.words === 'string' ? plain(args.words) : '';
			return NOTES.filter(
				(n) =>
					between(n.fields.day, args.from, args.to) &&
					(!w || w.split(/\s+/).every((x) => plain(String(n.fields.text)).includes(x)))
			);
		}
		const days = Number(args.days) || 30;
		const words = ((args.words as string[] | undefined) ?? []).map(plain);
		const whom = ((args.people as string[] | undefined) ?? []).map(plain);
		return EVENTS.filter(
			(e) =>
				String(e.fields.day) <= addDays(today, days) &&
				words.every((w) => plain(String(e.fields.title)).includes(w)) &&
				(!whom.length || (e.fields.people as string[]).some((p) => whom.includes(plain(p))))
		);
	},
	today: () => today,
	askMany: async (qs, as, choices) => {
		const item =
			as === 'yes_no'
				? { type: 'boolean' }
				: as === 'number'
					? { type: 'number' }
					: { type: 'string', enum: choices };
		const text = await ask(
			[
				{
					role: 'system',
					content:
						'Contestas preguntas sobre cosas de una familia, una por cada una, en el mismo orden, con lo que se ve en cada una; si no se puede saber, lo más probable.'
				},
				{
					role: 'user',
					content: qs
						.map((q, i) => {
							const f = q.about?.fields ?? {};
							return `${i + 1}. ${q.question}${q.about ? ` Sobre: ${JSON.stringify({ title: f.title, day: f.day, time: f.time, people: f.people })}` : ''}`;
						})
						.join('\n')
				}
			],
			{
				type: 'object',
				additionalProperties: false,
				required: ['answers'],
				properties: { answers: { type: 'array', items: item } }
			}
		);
		const got = JSON.parse(text) as { answers: unknown[] };
		return qs.map((_, i) => (got.answers[i] ?? null) as boolean | number | string | null);
	}
};

const CASES = [
	{
		name: 'médicos',
		said: 'pon un aviso de una hora antes a todas las citas de médicos de toda la familia de este mes'
	},
	{ name: 'quitar', said: 'quita los avisos de las citas de la semana que viene' },
	{ name: 'de Luis', said: 'avísame el día antes de todas las citas de Luis' },
	{ name: 'contar', said: 'dime cuántas citas tenemos este mes y cuáles' },
	{ name: 'una', said: 'pon un aviso una hora antes a la cita del dentista' },
	{
		name: 'propónmelo',
		said: 'propónme poner aviso el día antes a las citas de este mes que no son de médicos'
	},
	{ name: 'borrar', said: 'borra todas las citas de mañana' },
	{ name: 'proton', said: 'de mis deseos de Steam de menos de 10 €, ¿cuáles van bien en Linux?' },
	{
		name: 'proton luis',
		said: '¿qué juegos de la lista de deseos de Luis funcionan en la Steam Deck?'
	},
	// Block 1 (#711): sums, order and how many.
	{ name: 'cuánto', said: '¿cuánto me costarían todos mis deseos de Steam?' },
	{ name: 'baratos', said: '¿cuáles son mis 2 deseos más baratos?' },
	{ name: 'próxima', said: '¿cuántos días faltan para la cita del dentista?' },
	// Block 2 (#711): filters, include? and today.
	{ name: 'cuántas de Luis', said: '¿cuántas citas tiene Luis este mes?' },
	{ name: 'todas con hora', said: '¿todas las citas de esta semana tienen hora?' },
	{ name: 'sin médicos', said: '¿qué citas de este mes no son de médicos?' },
	// Block A (#711): the weather, the money and the notes.
	{
		name: 'paraguas',
		said: 'si mañana o pasado llueve, avisa a toda la familia de que cojan paraguas'
	},
	{ name: 'frío', said: '¿qué día de esta semana hará más frío?' },
	{ name: 'mercadona', said: '¿cuánto llevamos gastado en Mercadona este mes?' },
	{ name: 'súper meses', said: '¿cuánto gastamos en supermercado cada mes de los últimos tres?' },
	{ name: 'wifi', said: '¿tengo alguna nota con la clave del wifi?' },
	{ name: 'cita y tiempo', said: '¿qué tiempo hará el día de la reunión del cole?' }
];

for (const c of CASES.filter((c) => !only.length || only.some((o) => c.name.includes(o))))
	for (let run = 0; run < RUNS; run++) {
		const t0 = performance.now();
		let text = '';
		const got = await askPizca(
			async (messages) => (text = await ask(messages)),
			PIZCA_NOW_SYSTEM(
				today,
				localTime(),
				['Ana', 'Luis', 'María'],
				'Quien lo pide es Ana.',
				MANIFEST
			),
			c.said,
			2,
			readCheckedOrder(MANIFEST)
		);
		console.log(`— ${c.name}: «${c.said}» (${got.attempts} int.)`);
		console.log(codeOf(text));
		if ('problem' in got) {
			console.log(`✗ sin leer: ${got.why}\n`);
			continue;
		}
		if (got.read.whyNot !== undefined) {
			console.log(`→ no se puede: ${got.read.whyNot}\n`);
			continue;
		}
		try {
			const plan = await runOrder(got.read, MANIFEST, host);
			for (const e of plan.effects)
				console.log(
					`→ ${e.supervised ? '✋ ' : ''}${effectSaid({ ...e, targets: e.targets.map((t) => ({ label: String(t.fields.title) })) })}`
				);
			if (plan.value) console.log(`→ devuelve: «${String(plan.value.v)}»`);
		} catch (error) {
			console.log(`✗ al hacerla: ${error instanceof Error ? error.message : error}`);
		}
		console.log(`(${Math.round(performance.now() - t0)} ms)\n`);
	}
console.log(`$${cost.toFixed(4)}`);
