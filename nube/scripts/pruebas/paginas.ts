/**
 * Every page of Seilide opened in a browser, as the family's admin and then as one of its children
 * (a «peque»), with the example family's data (scripts/lib/throwaway-seilide.ts, and moreData
 * below): fails on a page that answers 5xx, on a link the app shows that leads nowhere (404), on an
 * exception or an error in the console, on a request of ours that fails, and on a page that does
 * not load (vigilar.ts). It starts from the pages without parameters and follows the links it
 * finds, so the ones with an id (/recetas/[id]) are opened with real ones; each route once per
 * person. At the end, the pages closed to each, those left out on purpose and those never reached.
 *
 *   bun scripts/pruebas/paginas.ts             (from nube/; builds the app if there is no build/)
 *   bun scripts/pruebas/paginas.ts --build     (builds it again first)
 *   bun scripts/pruebas/paginas.ts /gastos /musica   (only routes under those)
 *
 * Needs Docker, openssl and Chromium (CHROMIUM, /usr/bin/chromium without it).
 */
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import { APP, EMAIL, NUBE, OWNER_DB, PASSWORD, startSeilide } from '../lib/throwaway-seilide.ts';
import { PENDING } from '../../src/lib/nav.ts';
import { watchedTab } from './vigilar.ts';

/** src/params.ts's matchers, as there: a link to /logout is not a «pendiente» section. */
const MATCHERS: Record<string, (param: string) => boolean> = {
	pendiente: (param) => PENDING.includes(param)
};

/**
 * Routes never opened, and why: what they need is not in a throwaway Seilide. Told at the end.
 */
const LEFT_OUT: Record<string, string> = {
	'/(video)/watch/[id]': 'un episodio de verdad (el vídeo de la casa)',
	'/juegos/[system]/[file]/jugar': 'una ROM de verdad y el emulador',
	'/juegos/aqui/[system]/[file]': 'un juego llevado sin conexión (en el navegador)'
};

/** A route of src/routes, as SvelteKit matches it: each `[x=matcher]`, its group in `regex`. */
type Route = {
	id: string;
	regex: RegExp;
	matchers: (string | null)[];
	params: boolean;
	weight: number;
};

/** Every page: each `+page.svelte`, its route id («/recetas/[id]») and how to match a path. */
async function pageRoutes(): Promise<Route[]> {
	const root = path.join(NUBE, 'src/routes');
	const files = await readdir(root, { recursive: true });
	return files
		.filter((f) => path.basename(f) === '+page.svelte')
		.map((f) => {
			const dir = path.dirname(f);
			const id = dir === '.' ? '/' : `/${dir.split(path.sep).join('/')}`;
			const segments = id.split('/').filter((s) => s && !/^\(.+\)$/.test(s));
			const matchers: (string | null)[] = [];
			const pattern = segments
				.map((s) => {
					if (/^\[\.\.\.\w+\]$/.test(s)) return '(?:/.+)?';
					const escaped = s.replace(/[.]/g, '\\.');
					return `/${escaped.replace(/\[\w+(?:=(\w+))?\]/g, (_, matcher?: string) => {
						matchers.push(matcher ?? null);
						return '([^/]+)';
					})}`;
				})
				.join('');
			for (const m of matchers)
				if (m && !MATCHERS[m]) throw new Error(`Falta el matcher «${m}» de src/params.ts`);
			return {
				id,
				regex: new RegExp(`^${pattern || '/'}$`),
				matchers,
				params: id.includes('['),
				// The most fixed segments win, as SvelteKit's own order: /musica/listas over /musica/[id].
				weight: segments.filter((s) => !s.includes('[')).length * 10 - (id.includes('...') ? 5 : 0)
			};
		});
}

const routes = await pageRoutes();
const fits = (r: Route, pathname: string) => {
	const m = r.regex.exec(pathname);
	return !!m && r.matchers.every((name, i) => !name || MATCHERS[name]!(m[i + 1]!));
};
const routeOf = (pathname: string) =>
	routes.filter((r) => fits(r, pathname)).sort((a, b) => b.weight - a.weight)[0] ?? null;

const only = process.argv.slice(2).filter((a) => a.startsWith('/'));
const wanted = (id: string) => !only.length || only.some((p) => id === p || id.startsWith(`${p}/`));

/** Routes opened by anyone, for those never reached. */
const seen = new Set<string>();
const failures: { who: string; url: string; from: string | null; problems: string[] }[] = [];
let opened = 0;

