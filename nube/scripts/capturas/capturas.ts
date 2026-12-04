/**
 * The app's screenshots for the landing page and the family's guide (#495), made again whenever a
 * screen changes: a throwaway Seilide (compose.yaml, no volumes), an invented family (datos.ts), a
 * pretend house for Música and Carretera (casa-falsa.ts), and a headless Chromium as an installed
 * app on a phone. They land as .webp in static/capturas/ (the landing page) and in
 * ../docs/src/assets/guia/ (the guide). Everything is removed at the end, also on failure.
 *
 *   bun scripts/capturas/capturas.ts            (from nube/; builds the app if there is no build/)
 *   bun scripts/capturas/capturas.ts --build    (builds it again first)
 *   bun scripts/capturas/capturas.ts gastos     (only those named)
 *   bun scripts/capturas/capturas.ts --salida=/tmp/x gastos   (there, not to the site or the guide)
 *   bun scripts/capturas/capturas.ts --salida=/tmp/x --sin-ia gastos   (a family without its AI key)
 *
 * Needs Docker, openssl and Chromium (CHROMIUM, /usr/bin/chromium without it).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NUBE, PHONE, TABLET, APP, startSeilide } from '../lib/throwaway-seilide.ts';

/** Where each goes: the landing page's strip, and the family's guide at docs.seilide.app. */
const PLACES = {
	portada: path.join(NUBE, 'static/capturas'),
	guia: path.join(NUBE, '../docs/src/assets/guia')
};

/**
 * What is shot: its file's name, its page, where it goes, and what is done on the page before (in
 * the page, with `tap` and `type` from STEPS; awaited).
 */
