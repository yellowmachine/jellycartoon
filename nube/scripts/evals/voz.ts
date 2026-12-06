/**
 * The voice's evals: what is said (voz-casos.ts), asked of the family's model as Seilide asks it
 * (decideVoiceOrder: the same prompt, the same tools, the example family's data), and what it chose
 * to do first, checked. Nothing is done: no alarm put, nothing kept. Against the real model, so it
 * costs a little credit (each case, one call): run by hand before changing the model, the prompt or
 * a tool's description, never in the CI.
 *
 *   OPENROUTER_API_KEY=sk-or-… bun scripts/evals/voz.ts                  (from nube/)
 *   … bun scripts/evals/voz.ts --modelo=google/gemini-2.5-flash           (another model)
 *   … bun scripts/evals/voz.ts --veces=3                                  (each case three times)
 *   … bun scripts/evals/voz.ts alarma                                     (cases whose name has it)
 *
 * The key only goes to a throwaway Seilide (scripts/lib/throwaway-seilide.ts), and from it to
 * OpenRouter. Needs Docker and openssl.
 */
import path from 'node:path';
import postgres from 'postgres';
import { EMAIL, NUBE, OWNER_DB, startSeilide } from '../lib/throwaway-seilide.ts';
import { CASES, type VoiceCase } from './voz-casos.ts';

// SvelteKit's own `$app/env/private` (and `$app/server`), outside SvelteKit: every name the app imports from it (an
// unset one too, as SvelteKit gives it), read from the environment when the module is loaded.
const envNames = new Set<string>();
for await (const file of new Bun.Glob('src/**/*.ts').scan(NUBE)) {
	const text = await Bun.file(path.join(NUBE, file)).text();
	for (const m of text.matchAll(/import\s*\{([^}]+)\}\s*from\s*'\$app\/env\/private'/g))
		for (const name of m[1]!.split(',')) if (name.trim()) envNames.add(name.trim());
}
Bun.plugin({
	name: 'sveltekit-env',
	setup(build) {
		build.module('$app/env/private', () => ({
			exports: Object.fromEntries([...envNames].map((n) => [n, process.env[n]])),
			loader: 'object'
		}));
		// Only inside a request (auth.ts): there is none here.
		build.module('$app/server', () => ({
			exports: {
				getRequestEvent: () => {
					throw new Error('Sin petición: es una eval');
				}
			},
			loader: 'object'
		}));
	}
});

const key = process.env.OPENROUTER_API_KEY;
if (!key) {
	console.error('Falta OPENROUTER_API_KEY: OPENROUTER_API_KEY=sk-or-… bun scripts/evals/voz.ts');
	process.exit(1);
}
const option = (name: string) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const model = option('modelo');
const times = Math.max(1, Number(option('veces') ?? 1) || 1);
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const cases = only.length
	? CASES.filter((c) => only.some((w) => c.name.toLowerCase().includes(w.toLowerCase())))
	: CASES;

const seilide = await startSeilide({ aiKey: key, browser: false }).catch((e) => {
	console.error(e);
	process.exit(1);
});

/** What it chose, short: «set_alarm {time: "12:00", label: "llamar al restaurante"}». */
const shown = (calls: { name: string; args: unknown }[]) =>
	calls
		.map((c) => {
			const args = typeof c.args === 'object' && c.args ? Object.entries(c.args) : [];
			const text = args
				.filter(([k]) => k !== 'answer_language')
				.map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
				.join(', ');
			return text ? `${c.name} {${text.length > 140 ? `${text.slice(0, 140)}…` : text}}` : c.name;
		})
		.join(' + ');