/**
 * Every page `who` reaches, with that session: from those without parameters, then where their
 * links lead. Returns those without parameters that answered 4xx: not theirs to see with these data.
 */
async function sweep(who: string, cookie: string) {
	const queue: { url: string; from: string | null }[] = routes
		.filter((r) => !r.params && wanted(r.id))
		.map((r) => ({ url: APP + r.id.replace(/\/\([^)]+\)/g, ''), from: null }));
	const mine = new Set(queue.map((q) => routeOf(new URL(q.url).pathname)!.id));
	const closed: string[] = [];
	console.log(`\n· ${who}: ${queue.length} páginas para empezar\n`);
	while (queue.length) {
		const { url, from } = queue.shift()!;
		const watched = await watchedTab(seilide, cookie);
		const started = performance.now();
		const { status, current } = await watched.visit(url);
		opened++;
		const problems: string[] = [];
		if (status === null) problems.push('sin respuesta');
		else if (status >= 500) problems.push(`respondió ${status}`);
		else if (status >= 400 && from) problems.push(`enlace roto: respondió ${status}`);
		else if (status >= 400) closed.push(`${url.slice(APP.length)} (${status})`);

		// Where it leads: same-origin links to a page not opened yet.
		for (const href of await watched.links()) {
			const link = new URL(href);
			if (link.origin !== APP) continue;
			const route = routeOf(link.pathname);
			if (!route || mine.has(route.id) || !wanted(route.id) || LEFT_OUT[route.id]) continue;
			mine.add(route.id);
			link.hash = '';
			queue.push({ url: link.href, from: url });
		}
		const real = [...problems, ...watched.problems()];
		await watched.done();

		const took = ((performance.now() - started) / 1000).toFixed(1);
		const landed = current.startsWith(APP) ? current.slice(APP.length) : current;
		const where = url.slice(APP.length) + (current === url ? '' : ` → ${landed}`);
		if (real.length) {
			failures.push({ who, url: where, from: from && from.slice(APP.length), problems: real });
			console.log(`✗ ${where} (${status ?? '—'}, ${took} s)`);
			for (const p of real) console.log(`    ${p}`);
		} else console.log(`✓ ${where} (${status}, ${took} s)`);
	}
	for (const id of mine) seen.add(id);
	return closed;
}

/**
 * Lucía, a child of the family (datos.ts), as a «peque» (#303): Ana gives her an account in
 * Ajustes and, entering again on another device, hands her phone over to her (/pasar), as a
 * family does. Her session, as a cookie.
 */
async function kidSession(owner: postgres.Sql) {
	const [row] = await owner`
		select p.id as person, m.user_id as ana from family_person p
		join family_member m on m.family_id = p.family_id
		join auth."user" u on u.id = m.user_id
		where p.name = 'Lucía' and u.email = ${EMAIL}`;
	if (!row) throw new Error('Sin Lucía en la familia de ejemplo');
	await seilide.post('/ajustes?/giveKidAccount', { id: String(row.person), guardian: row.ana });
	const [kid] = await owner`select user_id from family_person where id = ${row.person}`;
	const again = seilide.sessionOf(
		await seilide.post('/login?/signIn', { email: EMAIL, password: PASSWORD }, '')
	);
	if (!again) throw new Error('Ana no pudo entrar otra vez');
	const handed = seilide.sessionOf(
		await seilide.post('/pasar', { kidId: kid!.user_id, permit: 'today' }, again)
	);
	if (!handed) throw new Error('Sin sesión de peque al pasarle el teléfono');
	return { cookie: handed, id: kid!.user_id as string };
}

/**
 * What the example family lacks for some pages with an id: a report from Preguntar, a podcast with
 * an episode (its audio never asked), and Lucía's homework from «El bosque de Tula» (the pretend
 * house's), one to do and one done. Invented, as datos.ts; written as the database's owner.
 */
