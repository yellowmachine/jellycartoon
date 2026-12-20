import { afterEach, describe, expect, mock, test } from 'bun:test';
import { inside, parseCap, shownEntries } from './weather-warnings.ts';

// As AEMET writes them (trimmed from the feed and a CAP of 2026-12-20).
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>AEMET - Avisos de fenómenos meteorológicos adversos - España</title>
  <entry>
    <title>Aviso. Nivel naranja. Costeros. Litoral occidental asturiano</title>
    <link href="https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/cap/A.xml"/>
  </entry>
  <entry>
    <title>Aviso. Nivel amarillo. Nevadas. Pirineo navarro</title>
    <link href="https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/cap/B.xml"/>
  </entry>
  <entry>
    <title>Aviso. Nivel rojo. Lluvias. Campo de Cartagena y Mazarrón</title>
    <link href="https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/cap/C.xml"/>
  </entry>
</feed>`;

function cap(level: string, polygon = '37.5,-1.2 37.8,-1.2 37.8,-0.8 37.5,-0.8 37.5,-1.2') {
	return `<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns = "urn:oasis:names:tc:emergency:cap:1.2">
  <info>
    <language>es-ES</language>
    <event>Aviso de lluvias de nivel ${level}</event>
    <eventCode><valueName>AEMET-Meteoalerta fenomeno</valueName><value>PR;Lluvias</value></eventCode>
    <onset>2026-12-20T14:00:00+01:00</onset>
    <expires>2026-12-20T23:59:59+01:00</expires>
    <headline>Aviso de lluvias de nivel ${level}. Campo de Cartagena y Mazarrón</headline>
    <description>Precipitación acumulada en una hora: 30 mm.</description>
    <instruction>Esté atento.</instruction>
    <parameter><valueName>AEMET-Meteoalerta nivel</valueName><value>${level}</value></parameter>
    <parameter><valueName>AEMET-Meteoalerta probabilidad</valueName><value>40%-70%</value></parameter>
    <area>
      <areaDesc>Campo de Cartagena y Mazarrón</areaDesc>
      <polygon>${polygon}</polygon>
      <geocode><valueName>AEMET-Meteoalerta zona</valueName><value>773003</value></geocode>
    </area>
  </info>
  <info>
    <language>en-GB</language>
    <headline>Orange rainfall warning</headline>
    <parameter><valueName>AEMET-Meteoalerta nivel</valueName><value>${level}</value></parameter>
  </info>
</alert>`;
}

describe('avisos de AEMET', () => {
	test('del feed, solo los naranja y rojo', () => {
		expect(shownEntries(FEED)).toEqual([
			'https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/cap/A.xml',
			'https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/cap/C.xml'
		]);
	});

	test('un CAP naranja, en castellano', () => {
		const w = parseCap(cap('naranja'))!;
		expect(w.level).toBe('naranja');
		expect(w.phenomenon).toBe('Lluvias');
		expect(w.zone).toBe('Campo de Cartagena y Mazarrón');
		expect(w.key).toBe('773003:naranja:PR');
		expect(w.headline).toContain('nivel naranja');
		expect(w.onset).toBe(Date.parse('2026-12-20T13:00:00Z'));
		expect(w.polygons[0]).toHaveLength(5);
	});

	test('un CAP amarillo o sin polígono, nada', () => {
		expect(parseCap(cap('amarillo'))).toBeNull();
		expect(parseCap(cap('rojo', ''))).toBeNull();
	});

	test('dentro o fuera del polígono', () => {
		const ring = parseCap(cap('rojo'))!.polygons[0];
		expect(inside(37.6, -1.0, ring)).toBe(true); // Cartagena, más o menos
		expect(inside(37.98, -1.13, ring)).toBe(false); // Murcia
	});
});

describe('warningsAt', () => {
	afterEach(() => mock.restore());

	test('los de la casa, sin terminar, una vez por zona y nivel', async () => {
		const realFetch = globalThis.fetch;
		const future = new Date(Date.now() + 3600_000).toISOString();
		const past = new Date(Date.now() - 3600_000).toISOString();
		const files: Record<string, string> = {
			'A.xml': cap('naranja', '43,-7 44,-7 44,-6 43,-6'), // Asturias: fuera
			'C.xml': cap('rojo').replace(/<expires>[^<]*/, `<expires>${future}`),
			'D.xml': cap('rojo').replace(/<expires>[^<]*/, `<expires>${past}`)
		};
		const feed = FEED.replace(
			'</feed>',
			`<entry><title>Aviso. Nivel rojo. Lluvias. Otra</title><link href="https://x/D.xml"/></entry></feed>`
		);
		globalThis.fetch = mock(async (url: string | URL | Request) => {
			const u = String(url);
			if (u.includes('CAP_AFAE')) return new Response(feed);
			return new Response(files[u.split('/').pop()!] ?? '', {
				status: files[u.split('/').pop()!] ? 200 : 404
			});
		}) as unknown as typeof fetch;
		try {
			const { warningsAt } = await import('./weather-warnings.ts');
			const here = await warningsAt(37.6, -1.0);
			expect(here.map((w) => [w.level, w.zone])).toEqual([
				['rojo', 'Campo de Cartagena y Mazarrón']
			]);
			expect('polygons' in here[0]).toBe(false);
		} finally {
			globalThis.fetch = realFetch;
		}
	});
});
