/**
 * A tab watched as a person uses it, for the end-to-end checks (paginas.ts, recorridos.ts): each
 * exception, each error in the console, each request of ours that fails, and each page's real
 * status, also of a page without SSR (its load runs in the browser and the page is always 200: its
 * status is in its data, `__data.json`, as an error node).
 */
import { APP, PHONE, type startSeilide } from '../lib/throwaway-seilide.ts';

type Seilide = Awaited<ReturnType<typeof startSeilide>>;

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

/** In the page, for the steps of a check: touch what shows a text, write in a field. */
const STEPS = `
const settle = () => new Promise((ok) => setTimeout(ok, 400));
const tap = async (text, within = 'button, a, [role="button"]') => {
	const found = [...document.querySelectorAll(within)].find((el) => el.textContent.trim().includes(text));
	if (!found) throw new Error('No encuentro «' + text + '»');
	found.click();
	await settle();
};
const type = async (selector, value) => {
	const field = document.querySelector(selector);
	if (!field) throw new Error('No encuentro ' + selector);
	field.value = value;
	field.dispatchEvent(new Event('input', { bubbles: true }));
	field.dispatchEvent(new Event('change', { bubbles: true }));
	await settle();
};`;

type Node = { type?: string; status?: number; error?: { status?: number } } | null;

/** A tab of its own with that session (Ana's without one); `done()` closes it. */
export async function watchedTab(seilide: Seilide, cookie = seilide.session) {
	const problems: string[] = [];
	let status: number | null = null;
	let current = '';
	let frame: string | null = null;
	/** The data's answers of the page being opened. */
	let data: string[] = [];
	const tab = await seilide.openTab(
		PHONE,
		({ method, params: p }) => {
			if (method === 'Network.responseReceived' && p.type === 'Document') {
				// The page's own frame (not an iframe's): its last answer, after any redirect.
				if (p.frameId === frame) {
					status = (p.response as { status: number }).status;
					current = (p.response as { url: string }).url;
				}
			} else if (
				method === 'Network.responseReceived' &&
				p.type === 'Fetch' &&
				(p.response as { url: string }).url.includes('/__data.json')
			) {
				data.push(p.requestId as string);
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
		},
		cookie
	);
	const { frameTree } = await tab.send<{ frameTree: { frame: { id: string } } }>(
		'Page.getFrameTree'
	);
	frame = frameTree.frame.id;

	/** Its load's own status in the data answers since `data` was emptied: the first error. */
	async function dataStatus() {
		for (const requestId of data) {
			const body = await tab
				.send<{ body: string }>('Network.getResponseBody', { requestId })
				.catch(() => null);
			// Streamed promises come in the lines after: the nodes are in the first.
			const first = body?.body.split('\n')[0];
			if (!first) continue;
			const failed = (JSON.parse(first) as { nodes?: Node[] }).nodes?.find(
				(n) => n?.type === 'error'
			);
			if (failed) return failed.status ?? failed.error?.status ?? 500;
		}
		return null;
	}

	return {
		/**
		 * Opens it, waits for it, and a while more. Its status (that of its load, without SSR), where
		 * it ended (after redirects), and whether it loaded in time.
		 */
		async visit(url: string) {
			status = null;
			current = url;
			data = [];
			const loaded = tab.once('Page.loadEventFired');
			await tab.send('Page.navigate', { url });
			const inTime = await Promise.race([
				loaded.then(() => true),
				Bun.sleep(LOAD_MS).then(() => false)
			]);
			if (!inTime) problems.push(`no terminó de cargar en ${LOAD_MS / 1000} s`);
			await Bun.sleep(SETTLE_MS);
			const fromData = await dataStatus();
			if (fromData && (status === null || status < 400)) status = fromData;
			return { status: status as number | null, current };
		},
		/**
		 * Steps in the page, with `tap(text, within?)` and `type(selector, value)`, awaited; then a
		 * while for what they started. Throws with what went wrong.
		 */
		async run(steps: string) {
			const done = await tab.send<{
				exceptionDetails?: { text?: string; exception?: { description?: string } };
			}>('Runtime.evaluate', {
				expression: `(async () => { ${STEPS}\n${steps}\n})()`,
				awaitPromise: true
			});
			if (done.exceptionDetails)
				throw new Error(
					(done.exceptionDetails.exception?.description ?? done.exceptionDetails.text ?? '').split(
						'\n'
					)[0]
				);
			await Bun.sleep(SETTLE_MS);
		},
		/** What the page says, as a person reads it. */
		async text() {
			const { result } = await tab.send<{ result: { value?: string } }>('Runtime.evaluate', {
				expression: 'document.body.innerText',
				returnByValue: true
			});
			return result.value ?? '';
		},
		/** Its links' addresses (not downloads). */
		async links() {
			const { result } = await tab.send<{ result: { value?: string[] } }>('Runtime.evaluate', {
				expression: `[...document.querySelectorAll('a[href]')].filter((a) => !a.hasAttribute('download')).map((a) => a.href)`,
				returnByValue: true
			});
			return result.value ?? [];
		},
		/** What went wrong so far, but what KNOWN says comes from the run itself. */
		problems: () => problems.filter((p) => !KNOWN.some((k) => k.text.test(p))),
		done: () => tab.done()
	};
}
