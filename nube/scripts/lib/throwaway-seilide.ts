/**
 * A throwaway Seilide with an invented family, and a headless Chromium to look at it: what the
 * screenshots (scripts/capturas/capturas.ts, #495) and the pages' sweep (scripts/pruebas/paginas.ts)
 * both stand on. Postgres and the files in Docker (capturas/compose.yaml, no volumes), the family
 * of capturas/datos.ts, a pretend house for Música and Carretera (capturas/casa-falsa.ts), the app
 * as built (`build/`, made if missing or with `build: true`). `stop()` removes it all; its log is
 * kept, and told, if the run failed.
 *
 * Needs Docker, openssl and Chromium (CHROMIUM, /usr/bin/chromium without it).
 */
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Subprocess } from 'bun';

export const NUBE = path.resolve(import.meta.dir, '../..');
const CAPTURAS = path.join(NUBE, 'scripts/capturas');
const COMPOSE = ['docker', 'compose', '-f', path.join(CAPTURAS, 'compose.yaml')];
const APP_PORT = 3472;
const HOUSE_PORT = 19443;
const CDP_PORT = 9333;
export const APP = `http://127.0.0.1:${APP_PORT}`;
export const OWNER_DB = 'postgres://nube:nube@127.0.0.1:5437/nube';
const APP_DB = 'postgres://nube_app:nube_app@127.0.0.1:5437/nube';
const AUTH_DB = 'postgres://nube_auth:nube_auth@127.0.0.1:5437/nube';
export const EMAIL = 'ana@ejemplo.es';
export const PASSWORD = 'capturas-de-ejemplo-2026';
/** A phone (390 × 844 CSS px), twice as sharp: 780 px wide images. */
export const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
/** A tablet lying down on the wall (the Vista, #525): 1280 × 800 CSS px. */
export const TABLET = { width: 1280, height: 800, deviceScaleFactor: 1.5, mobile: true };

/**
 * Before any page's script: installed (display-mode standalone), in Madrid for Carretera (called
 * back later, as a real GPS: at once loops an $effect), and every request with the headers the
 * app takes its own address from (PROTOCOL_HEADER, HOST_HEADER), sent by CDP below.
 */
const BEFORE = `
(() => {
	const real = window.matchMedia.bind(window);
	window.matchMedia = (q) => q.includes('display-mode: standalone')
		? { matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } }
		: real(q);
	const here = { coords: { latitude: 40.4168, longitude: -3.7038, accuracy: 8, speed: 0, heading: null, altitude: null, altitudeAccuracy: null }, timestamp: Date.now() };
	const geo = {
		getCurrentPosition: (ok) => setTimeout(() => ok({ ...here, timestamp: Date.now() }), 50),
		watchPosition: (ok) => { setTimeout(() => ok({ ...here, timestamp: Date.now() }), 50); return 1; },
		clearWatch() {}
	};
	Object.defineProperty(navigator, 'geolocation', { get: () => geo });
})();`;

const run = async (cmd: string[], env: Record<string, string> = {}) => {
	const proc = Bun.spawn(cmd, {
		cwd: NUBE,
		env: { ...process.env, ...env },
		stdout: 'pipe',
		stderr: 'pipe'
	});
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited
	]);
	if (code !== 0) throw new Error(`${cmd.join(' ')} → ${code}\n${out}${err}`);
	return out;
};

async function waitFor(what: string, check: () => Promise<boolean>, seconds = 60) {
	for (let i = 0; i < seconds * 4; i++) {
		if (await check().catch(() => false)) return;
		await Bun.sleep(250);
	}
	throw new Error(`${what} no arrancó en ${seconds} s`);
}

/** A form action, as the browser would post it, with the session's cookie. */
async function post(url: string, fields: Record<string, string>, cookie = '') {
	const res = await fetch(url, {
		method: 'POST',
		redirect: 'manual',
		headers: {
			origin: APP,
			'x-forwarded-proto': 'http',
			'x-forwarded-host': `127.0.0.1:${APP_PORT}`,
			cookie,
			'content-type': 'application/x-www-form-urlencoded'
		},
		body: new URLSearchParams(fields)
	});
	if (res.status >= 400) throw new Error(`${url} → ${res.status} ${await res.text()}`);
	return res;
}

/** The session cookie a response set («name=value»), if any. */
const sessionOf = (res: Response) =>
	res.headers
		.getSetCookie()
		.map((c) => c.split(';')[0]!)
		.find((c) => c.includes('session_token'));

type Event = { method: string; params: Record<string, unknown> };

