/**
 * The AI's spending (#193), in the line under the header, at home and in the cloud: OpenRouter's
 * own figures for the key, and the last requests' costs. In dollars.
 */
export interface AiSpend {
	/** OpenRouter's figures for the key: all its life, this month and this week (in UTC). */
	total: number;
	month: number;
	week: number;
	/** The last requests, the newest first. */
	recent: AiCost[];
}

/** What one request to the AI cost. */
export interface AiCost {
	/** What it was for, as the Registro says it: e.g. «Sinopsis de «Tiburón»». */
	label: string;
	cost: number;
	/** ISO. */
	at: string;
}

/** The last requests the line shows. */
export const RECENT_COSTS = 3;

/** «3,42 $». */
export const dollars = (amount: number) =>
	`${amount.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;

/** A request's cost, a fraction of a cent too: «0,0213 $». */
export const cost = (amount: number) =>
	`${amount.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} $`;

/** OpenRouter asked again after this long, while some page shows the line. */
const REFRESH_MS = 10 * 60_000;

/**
 * One key's spending, live, for the pages that show it: OpenRouter's figures (`read`) asked every
 * few minutes while any does; in between, each request's cost (`add`) summed to them as it comes
 * back. `recent` gives the last costs from before it started (home's Registro); `add` keeps them after.
 */
export function spendTracker(source: {
	read: () => Promise<{ total: number; month: number; week: number } | null>;
	recent?: () => Promise<AiCost[]>;
}) {
	let spend: AiSpend | null = null;
	let recent: AiCost[] = [];
	// Those from before, behind any added since.
	const before = (source.recent?.() ?? Promise.resolve([]))
		.catch(() => [])
		.then((last) => void (recent = [...recent, ...last].slice(0, RECENT_COSTS)));
	let askedAt = 0;
	let asking: Promise<void> | null = null;
	let timer: ReturnType<typeof setInterval> | undefined;
	const listeners = new Set<(spend: AiSpend | null) => void>();

	const tell = () => {
		for (const listener of listeners) listener(spend);
	};

	const refresh = () =>
		(asking ??= Promise.all([source.read(), before])
			.then(([figures]) => {
				askedAt = Date.now();
				spend = figures && { ...figures, recent };
				tell();
			})
			.finally(() => (asking = null)));

	return {
		/** A request's cost, at once: what OpenRouter says next replaces the sums. */
		add(label: string, dollars: number, at = new Date()) {
			recent = [{ label, cost: dollars, at: at.toISOString() }, ...recent].slice(0, RECENT_COSTS);
			if (!spend) return;
			spend = {
				total: spend.total + dollars,
				month: spend.month + dollars,
				week: spend.week + dollars,
				recent
			};
			tell();
		},
		/** A page showing the line: told now and on every change. */
		watch(listener: (spend: AiSpend | null) => void) {
			listeners.add(listener);
			if (Date.now() - askedAt > 60_000) void refresh();
			else listener(spend);
			timer ??= setInterval(() => void refresh(), REFRESH_MS);
			return () => {
				listeners.delete(listener);
				if (!listeners.size) {
					clearInterval(timer);
					timer = undefined;
				}
			};
		}
	};
}

/**
 * What kind of request it was, for Gastos → IA: from its label, as each app writes it (their
 * openrouter.ts callers). The first that matches; what none does, «Otros».
 */
const KINDS: [RegExp, string][] = [
	[/^Voz, en internet/, 'Voz: buscar en internet'],
	[/^Voz/, 'Voz'],
	[/^Ajustes/, 'Ajustes: preguntar'],
	[/^Preguntar, en internet/, 'Preguntar: buscar en internet'],
	[/^Preguntar/, 'Preguntar'],
	[/^Mensajes/, 'Mensajes: asistente'],
	[
		/^(Entender una regla|Encajar una regla|Proponer reglas|Regla: pregunta|Regla: decidir|Entender una orden|Orden: pregunta)/,
		'Reglas y encargos'
	],
	[/^Compañía/, 'Compañía'],
	[/^Buenos días/, 'Alarmas: buenos días'],
	[/^Deberes/, 'Deberes'],
	[/^Aprender de/, 'Memoria: aprender'],
	[/^(Compra de|Tachar de la lista)/, 'Lista de la compra'],
	[/^Analizar un deseo/, 'Deseos'],
	[/^Leer la fecha de un envío/, 'Deseos'],
	[/^Leer los pedidos de una tienda/, 'Deseos'],
	[/^Prueba de la clave/, 'Prueba de la clave'],
	[/^Leer la factura de un ingreso/, 'Facturas'],
	[/^Leer un ticket/, 'Tickets'],
	[/^Leer una factura/, 'Facturas'],
	[/^Leer una oferta de luz/, 'Energía: ofertas de luz'],
	[/^Calorías de la compra/, 'Calorías de la compra'],
	[/^Etiquetar líneas/, 'Etiquetas de la compra'],
	[/^Medidas de productos/, 'Búsqueda: precio por litro'],
	[/^(Pasos de|Receta de)/, 'Recetas'],
	[/^Infantil/, 'Preguntas de los peques'],
	[/^Frases para el rótulo/, 'Series: rótulos'],
	[/^Títulos de/, 'Series: títulos de capítulos'],
	[/^Identificar la serie/, 'Series: identificar'],
	[/^Identificar el álbum/, 'Música: álbumes'],
	[/^Locutor del modo DJ/, 'Música: modo DJ'],
	[/^Identificar «/, 'Cine: identificar'],
	[/^Sinopsis de/, 'Cine: sinopsis'],
	[/^Escenas de/, 'Cine: escenas'],
	[/^Conversación sobre/, 'Cine: conversación'],
	// The apps with the cloud's account (#284), labelled by their name.
	[/^Langua/, 'Langua']
];

export const aiKind = (label: string) => KINDS.find(([test]) => test.test(label))?.[1] ?? 'Otros';