try {
	// The app's own code, in this process, on the throwaway Seilide's database and secret.
	// Not its NODE_TLS_REJECT_UNAUTHORIZED (only for the pretend house's certificate): this process
	// sends the key to OpenRouter, checked.
	const { NODE_TLS_REJECT_UNAUTHORIZED: _, ...env } = seilide.env;
	Object.assign(process.env, env);
	const { houseKitchen, kitchenOf } = await import('../../src/lib/server/fridge.ts');
	const { decideVoiceOrder } = await import('../../src/lib/server/voice/command.ts');
	const { setVoiceModel } = await import('../../src/lib/server/voice/settings.ts');
	const where = await import('../../src/lib/server/voice/where-said.ts');
	const house = await import('../../src/lib/server/voice/without-house.ts');
	const { parseVoiceRequest } = await import('comun/voice.ts');

	const owner = postgres(OWNER_DB, { max: 1, onnotice: () => {} });
	const [ana] = await owner`
		select m.user_id, m.family_id from family_member m join auth."user" u on u.id = m.user_id
		where u.email = ${EMAIL}`;
	await owner.end();
	const familyId = ana!.family_id as string;
	const anaKitchen = await kitchenOf(ana!.user_id as string);
	if (model) await setVoiceModel(anaKitchen, model, null);
	const bedroom = { id: 'evals-dormitorio', familyId, name: 'Dormitorio' };

	/** Asked as its route asks it: a satellite's, or Hablar's without a house. */
	function decide(c: VoiceCase) {
		const request = parseVoiceRequest({ text: c.said, history: c.before ?? [] });
		if (!request) throw new Error(`«${c.said}» no es una orden válida`);
		if (c.where === 'satelite')
			return decideVoiceOrder(
				houseKitchen(familyId),
				house.satelliteOrder(request, bedroom, []),
				where.SATELLITE_NOT_HERE,
				house.SATELLITE_WITHOUT_HOUSE,
				true,
				false
			);
		return decideVoiceOrder(
			anaKitchen,
			{ ...house.orderWithoutHouse(request, 'Ana'), satellite: null },
			where.CLOUD_NOT_HERE,
			[where.AWAY_WITHOUT_HOUSE, house.NO_HOUSE].join(' '),
			true,
			false
		);
	}

	/** What is wrong with what it chose, or nothing. */
	function judge(c: VoiceCase, d: Awaited<ReturnType<typeof decideVoiceOrder>>) {
		const names = d.calls.map((x) => x.name);
		const problems: string[] = [];
		for (const name of c.calls)
			if (!names.includes(name))
				problems.push(
					d.offered.includes(name)
						? `no llamó a ${name}`
						: `no llamó a ${name} (ni se le ofreció ahí)`
				);
		for (const name of c.never ?? [])
			if (names.includes(name)) problems.push(`llamó a ${name}, y no debía`);
		if (!problems.length) {
			const more = c.check?.(d.calls);
			if (more) problems.push(more);
		}
		return problems;
	}

	let usedModel = '';
	let passed = 0;
	let runs = 0;
	let ms = 0;
	const failed: string[] = [];
	console.log(`\n· ${cases.length} casos${times > 1 ? `, ${times} veces cada uno` : ''}\n`);
	for (const c of cases) {
		let good = 0;
		const lines: string[] = [];
		for (let i = 0; i < times; i++) {
			runs++;
			try {
				const d = await decide(c);
				usedModel ||= d.model;
				ms += d.ms;
				const problems = judge(c, d);
				if (!problems.length) good++;
				lines.push(
					`${problems.length ? '✗' : '✓'} ${shown(d.calls) || `texto «${(d.text ?? '').slice(0, 160)}»`} (${d.ms} ms)${problems.length ? `\n      ${problems.join('; ')}` : ''}`
				);
			} catch (error) {
				lines.push(`✗ ${error instanceof Error ? error.message : String(error)}`);
			}
		}
		passed += good;
		const mark = good === times ? '✓' : good ? '~' : '✗';
		console.log(
			`${mark} ${c.name} (${c.where}): «${c.said}»${times > 1 ? ` ${good}/${times}` : ''}`
		);
		for (const line of lines) console.log(`    ${line}`);
		if (good < times) failed.push(c.name);
	}
	console.log(
		`\n${passed}/${runs} bien con ${usedModel || model || 'el modelo de la voz'}, ${runs ? Math.round(ms / runs) : 0} ms de media.`
	);
	if (failed.length) {
		console.log(`Fallaron: ${failed.join(', ')}`);
		process.exitCode = 1;
	}
} catch (error) {
	console.error(error);
	seilide.fail();
	process.exitCode = 1;
} finally {
	await seilide.stop();
	// The app's own timers and connections, opened in this process, end with it.
	process.exit();
}