/** Chromium's DevTools protocol, one target at a time. */
async function devtools(wsUrl: string) {
	const ws = new WebSocket(wsUrl);
	await new Promise((ok, no) => {
		ws.onopen = ok;
		ws.onerror = no;
	});
	let next = 1;
	const waiting = new Map<number, (msg: { result?: unknown; error?: unknown }) => void>();
	const events: ((msg: Event) => void)[] = [];
	ws.onmessage = (e) => {
		const msg = JSON.parse(String(e.data));
		if (msg.id) waiting.get(msg.id)?.(msg);
		else for (const listen of events) listen(msg);
	};
	const send = <T = Record<string, unknown>>(method: string, params: object = {}) =>
		new Promise<T>((ok, no) => {
			const id = next++;
			waiting.set(id, (msg) =>
				msg.error ? no(new Error(`${method}: ${JSON.stringify(msg.error)}`)) : ok(msg.result as T)
			);
			ws.send(JSON.stringify({ id, method, params }));
		});
	const once = (method: string) =>
		new Promise<void>((ok) => events.push((msg) => msg.method === method && ok()));
	/** Every event, as it comes. */
	const on = (listen: (msg: Event) => void) => events.push(listen);
	return { send, once, on, close: () => ws.close() };
}

export type Tab = Awaited<ReturnType<typeof devtools>>;

/**
 * Starts it all. `noAi`: the family without its OpenRouter key (ConIa.svelte); `aiKey`: a real
 * one instead of the pretend one (the voice's evals); `admin`: Ana runs the service too
 * (ADMIN_EMAIL, /admin); `browser`: false, no Chromium. Throws, having stopped what it started, if
 * anything fails.
 */