async function moreData(owner: postgres.Sql, kidId: string) {
	const [ana] = await owner`
		select m.user_id, m.family_id from family_member m join auth."user" u on u.id = m.user_id
		where u.email = ${EMAIL}`;
	const family = ana!.family_id as string;
	const day = new Date().toISOString().slice(0, 10);
	const piece = {
		text: 'Una semana tranquila: pocos gastos y mucho paseo.',
		kind: null,
		block: null,
		empty: null
	};
	await owner`
		insert into report (family_id, user_id, title, from_day, to_day, pieces)
		values (${family}, ${ana!.user_id}, 'Esta semana', ${day}, ${day}, ${owner.json([piece])})`;
	const [cast] = await owner`
		insert into podcast (family_id, feed_url, title, author, description)
		values (${family}, 'https://podcast.ejemplo.invalid/feed.xml', 'Cuentos de la tarde',
			'Radio Ejemplo', 'Un cuento cada semana.')
		returning id`;
	await owner`
		insert into podcast_episode (family_id, podcast_id, guid, title, audio_url, duration_sec, published_at)
		values (${family}, ${cast!.id}, 'cuento-1', 'El faro y la gaviota',
			'https://podcast.ejemplo.invalid/cuento-1.mp3', 900, now())`;
	await owner`
		insert into podcast_subscription (family_id, user_id, podcast_id)
		values (${family}, ${ana!.user_id}, ${cast!.id})`;
	const exercises = [
		{
			kind: 'choice',
			question: '¿Qué encuentra Tula al principio?',
			options: ['Una bellota', 'Una piedra', 'Una hoja'],
			answer: 0,
			hint: 'Era pequeña y se come.',
			expected: null,
			episodeId: 101,
			at: 30
		},
		{
			kind: 'open',
			question: '¿Qué harías tú con la bellota?',
			options: [],
			answer: null,
			hint: null,
			expected: 'Plantarla, guardarla o dársela a una ardilla.',
			episodeId: 101,
			at: null
		}
	];
	const rules = { tries: 2, hints: true, showAnswer: true };
	for (const [title, status, steps] of [
		['La bellota', 'assigned', []],
		[
			'El río',
			'done',
			[
				{ answer: 0, tries: 1, done: true },
				{ answer: 'La plantaría en el jardín', tries: 1, done: true }
			]
		]
	] as const)
		await owner`
			insert into homework (family_id, kid_id, created_by, status, title, band, episode_ids,
				episode_names, exercises, rules, steps, assigned_at, done_at)
			values (${family}, ${kidId}, ${ana!.user_id}, ${status}, ${title}, 'primaria-1',
				${owner.json([101])}, ${owner.json({ 101: 'La bellota' })}, ${owner.json(exercises)},
				${owner.json(rules)}, ${owner.json(steps as unknown as postgres.JSONValue)}, now(),
				${status === 'done' ? new Date() : null})`;
}

const seilide = await startSeilide({ build: process.argv.includes('--build'), admin: true }).catch(
	(e) => {
		console.error(e);
		process.exit(1);
	}
);

try {
	const owner = postgres(OWNER_DB, { max: 1, onnotice: () => {} });
	// Oración on (off by default), so that its pages are opened too.
	await owner`
		insert into family_settings (family_id, prayer_mode) select id, true from family
		on conflict (family_id) do update set prayer_mode = true`;
	// Lucía a «peque» first: Ana then has someone to hand her phone to (/pasar), and homework.
	const kid = await kidSession(owner);
	await moreData(owner, kid.id);
	await owner.end();
	const closedAna = await sweep('Ana', seilide.session);
	const closedKid = await sweep('Lucía (peque)', kid.cookie);

	const missed = routes
		.filter((r) => wanted(r.id) && !seen.has(r.id) && !LEFT_OUT[r.id])
		.map((r) => r.id);
	console.log(`\n${opened} páginas abiertas, ${failures.length} con problemas.`);
	if (closedAna.length)
		console.log(`Cerradas para Ana con estos datos:\n  ${closedAna.join('\n  ')}`);
	if (closedKid.length) console.log(`Cerradas para Lucía:\n  ${closedKid.join('\n  ')}`);
	if (missed.length)
		console.log(
			`Sin abrir (ningún enlace llevó a ellas con estos datos):\n  ${missed.sort().join('\n  ')}`
		);
	console.log(
		`Dejadas fuera a propósito:\n${Object.entries(LEFT_OUT)
			.map(([id, why]) => `  ${id}: necesita ${why}`)
			.join('\n')}`
	);
	const serverErrors = (await seilide.errors()).trim();
	if (serverErrors) console.log(`\nSeilide escribió en su salida de errores:\n${serverErrors}`);
	if (failures.length) {
		console.log('\nFallaron:');
		for (const f of failures)
			console.log(
				`  ${f.who} · ${f.url}${f.from ? ` (enlazada desde ${f.from})` : ''}: ${f.problems[0]}`
			);
		seilide.fail();
		process.exitCode = 1;
	}
} catch (error) {
	console.error(error);
	seilide.fail();
	process.exitCode = 1;
} finally {
	await seilide.stop();
}