const SHOTS: {
	name: string;
	path: string;
	to: (keyof typeof PLACES)[];
	steps?: string;
	/** On a tablet lying down instead of a phone. */
	tablet?: boolean;
}[] = [
	{ name: 'gastos', path: '/gastos', to: ['portada', 'guia'] },
	// Energía (guia/energia.mdx): what the plugs used, the temperature and the forecast. Not the
	// plugs' own page: the example's plugs are not connected, and it says «Reconectando…».
	{ name: 'energia-consumo', path: '/enchufes/consumo', to: ['guia'] },
	{ name: 'energia-temperatura', path: '/enchufes/temperatura', to: ['guia'] },
	{ name: 'energia-prevision', path: '/enchufes/prevision', to: ['guia'] },
	// Energía → Simulación: its form only with `--salida`; its results in the guide.
	{
		name: 'energia-simulacion',
		path: '/enchufes/simulacion?aparato=capturas-termo&aparato=capturas-lavadora',
		to: [],
		steps: `scrollTo(0, document.querySelector('input[name="aparato"]').closest('fieldset').getBoundingClientRect().top + scrollY - 70);`
	},
	{
		name: 'energia-simulacion-resultados',
		path: '/enchufes/simulacion?aparato=capturas-termo&aparato=capturas-lavadora',
		to: ['guia'],
		steps: `scrollTo(0, document.getElementById('resultados').getBoundingClientRect().top + scrollY - 70); document.querySelector('input[name="nombre"]').value = 'Con Octopus';`
	},
	{
		name: 'energia-simulacion-guardadas',
		path: '/enchufes/simulacion?aparato=capturas-termo&aparato=capturas-lavadora',
		to: []
	},
	// Energía → Previsión → Butano with the stove's hours by its sensor (#677); its Ajustes only with `--salida`.
	{
		name: 'energia-butano',
		path: '/enchufes/prevision',
		to: ['guia'],
		steps: `scrollTo(0, [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('Butano')).getBoundingClientRect().top + scrollY - 70);`
	},
	{
		name: 'energia-butano-ajustes',
		path: '/enchufes/prevision',
		to: [],
		steps: `await tap('Ajustes', 'section button'); scrollTo(0, document.querySelector('select[name="sensor"]').getBoundingClientRect().top + scrollY - 300);`
	},
	{
		name: 'energia-horario-propuesto',
		path: '/enchufes?horario=capturas-termo&dias=0,1,2,3,4,5,6&de=05:00&a=08:00',
		to: []
	},
	{
		name: 'gastos-ticket',
		path: '/gastos',
		to: ['guia'],
		// A receipt being checked, as after its photo is read: its lines, each with what it is.
		steps: `await tap('Supermercado El Sol', 'button[aria-expanded]'); await tap('Corregir');
			scrollTo(0, Math.max(0, document.querySelector('input[placeholder="Mercadona"]').getBoundingClientRect().top + scrollY - 150));`
	},
	{ name: 'agenda', path: '/agenda', to: ['portada', 'guia'] },
	{
		name: 'agenda-apuntar',
		path: '/agenda',
		to: ['guia'],
		steps: `await tap('+ Apuntar'); await type('input[placeholder^="Dentista"]', 'Revisión del pediatra');
			await tap('Pablo', 'button[aria-pressed]'); await tap('1 hora antes');
			scrollTo(0, document.querySelector('input[placeholder^="Dentista"]').getBoundingClientRect().top + scrollY - 110);`
	},
	{ name: 'carretera', path: '/carretera', to: ['portada', 'guia'] },
	{ name: 'carretera-mas', path: '/carretera', to: ['guia'], steps: `await tap('Más');` },
	{ name: 'musica', path: '/musica', to: ['portada', 'guia'] },
	{ name: 'musica-album', path: '/musica/3', to: ['guia'] },
	{ name: 'musica-listas', path: '/musica/listas', to: ['guia'] },
	{ name: 'recetas', path: '/recetas', to: ['guia'] },
	{ name: 'receta', path: '/recetas/1', to: ['guia'] },
	{ name: 'voz', path: '/voz', to: ['guia'] },
	{ name: 'vista', path: '/vista', to: ['guia'], tablet: true },
	{
		name: 'vista-reposo',
		path: '/vista',
		to: ['guia'],
		tablet: true,
		// Three minutes later, untouched: it rests.
		steps: `const real = Date.now; Date.now = () => real() + 180_000; await new Promise((r) => setTimeout(r, 2500));`
	},
	{
		name: 'vista-sonando',
		path: '/vista',
		to: ['guia'],
		tablet: true,
		// An album on, and the Música tab again: «Sonando», big.
		steps: `await tap('Música', 'nav a'); document.querySelector('a[href="/musica/3"]').click();
			await new Promise((r) => setTimeout(r, 1500)); await tap('Reproducir');
			await new Promise((r) => setTimeout(r, 1500)); await tap('Música', 'nav a');
			await new Promise((r) => setTimeout(r, 1500));`
	},
	{ name: 'reglas', path: '/reglas', to: ['guia'] },
	{ name: 'reglas-encargos', path: '/reglas?ver=encargos', to: ['guia'] },
	{ name: 'paseos', path: '/paseos', to: ['guia'] },
	{ name: 'llamadas', path: '/llamadas', to: ['guia'] },
	// Without «Primeros pasos» (hidden as Ana would): the car's card first.
	{ name: 'inicio-coche', path: '/', to: ['guia'], steps: `await tap('Ocultar');` },
	{ name: 'nevera', path: '/nevera', to: ['guia'] },
	// El tiempo: Open-Meteo's real forecast for Madrid, so not in the site nor the guide yet.
	{ name: 'tiempo', path: '/tiempo', to: ['guia'] },
	// Its trips to come, not the car's card on top: its map needs the tiles, not in this copy.
	{
		name: 'viajes',
		path: '/viajes',
		to: ['guia'],
		steps: `scrollTo(0, [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('Próximos viajes')).getBoundingClientRect().top + scrollY - 120);`
	},
	// Notas and Deseos (guia/notas.mdx, guia/deseos.mdx).
	{ name: 'notas', path: '/notas', to: ['guia'] },
	{ name: 'notas-textos', path: '/notas?texto', to: ['guia'] },
	{ name: 'deseos', path: '/deseos', to: ['guia'] },
	// Ajustes, to look at its order (only with `--salida`): each tab, at a group further down.
	{
		name: 'ajustes-para-mi',
		path: '/ajustes',
		to: [],
		steps: `scrollTo(0, [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('Llamadas y mensajes')).getBoundingClientRect().top + scrollY - 260);`
	},
	{ name: 'ajustes-aparato', path: '/ajustes?seccion=aparato', to: [] },
	{
		name: 'ajustes-conexiones',
		path: '/ajustes?seccion=conexiones',
		to: [],
		steps: `scrollTo(0, [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('Vuestra música')).getBoundingClientRect().top + scrollY - 260);`
	},
	{
		name: 'ajustes-cuenta',
		path: '/ajustes?seccion=cuenta',
		to: [],
		steps: `scrollTo(0, document.getElementById('sesiones').getBoundingClientRect().top + scrollY - 260);`
	},
	{
		name: 'nevera-lista',
		path: '/nevera',
		to: ['guia'],
		// The list, whole, with what was bought ticked off and its button to clear it.
		steps: `scrollTo(0, [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('Lista de la compra')).getBoundingClientRect().top + scrollY - 120);`
	}
];

