/**
 * What a family does most, done in a browser as a person does it (scripts/lib/throwaway-seilide.ts,
 * as Ana, on a phone): the form filled in by touching and writing, saved, and the page opened again
 * to see it is there. Fails if it is not, if a step finds nothing to touch, or on an exception, an
 * error in the console or a request of ours that fails on the way (vigilar.ts).
 *
 *   bun scripts/pruebas/recorridos.ts             (from nube/; builds the app if there is no build/)
 *   bun scripts/pruebas/recorridos.ts --build     (builds it again first)
 *   bun scripts/pruebas/recorridos.ts alarma      (only those named)
 *
 * Needs Docker, openssl and Chromium (CHROMIUM, /usr/bin/chromium without it).
 */
import { APP, startSeilide } from '../lib/throwaway-seilide.ts';
import { fakeShelly } from './shelly-falso.ts';
import { watchedTab } from './vigilar.ts';

type Seilide = Awaited<ReturnType<typeof startSeilide>>;

/** For the receipts' queue: waiting for something, the shop in the form, and a receipt as read. */
const QUEUE = `const until = async (ok, what) => {
		for (let i = 0; i < 50; i++) {
			if (ok()) return;
			await settle();
		}
		throw new Error('No llega: ' + what);
	};
	const store = () => document.querySelector('input[placeholder="Mercadona"]')?.value;
	// The family's day, as the app: past midnight at home, UTC's is still the day before.
	const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
	const read = (store, total, n) => ({
		date: day, store, category: 'Otros', total, lines: [{ text: 'COSA', quantity: 1, amount: total, tag: 'Otros' }],
		foreign: null, bill: null, readBy: 'openrouter', repeated: null, fixed: null, merge: null,
		fileHash: String(n).repeat(64)
	});`;

/**
 * The family's made-up key put again: OpenRouter refuses it as soon as something is saved, and
 * «📷 Ticket» goes with it.
 */
const withAi = async (seilide: Seilide) => {
	await seilide.post('/ajustes?/saveOpenRouter', { key: `sk-or-v1-de-prueba-${Date.now()}` });
	return { check: () => null, stop: () => {} };
};

/**
 * Each: where it starts, what is done there (`tap`, `type`: vigilar.ts), and what has to be read on
 * that page opened again (or on `then`). `before`, what has to be there first, outside the page;
 * it gives back a last check (a problem, or null) and what to stop afterwards.
 */