export async function startSeilide({
	build = false,
	noAi = false,
	aiKey = '',
	admin = false,
	browser = true
} = {}) {
	const children: Subprocess[] = [];
	const work = await mkdtemp(path.join(tmpdir(), 'seilide-de-prueba-'));
	let failed = false;

	async function stop() {
		for (const child of children) child.kill(9);
		await run([...COMPOSE, 'down', '-v']).catch((e) => console.error(e));
		if (failed) console.error(`Registro de Seilide en ${work}`);
		else await rm(work, { recursive: true, force: true });
	}

	try {
		console.log('· base de datos y ficheros');
		await run([...COMPOSE, 'up', '-d', '--wait']);
		await run(['bun', 'scripts/migrate.ts'], {
			MIGRATE_DATABASE_URL: OWNER_DB,
			DATABASE_URL: APP_DB,
			AUTH_DATABASE_URL: AUTH_DB
		});
		const made = await run(['bun', 'scripts/crear-familia.ts', 'Casa García', EMAIL], {
			MIGRATE_DATABASE_URL: OWNER_DB,
			ORIGIN: APP
		});
		const token = made.match(/\/invitacion\/([\w-]+)/)?.[1];
		if (!token) throw new Error(`Sin invitación: ${made}`);

		console.log('· casa de ejemplo');
		const cert = path.join(work, 'cert.pem');
		const key = path.join(work, 'key.pem');
		await run([
			'openssl',
			'req',
			'-x509',
			'-newkey',
			'rsa:2048',
			'-nodes',
			'-days',
			'1',
			'-subj',
			'/CN=127.0.0.1',
			'-keyout',
			key,
			'-out',
			cert
		]);
		children.push(
			Bun.spawn(['bun', path.join(CAPTURAS, 'casa-falsa.ts'), String(HOUSE_PORT), cert, key], {
				cwd: NUBE,
				stdout: 'inherit',
				stderr: 'inherit'
			})
		);

		if (build || !(await Bun.file(path.join(NUBE, 'build/index.js')).exists())) {
			console.log('· compilando');
			// As the Dockerfile: without them, the build stops at «Analysing routes».
			await run(['bun', 'run', 'build'], {
				DATABASE_URL: 'postgres://build/build',
				AUTH_DATABASE_URL: 'postgres://build/build',
				ORIGIN: 'http://localhost',
				BETTER_AUTH_SECRET: 'build'
			});
		}

		console.log('· Seilide');
		// Told back: what the family's secrets are sealed with, for a script that reads them (evals).
		const secret = randomBytes(32).toString('hex');
		const mapDir = path.join(work, 'mapa');
		await mkdir(mapDir);
		// As in production, where there is one: Carretera's «Ruta» without «Sin mapa». Not drawn on a phone.
		await writeFile(path.join(mapDir, 'espana.pmtiles'), '');
		const log = path.join(work, 'seilide.log');
		const errLog = path.join(work, 'seilide.err.log');
		/** The server's environment: the same for a script that runs the app's code (evals). */
		const env: Record<string, string> = {
			PORT: String(APP_PORT),
			HOST: '127.0.0.1',
			ORIGIN: APP,
			PROTOCOL_HEADER: 'x-forwarded-proto',
			HOST_HEADER: 'x-forwarded-host',
			// As the image's (Dockerfile): the uploads' pieces are 8 MB.
			BODY_SIZE_LIMIT: '16M',
			DATABASE_URL: APP_DB,
			AUTH_DATABASE_URL: AUTH_DB,
			BETTER_AUTH_SECRET: secret,
			S3_ENDPOINT: 'http://127.0.0.1:19002',
			S3_BUCKET: 'nube',
			S3_ACCESS_KEY_ID: 'nube',
			S3_SECRET_ACCESS_KEY: 'nube-desarrollo',
			MAP_DIR: mapDir,
			ROUTE_MAPS_DIR: mapDir,
			...(admin ? { ADMIN_EMAIL: EMAIL } : {}),
			// The pretend house's certificate is made for the run.
			NODE_TLS_REJECT_UNAUTHORIZED: '0'
		};
		children.push(
			Bun.spawn(['bun', 'server.js'], {
				cwd: NUBE,
				env: { ...process.env, ...env },
				stdout: Bun.file(log),
				stderr: Bun.file(errLog)
			})
		);
		await waitFor('Seilide', async () => (await fetch(APP)).status < 500);

		console.log('· cuenta y datos');
		const signed = await post(`${APP}/invitacion/${token}?/signUp`, {
			name: 'Ana',
			password: PASSWORD
		});
		const session = sessionOf(signed);
		if (!session) throw new Error('Sin sesión al crear la cuenta');
		const ana: string = session;
		await run(['bun', path.join(CAPTURAS, 'datos.ts'), OWNER_DB, EMAIL]);
		await post(
			`${APP}/ajustes?/saveHouse`,
			{
				url: `https://127.0.0.1:${HOUSE_PORT}`,
				key: `casita_${randomBytes(16).toString('hex')}`,
				webUrl: ''
			},
			session
		);
		// A key that looks like one (never used: nothing is read), for Gastos' «📷 Ticket» and «📄 Factura».
		if (!noAi)
			await post(
				`${APP}/ajustes?/saveOpenRouter`,
				{ key: aiKey || 'sk-or-v1-capturas-de-ejemplo' },
				session
			);

		if (browser) {
			console.log('· Chromium');
			children.push(
				Bun.spawn(
					[
						process.env.CHROMIUM ?? '/usr/bin/chromium',
						'--headless=new',
						`--remote-debugging-port=${CDP_PORT}`,
						`--user-data-dir=${path.join(work, 'chromium')}`,
						'--ignore-certificate-errors',
						'--no-first-run',
						'--hide-scrollbars',
						'--mute-audio',
						'about:blank'
					],
					{ stdout: 'ignore', stderr: 'ignore' }
				)
			);
			await waitFor(
				'Chromium',
				async () => (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).ok
			);
		}

		/**
		 * A tab of its own, signed in as Ana (or with `cookie`, someone else's session), dark, on this
		 * device, with BEFORE; closed by `done()`. One at a time: the app's open event streams hold
		 * connections (HTTP/1.1 here), and the cookie is the browser's, for every tab.
		 * `listen` is given each event from the start, before anything is opened.
		 */
		async function openTab(device = PHONE, listen?: (msg: Event) => void, cookie = ana) {
			// Its value may end in «=»: only the first one splits.
			const cut = cookie.indexOf('=');
			const [cookieName, cookieValue] = [cookie.slice(0, cut), cookie.slice(cut + 1)];
			const target = await (
				await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' })
			).json();
			const tab = await devtools(target.webSocketDebuggerUrl);
			if (listen) tab.on(listen);
			await tab.send('Page.enable');
			await tab.send('Network.enable');
			await tab.send('Runtime.enable');
			await tab.send('Log.enable');
			await tab.send('Network.setCookie', {
				name: cookieName,
				value: cookieValue,
				url: APP,
				httpOnly: true
			});
			await tab.send('Network.setExtraHTTPHeaders', {
				headers: { 'x-forwarded-proto': 'http', 'x-forwarded-host': `127.0.0.1:${APP_PORT}` }
			});
			await tab.send('Emulation.setDeviceMetricsOverride', device);
			await tab.send('Emulation.setEmulatedMedia', {
				features: [{ name: 'prefers-color-scheme', value: 'dark' }]
			});
			await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: BEFORE });
			const done = async () => {
				tab.close();
				await fetch(`http://127.0.0.1:${CDP_PORT}/json/close/${target.id}`);
			};
			return Object.assign(tab, { done });
		}

		return {
			openTab,
			/** The server's environment (its database as the app's user, its secret…). */
			env,
			/** Ana's session, as a cookie («name=value»). */
			session,
			/** A form action, as the browser posts it; with `cookie`, as whoever it is. */
			post: (where: string, fields: Record<string, string>, cookie = session) =>
				post(APP + where, fields, cookie),
			/** The session cookie a response set, if any. */
			sessionOf,
			/** What Seilide wrote to its error output so far. */
			errors: () => Bun.file(errLog).text(),
			fail: () => (failed = true),
			stop
		};
	} catch (error) {
		failed = true;
		await stop();
		throw error;
	}
}