/** For a shot's steps: touch what shows that text (inside `within`, if given), and write in a field. */
const STEPS = `
const settle = () => new Promise((ok) => setTimeout(ok, 400));
window.tap = async (text, within = 'button, a, [role="button"]') => {
	const found = [...document.querySelectorAll(within)].find((el) => el.textContent.trim().includes(text));
	if (!found) throw new Error('No encuentro «' + text + '»');
	found.click();
	await settle();
};
window.type = async (selector, value) => {
	const field = document.querySelector(selector);
	if (!field) throw new Error('No encuentro ' + selector);
	field.value = value;
	field.dispatchEvent(new Event('input', { bubbles: true }));
	field.blur();
	await settle();
};`;

const out = process.argv.find((a) => a.startsWith('--salida='))?.slice('--salida='.length) ?? null;
/** A family without its OpenRouter key (ConIa.svelte): only to look at, never for the site. */
const noAi = process.argv.includes('--sin-ia');
if (noAi && !out) throw new Error('--sin-ia solo con --salida: no son las capturas de la web');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const shots = only.length ? SHOTS.filter((s) => only.includes(s.name)) : SHOTS;

const seilide = await startSeilide({ build: process.argv.includes('--build'), noAi }).catch((e) => {
	console.error(e);
	process.exit(1);
});
try {
	for (const dir of Object.values(PLACES)) await mkdir(dir, { recursive: true });
	for (const shot of shots) {
		const tab = await seilide.openTab(shot.tablet ? TABLET : PHONE);
		const loaded = tab.once('Page.loadEventFired');
		await tab.send('Page.navigate', { url: APP + shot.path });
		await loaded;
		// The covers, the streamed catalog, the fonts.
		await Bun.sleep(2500);
		if (shot.steps) {
			const done = await tab.send<{ exceptionDetails?: { exception?: { description?: string } } }>(
				'Runtime.evaluate',
				{ expression: `(async () => { ${STEPS}\n${shot.steps}\n})()`, awaitPromise: true }
			);
			if (done.exceptionDetails)
				throw new Error(`${shot.name}: ${done.exceptionDetails.exception?.description}`);
			await Bun.sleep(1200);
		}
		const { data } = await tab.send<{ data: string }>('Page.captureScreenshot', {
			format: 'webp',
			quality: 82
		});
		// `--salida=<dir>`: only there, to look at them, without touching the landing page's nor the guide's.
		if (out) {
			await writeFile(path.join(out, `${shot.name}.webp`), Buffer.from(data, 'base64'));
			console.log(`  ✓ ${path.join(out, shot.name)}.webp`);
		}
		for (const place of out ? [] : shot.to) {
			await writeFile(path.join(PLACES[place], `${shot.name}.webp`), Buffer.from(data, 'base64'));
			console.log(`  ✓ ${path.relative(path.join(NUBE, '..'), PLACES[place])}/${shot.name}.webp`);
		}
		await tab.done();
	}
} catch (error) {
	console.error(error);
	seilide.fail();
	process.exitCode = 1;
} finally {
	await seilide.stop();
}
