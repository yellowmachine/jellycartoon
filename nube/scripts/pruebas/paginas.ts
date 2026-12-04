/**
 * Every page of Seilide opened in a browser, as the family's admin with the example family's data
 * (scripts/lib/throwaway-seilide.ts): fails on a page that answers 5xx, on a link the app shows
 * that leads nowhere (404), on an exception or an error in the console, and on a page that does not
 * load. It starts from the pages without parameters and follows the links it finds, so the ones
 * with an id (/recetas/[id]) are opened with real ones; each route once. At the end, the routes it
 * never reached, to know what is left out.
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
import { APP, NUBE, OWNER_DB, startSeilide } from '../lib/throwaway-seilide.ts';
import { PENDING } from '../../src/lib/nav.ts';

/** How long a page has to fire its load event, and how long after it it is watched. */
const LOAD_MS = 20_000;
const SETTLE_MS = 1500;

/**
 * What is not a failure, and why: an error that comes from how the run is set up, never from the
 * app. Each with its reason; to be kept short.
 */
const KNOWN: { text: RegExp; why: string }[] = [
	{
		text: /status of 416 .*\/mapa\/espana\.pmtiles/,
		why: 'the map is an empty file here (throwaway-seilide.ts): no tiles to read'
	},
	{
		text: /status of 404 .*\/favicon\.ico\)$/,
		why: "Chromium's own guess now and then: the layout gives its icons (icon.svg, icon-192.png)"
	}
];

/** src/params.ts's matchers, as there: a link to /logout is not a «pendiente» section. */
const MATCHERS: Record<string, (param: string) => boolean> = {
	pendiente: (param) => PENDING.includes(param)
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

/** What is to be opened, and from where it came (null: started from it). */
const queue: { url: string; from: string | null }[] = routes
	.filter((r) => !r.params && wanted(r.id))
	.map((r) => ({ url: APP + r.id.replace(/\/\([^)]+\)/g, ''), from: null }));
const seen = new Set(queue.map((q) => routeOf(new URL(q.url).pathname)!.id));
const failures: { url: string; from: string | null; problems: string[] }[] = [];
/** Pages without parameters that answer 4xx to Ana: not hers to see with this family. */
const closed: string[] = [];
let opened = 0;

const seilide = await startSeilide({ build: process.argv.includes('--build'), admin: true }).catch(
	(e) => {
		console.error(e);
		process.exit(1);
	}
);

try {
	// Oración on (off by default), so that its pages are opened too.
	const owner = postgres(OWNER_DB, { max: 1, onnotice: () => {} });
	await owner`
		insert into family_settings (family_id, prayer_mode) select id, true from family
		on conflict (family_id) do update set prayer_mode = true`;
	await owner.end();
	console.log(`· ${queue.length} páginas para empezar\n`);
	while (queue.length) {
		const { url, from } = queue.shift()!;
		let current = url;
		const problems: string[] = [];
		let status: number | null = null;
		let frame: string | null = null;
		const tab = await seilide.openTab(undefined, ({ method, params: p }) => {
			if (method === 'Network.responseReceived' && p.type === 'Document') {
				// The page's own frame (not an iframe's): its last answer, after any redirect.
				if (p.frameId === frame) {
					status = (p.response as { status: number }).status;
					current = (p.response as { url: string }).url;
				}
			} else if (method === 'Runtime.exceptionThrown') {
				const d = p.exceptionDetails as { text: string; exception?: { description?: string } };
				problems.push(`excepción: ${(d.exception?.description ?? d.text).split('\n')[0]}`);
			} else if (method === 'Runtime.consoleAPICalled' && p.type === 'error') {
				const args = p.args as { value?: unknown; description?: string }[];
				problems.push(
					`consola: ${args.map((a) => String(a.value ?? a.description ?? '')).join(' ')}`
				);
			} else if (method === 'Log.entryAdded') {
				const e = p.entry as { level: string; text: string; url?: string };
				// The page's own answer is judged by its status; others' sites (radio logos), not ours.
				const ours = !e.url || e.url.startsWith(`${APP}/`);
				if (e.level === 'error' && ours && e.url !== current)
					problems.push(`navegador: ${e.text}${e.url ? ` (${e.url})` : ''}`);
			}
		});
		const { frameTree } = await tab.send<{ frameTree: { frame: { id: string } } }>(
			'Page.getFrameTree'
		);
		frame = frameTree.frame.id;
		const started = performance.now();
		const loaded = tab.once('Page.loadEventFired');
		await tab.send('Page.navigate', { url });
		const inTime = await Promise.race([
			loaded.then(() => true),
			Bun.sleep(LOAD_MS).then(() => false)
		]);
		if (!inTime) problems.push(`no terminó de cargar en ${LOAD_MS / 1000} s`);
		await Bun.sleep(SETTLE_MS);
		opened++;

		if (status === null) problems.push('sin respuesta');
		else if (status >= 500) problems.push(`respondió ${status}`);
		else if (status >= 400 && from) problems.push(`enlace roto: respondió ${status}`);
		else if (status >= 400) closed.push(`${url.slice(APP.length)} (${status})`);

		// Where it leads: same-origin links to a page not opened yet.
		const { result } = await tab.send<{ result: { value?: string[] } }>('Runtime.evaluate', {
			expression: `[...document.querySelectorAll('a[href]')].filter((a) => !a.hasAttribute('download')).map((a) => a.href)`,
			returnByValue: true
		});
		for (const href of result.value ?? []) {
			const link = new URL(href);
			if (link.origin !== APP) continue;
			const route = routeOf(link.pathname);
			if (!route || seen.has(route.id) || !wanted(route.id)) continue;
			seen.add(route.id);
			link.hash = '';
			queue.push({ url: link.href, from: url });
		}
		await tab.done();

		const real = problems.filter((p) => !KNOWN.some((k) => k.text.test(p)));
		const took = ((performance.now() - started) / 1000).toFixed(1);
		const where = url.slice(APP.length);
		if (real.length) {
			failures.push({ url: where, from: from && from.slice(APP.length), problems: real });
			console.log(`✗ ${where} (${status ?? '—'}, ${took} s)`);
			for (const p of real) console.log(`    ${p}`);
		} else console.log(`✓ ${where} (${status}, ${took} s)`);
	}

	const missed = routes.filter((r) => wanted(r.id) && !seen.has(r.id)).map((r) => r.id);
	console.log(`\n${opened} páginas abiertas, ${failures.length} con problemas.`);
	if (closed.length) console.log(`Cerradas para Ana con estos datos:\n  ${closed.join('\n  ')}`);
	if (missed.length)
		console.log(
			`Sin abrir (ningún enlace llevó a ellas con estos datos):\n  ${missed.sort().join('\n  ')}`
		);
	const serverErrors = (await seilide.errors()).trim();
	if (serverErrors) console.log(`\nSeilide escribió en su salida de errores:\n${serverErrors}`);
	if (failures.length) {
		console.log('\nFallaron:');
		for (const f of failures)
			console.log(`  ${f.url}${f.from ? ` (enlazada desde ${f.from})` : ''}: ${f.problems[0]}`);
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