const FLOWS: {
	name: string;
	path: string;
	steps: string;
	then?: string;
	reads: string;
	before?: (seilide: Seilide) => Promise<{ check: () => string | null; stop: () => void }>;
}[] = [
	{
		// A photo with three receipts (what the AI reads, made up here): one corrected and left for
		// another, still as corrected on coming back; leaving, asked; two saved, one skipped.
		name: 'tickets',
		path: '/gastos',
		before: withAi,
		steps: `const strip = 'section[aria-label="Tickets por revisar"]';
			${QUEUE}
			const real = window.fetch;
			window.fetch = (url, options) =>
				String(url).endsWith('/gastos/leer')
					? Promise.resolve(Response.json({ tickets: [read('Bar Pepe', 1234, 1), read('Farmacia Sol', 815, 2), read('Bazar', 377, 3)] }))
					: real(url, options).then((res) => {
							// As if a new version had just come out: saving must not load the page again.
							if (!String(url).includes('/save')) return res;
							const headers = new Headers(res.headers);
							headers.set('x-sveltekit-version', 'otra');
							return new Response(res.body, { status: res.status, headers });
						});
			const canvas = document.createElement('canvas');
			canvas.width = 300; canvas.height = 200;
			const c = canvas.getContext('2d');
			c.fillStyle = '#ddd';
			for (const x of [10, 110, 210]) c.fillRect(x, 10, 80, 180);
			const photo = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg'));
			const files = new DataTransfer();
			files.items.add(new File([photo], 'tickets.jpg', { type: 'image/jpeg' }));
			const input = [...document.querySelectorAll('label')].find((l) => l.textContent.includes('📷 Ticket')).querySelector('input');
			input.files = files.files;
			input.dispatchEvent(new Event('change', { bubbles: true }));
			await until(() => store() === 'Bar Pepe', 'el primer ticket');
			await tap('Farmacia Sol', strip + ' button');
			await type('input[placeholder="Mercadona"]', 'Farmacia Luna');
			await tap('Bar Pepe', strip + ' button');
			await until(() => store() === 'Bar Pepe', 'volver al primero');
			await tap('Búsqueda', 'a');
			await tap('Seguir aquí');
			await tap('Guardar y seguir', 'form button');
			await until(() => store() === 'Farmacia Luna', 'el segundo, como se corrigió');
			await settle();
			if (document.body.innerText.includes('Cargando la versión nueva')) throw new Error('Guardar recarga la página');
			await tap('Búsqueda', 'a');
			await tap('Seguir aquí');
			if (document.body.innerText.includes('Cargando la versión nueva')) throw new Error('La versión nueva no espera a los tickets');
			await tap('Guardar y seguir', 'form button');
			await until(() => store() === 'Bazar', 'el tercero');
			await tap('Saltar', 'form button');
			await until(() => !document.querySelector(strip), 'el final de la cola');
			const list = [...document.querySelectorAll('li[id^="gasto-"]')].map((l) => l.innerText).join(' ');
			if (!list.includes('Bar Pepe') || list.includes('Bazar')) throw new Error('Mal guardados');
			if (document.body.innerText.includes('No es repetido')) throw new Error('Los de una foto, por repetidos');`,
		reads: 'Farmacia Luna'
	},
	{
		// Three photos at once: the first opens while the others are read; the second cannot be, and
		// is filled in by hand; the third comes when the form is already waiting for it.
		name: 'fotos',
		path: '/gastos',
		before: withAi,
		steps: `${QUEUE}
			const real = window.fetch;
			const answers = [[300, read('Bar Uno', 1111, 4)], [1500, null], [4000, read('Bar Tres', 3333, 6)]];
			window.fetch = async (url, options) => {
				if (!String(url).endsWith('/gastos/leer')) return real(url, options);
				const [ms, ticket] = answers.shift();
				await new Promise((ok) => setTimeout(ok, ms));
				return ticket ? Response.json({ tickets: [ticket] }) : Response.json({ message: 'Foto borrosa' }, { status: 502 });
			};
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 100;
			const photo = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg'));
			const files = new DataTransfer();
			for (const n of [1, 2, 3]) files.items.add(new File([photo], n + '.jpg', { type: 'image/jpeg' }));
			const input = document.querySelector('input[type="file"][multiple]');
			input.files = files.files;
			input.dispatchEvent(new Event('change', { bubbles: true }));
			await until(() => store() === 'Bar Uno', 'la primera foto');
			await tap('Guardar y seguir', 'form button');
			await until(() => document.body.innerText.includes('Foto borrosa'), 'la que no se lee');
			await type('input[placeholder="Mercadona"]', 'Bar Dos');
			await type('input[placeholder="0,00"]', '22,22');
			await tap('Guardar y seguir', 'form button');
			await until(() => store() === 'Bar Tres', 'la tercera');
			await tap('Guardar', 'form button');
			await until(() => !document.querySelector('section[aria-label="Tickets por revisar"]'), 'el final de la cola');
			const list = [...document.querySelectorAll('li[id^="gasto-"]')].map((l) => l.innerText).join(' ');
			for (const bar of ['Bar Uno', 'Bar Dos', 'Bar Tres']) if (!list.includes(bar)) throw new Error('Falta ' + bar);`,
		reads: 'Bar Dos'
	},
	{
		name: 'gasto',
		path: '/gastos',
		steps: `await tap('+ A mano');
			await type('input[placeholder="Mercadona"]', 'Frutería Paqui');
			await type('input[placeholder="0,00"]', '12,40');
			await tap('Guardar', 'form button');`,
		reads: 'Frutería Paqui'
	},
	{
		// A favourite without an amount: its card asks only for it, and «Guardar» saves it.
		name: 'favorito',
		path: '/gastos',
		steps: `await tap('+ A mano');
			await type('input[placeholder="Mercadona"]', 'Churrería Paco');
			await tap('Guardar como favorito');
			await tap('Cancelar');
			await tap('Churrería Paco');
			await type('section[aria-label="Favorito"] input[inputmode="decimal"]', '4,75');
			await tap('Guardar', 'section[aria-label="Favorito"] form button');`,
		reads: '4,75'
	},
	{
		// Dinero's calculator: an amount of the page taken by touching it, without opening its
		// expense; halved on the keypad, undone and done again, and pasted in a new one's total.
		name: 'calculadora',
		path: '/gastos',
		steps: `const press = async (label) => {
				const key = document.querySelector('section[aria-label="Calculadora"] button[aria-label="' + label + '"]');
				if (!key) throw new Error('Sin la tecla «' + label + '»');
				key.click();
				await settle();
			};
			const touch = async (el) => {
				el.scrollIntoView({ block: 'center' });
				await settle();
				const range = document.createRange();
				range.selectNodeContents(el);
				const box = range.getClientRects()[0] ?? el.getBoundingClientRect();
				const at = { bubbles: true, cancelable: true, clientX: box.x + 8, clientY: box.y + box.height / 2 };
				el.dispatchEvent(new PointerEvent('pointerdown', at));
				el.dispatchEvent(new MouseEvent('click', at));
				await settle();
			};
			const lines = () => [...document.querySelectorAll('ol[aria-label="Pila"] li')].map((l) => l.innerText);
			const expect = (ok, what) => { if (!ok) throw new Error(what + ': ' + JSON.stringify(lines())); };
			await tap('+ A mano');
			await type('input[placeholder="Mercadona"]', 'Cena a medias');
			document.querySelector('button[aria-label="Calculadora"]').click();
			await settle();
			const row = document.querySelector('li[id^="gasto-"]');
			await touch(row.querySelector('button > .tabular-nums:last-child'));
			expect(lines().length === 1 && lines()[0].includes(row.dataset.calc), 'no trae el importe');
			expect(row.querySelector('button').ariaExpanded === 'false', 'ha abierto el gasto');
			expect(CSS.highlights.get('calc-marker')?.size === 1, 'sin la marca del rotulador');
			await press('Vaciar la calculadora');
			await press('Deshacer');
			expect(lines().length === 1, 'no deshace');
			await press('Vaciar la calculadora');
			await tap('8', 'section[aria-label="Calculadora"] button');
			await tap('6', 'section[aria-label="Calculadora"] button');
			await press('Meter en la pila');
			await tap('4', 'section[aria-label="Calculadora"] button');
			await press('Dividir');
			expect(lines().length === 1 && lines()[0].includes('21,50 €'), 'mal dividido');
			const total = document.querySelector('input[placeholder="0,00"]');
			await touch(total);
			await tap('Pegar 21,50 €');
			if (total.value !== '21,50') throw new Error('Pegado «' + total.value + '»');
			await tap('Guardar', 'form button');`,
		reads: 'Cena a medias'
	},
	{
		name: 'cita',
		path: '/agenda',
		steps: `await tap('+ Apuntar');
			await type('input[placeholder^="Dentista"]', 'Revisión del pediatra');
			await tap('Guardar', 'section button');`,
		reads: 'Revisión del pediatra'
	},
	{
		name: 'alarma',
		path: '/agenda/alarmas',
		steps: `await tap('Nueva alarma');
			await type('input[type="time"]', '07:45');
			await type('input[placeholder^="Levantarse"]', 'Despertar a Lucía');
			await tap('Poner', 'form button');`,
		reads: 'Despertar a Lucía'
	},
	{
		// A plug added as in Enchufes (its address, with its token, shown once), and a Shelly that
		// connects to it; then switched on from its card.
		name: 'enchufe',
		path: '/enchufes',
		before: async (seilide) => {
			const added = await seilide.post('/enchufes?/add', {
				name: 'Lámpara de prueba',
				kind: 'lampara'
			});
			const token = (await added.text()).match(/\/api\/enchufe\/([\w-]{43})/)?.[1];
			if (!token) throw new Error('Sin la dirección del enchufe nuevo');
			const shelly = await fakeShelly(`${APP.replace('http', 'ws')}/api/enchufe/${token}`);
			// Seilide asks it who it is first.
			await Bun.sleep(1000);
			return {
				check: () => {
					const set = shelly.calls.find((c) => c.method === 'Switch.Set');
					if (!set) return 'el enchufe no recibió la orden (Switch.Set)';
					return shelly.on()
						? null
						: `el enchufe recibió ${JSON.stringify(set.params)} y sigue apagado`;
				},
				stop: shelly.close
			};
		},
		steps: `await tap('Lámpara de prueba', 'form button');`,
		reads: 'Encendido'
	}
];

const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flows = only.length ? FLOWS.filter((f) => only.includes(f.name)) : FLOWS;
const failures: string[] = [];

const seilide = await startSeilide({ build: process.argv.includes('--build') }).catch((e) => {
	console.error(e);
	process.exit(1);
});

try {
	console.log(`\n· ${flows.length} recorridos\n`);
	for (const flow of flows) {
		const watched = await watchedTab(seilide);
		const problems: string[] = [];
		let ready: Awaited<ReturnType<NonNullable<(typeof flow)['before']>>> | null = null;
		try {
			ready = (await flow.before?.(seilide)) ?? null;
			const { status } = await watched.visit(APP + flow.path);
			if (status !== 200) throw new Error(`${flow.path} respondió ${status}`);
			await watched.run(flow.steps);
			await watched.visit(APP + (flow.then ?? flow.path));
			if (!(await watched.text()).includes(flow.reads))
				problems.push(`no se lee «${flow.reads}» al volver a abrir ${flow.then ?? flow.path}`);
			const last = ready?.check();
			if (last) problems.push(last);
		} catch (error) {
			problems.push(error instanceof Error ? error.message : String(error));
		}
		ready?.stop();
		problems.push(...watched.problems());
		await watched.done();
		if (problems.length) {
			failures.push(`${flow.name}: ${problems[0]}`);
			console.log(`✗ ${flow.name}`);
			for (const p of problems) console.log(`    ${p}`);
		} else console.log(`✓ ${flow.name}`);
	}
	console.log(`\n${flows.length} recorridos, ${failures.length} con problemas.`);
	if (failures.length) {
		console.log(`\nFallaron:\n  ${failures.join('\n  ')}`);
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
