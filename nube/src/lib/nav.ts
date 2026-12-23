import type { NavLink, UserLink } from 'comun/components/SiteNav.svelte';
import type { Section } from 'comun/components/SectionIcon.svelte';

/**
 * The bar's sections, as jellycartoon's and in its order (#253): in the cloud (its page here), or
 * still at home but moving here (`pendiente`: a page that says so, with the way to it at home).
 * The house's for good (Cine, Salón, Juegos, Infantil, Gestión) are not here: each one knows where
 * they are, as the house's bar has nothing of the cloud. `house`: nothing in it without a house
 * connected (Ajustes), as a family that uses only the cloud: not in its bar.
 */
type Where = 'nube' | 'pendiente';

const SECTIONS: {
	path: string;
	label: string;
	icon: Section;
	where: Where;
	also?: string[];
	house?: true;
	/** Also without a house, with the family's own bucket of it (#534, #564). */
	orOwn?: 'music' | 'games';
	/** Only with Oración on (#339, Ajustes → Familia → Secciones). */
	prayer?: true;
	/** Out of the bar until the family turns it on. */
	startsOff?: true;
	/** Said in Ajustes, under its name. */
	about?: string;
}[] = [
	{
		path: '/series',
		label: 'Series',
		icon: 'series',
		where: 'nube',
		also: ['/watch'],
		house: true
	},
	{
		path: '/musica',
		label: 'Música',
		icon: 'musica',
		where: 'nube',
		house: true,
		orOwn: 'music'
	},
	{ path: '/radio', label: 'Radio', icon: 'radio', where: 'nube' },
	// What the house's speakers (Snapcast) play, and stop it: adults, with a house (#751 for others).
	{
		path: '/altavoces',
		label: 'Altavoces',
		icon: 'altavoces',
		where: 'nube',
		house: true,
		about:
			'Qué suena en los altavoces de casa (Snapcast) y pararlo desde donde estés. Solo adultos.'
	},
	{ path: '/canales', label: 'Canales', icon: 'canales', where: 'nube' },
	{ path: '/recetas', label: 'Recetas', icon: 'recetas', where: 'nube' },
	{ path: '/nevera', label: 'Nevera', icon: 'nevera', where: 'nube' },
	// Each person's wishes, from any shop (#586).
	{
		path: '/deseos',
		label: 'Deseos',
		icon: 'deseos',
		where: 'nube',
		startsOff: true,
		about:
			'La lista de deseos de cada uno, con cosas de cualquier tienda: se comparte el enlace desde el móvil. La ve toda la familia, y «Lo regalo yo» no lo ve a quien es el regalo.'
	},
	{ path: '/agenda', label: 'Agenda', icon: 'agenda', where: 'nube' },
	// Calls between the family (#330): whom to call, and the history.
	{ path: '/llamadas', label: 'Llamadas', icon: 'llamadas', where: 'nube', also: ['/llamada'] },
	// The family's own messages, end-to-end encrypted (#551): off until the PIN backup is there.
	{
		path: '/mensajes',
		label: 'Mensajes',
		icon: 'mensajes',
		where: 'nube',
		startsOff: true,
		about:
			'Mensajes de la familia cifrados de extremo a extremo, con copia de seguridad tras un PIN. En pruebas: aún sin auditoría externa.'
	},
	{ path: '/gastos', label: 'Dinero', icon: 'gastos', where: 'nube' },
	{ path: '/papeles', label: 'Papeles', icon: 'papeles', where: 'nube' },
	{ path: '/viajes', label: 'Viajes', icon: 'viajes', where: 'nube', also: ['/carretera'] },
	{
		path: '/paseos',
		label: 'Paseos',
		icon: 'paseos',
		where: 'nube',
		startsOff: true,
		about: 'Tiempo, km y recorrido al salir a andar, privados de cada persona. Solo adultos.'
	},
	// A chat with the family's AI (#470), each adult their own; children have none.
	{
		path: '/preguntar',
		label: 'Preguntar',
		icon: 'preguntar',
		where: 'nube',
		about:
			'Un chat con la IA, privado de cada persona, que mira la agenda, el dinero, tus notas y tus viajes para contestar, y propone qué comprar o una receta para guardar con un toque. Se abre al lado de cualquier página o, en el móvil, encima. Solo adultos.'
	},
	// Rules and what the voice remembers (#331, #389), out of Ajustes: adults only.
	{
		path: '/reglas',
		label: 'Reglas',
		icon: 'reglas',
		where: 'nube',
		about:
			'Avisos que se dicen con palabras («si alguien pone leche en la lista, avísame»), «¿Qué pasaría…?» y lo que la voz recuerda. Solo adultos.'
	},
	{
		path: '/notas',
		label: 'Notas',
		icon: 'notas',
		where: 'nube',
		about:
			'Notas dictadas, escritas o con foto, para buscarlas luego: privadas, o para toda la casa. Solo adultos.'
	},
	// Energía (#396, #508): Shelly plugs that connect to Seilide by themselves, the temperature, and
	// what is to come. Its address stays /enchufes: the families' sections and the notices use it.
	{
		path: '/enchufes',
		label: 'Energía',
		icon: 'enchufes',
		where: 'nube',
		startsOff: true,
		about:
			'Encender y apagar aparatos desde fuera con enchufes Shelly, ver cuánto gastan y la temperatura de casa (sensores Shelly H&T) y de fuera.'
	},
	// Homework from the cartoons watched at the house (#142), for the grown-ups and the children.
	{
		path: '/deberes',
		label: 'Deberes',
		icon: 'infantil',
		where: 'nube',
		house: true,
		startsOff: true,
		about: 'Deberes sobre los dibujos que ven los peques en casa.'
	},
	{
		path: '/juegos',
		label: 'Juegos',
		icon: 'juegos',
		where: 'nube',
		house: true,
		orOwn: 'games',
		startsOff: true,
		about:
			'Los juegos retro de la casa o de vuestro almacenamiento (Tus juegos), en el navegador: con casa, las mismas partidas que en la tele. Solo adultos.'
	},
	// What is watched at home (#421), from a copy the house sends: adults only.
	{
		path: '/estadisticas',
		label: 'Estadísticas',
		icon: 'estadisticas',
		where: 'nube',
		house: true,
		startsOff: true,
		about:
			'Cuántas horas se ve en casa, por persona y por serie, y a qué horas. Cada adulto ve las suyas y las de los peques. Solo adultos.'
	},
	{
		path: '/oracion',
		label: 'Oración',
		icon: 'oracion',
		where: 'nube',
		prayer: true,
		about:
			'Para pegar oraciones y letanías, darles voz con la IA y rezarlas en listas. Los peques solo las escuchan. Apagada, tampoco se abre.'
	},
	// The 112, the family's numbers and a few public ones (#794), with no network too.
	{
		path: '/emergencias',
		label: 'Emergencias',
		icon: 'emergencias',
		where: 'nube',
		about:
			'El 112, los teléfonos importantes de la familia y los públicos, también sin conexión. Los ven también los peques.'
	}
];

/**
 * What the family has to fill the house's sections: a house connected, and its own buckets of music
 * and of games. Just `true`/`false`, the house alone (and no buckets).
 */
export type Reach = boolean | { house: boolean; music?: boolean; games?: boolean };

/** Whether the family has what this section needs: no house needed, a house, or its own bucket. */
const reaches = (s: (typeof SECTIONS)[number], reach: Reach) => {
	if (!s.house) return true;
	if (typeof reach === 'boolean') return reach;
	return reach.house || Boolean(s.orOwn && reach[s.orOwn]);
};

/** What the family chose in Ajustes, section by section; one it never touched goes by its default. */
export type SectionChoices = Record<string, boolean>;

const chosen = (s: (typeof SECTIONS)[number], saved: SectionChoices) =>
	saved[s.path] ?? !s.startsOff;

/**
 * Each adult's own bar, among what the family has (Ajustes → Para mí → «Mi barra»): one they never
 * touched, out if the family has it. Children have none: theirs is the family's.
 */
const mineOn = (path: string, mine: SectionChoices) => mine[path] ?? true;

/** Out for this person: the family has it, and they did not take it out of their bar. */
const shown = (
	s: (typeof SECTIONS)[number],
	saved: SectionChoices,
	prayer: boolean,
	mine: SectionChoices
) => (s.prayer ? prayer : chosen(s, saved)) && mineOn(s.path, mine);

/** Whether this person has this section out: for the bar, and for its card on the home page. */
export const sectionOn = (path: string, saved: SectionChoices = {}, mine: SectionChoices = {}) => {
	const s = SECTIONS.find((x) => x.path === path);
	return s ? chosen(s, saved) && mineOn(path, mine) : true;
};

/** Ajustes' list: without a house, nothing of it (as in the bar). Oración, with its own on or off. */
export const sectionList = (reach: Reach, saved: SectionChoices, prayer: boolean) =>
	SECTIONS.filter((s) => reaches(s, reach)).map((s) => ({
		path: s.path,
		label: s.label,
		about: s.about,
		on: s.prayer ? prayer : chosen(s, saved)
	}));

/**
 * What to keep from Ajustes' form, whose ticked ones are `ticked`: those it showed, and as they
 * were those it did not (a house's, without a house now). Oración is not here: its own on or off.
 */
export function savedSections(reach: Reach, before: SectionChoices, ticked: string[]) {
	const after = { ...before };
	for (const s of SECTIONS)
		if (!s.prayer && reaches(s, reach)) after[s.path] = ticked.includes(s.path);
	return after;
}

/** «Mi barra»: what the family has (with or without a house, Oración by its own on), each as theirs. */
export const mySectionList = (
	reach: Reach,
	saved: SectionChoices,
	prayer: boolean,
	mine: SectionChoices
) =>
	SECTIONS.filter((s) => reaches(s, reach) && (s.prayer ? prayer : chosen(s, saved))).map((s) => ({
		path: s.path,
		label: s.label,
		on: mineOn(s.path, mine)
	}));

/**
 * What to keep from «Mi barra», whose ticked ones are `ticked` among the `shown` it had: the rest as
 * they were, so a section the family turns off and on again comes back as the person left it.
 */
export function savedMine(before: SectionChoices, shown: string[], ticked: string[]) {
	const after = { ...before };
	for (const s of SECTIONS) if (shown.includes(s.path)) after[s.path] = ticked.includes(s.path);
	return after;
}

/** Those still at home but moving here: each has its page saying so ([seccion=pendiente]). */
export const PENDING = SECTIONS.filter((s) => s.where === 'pendiente').map((s) => s.path.slice(1));

/** Where a section of the house is: jellycartoon itself, or a page asking for its address. */
export const atHome = (webUrl: string | null, path: string) =>
	webUrl ? `${webUrl}${path === '/series' ? '/' : path}` : `/en-casa${path}`;

const houseIn = (reach: Reach) => (typeof reach === 'boolean' ? reach : reach.house);

const link = (s: (typeof SECTIONS)[number]): NavLink => ({
	href: s.path,
	label: s.label,
	icon: s.icon,
	also: s.also
});

/** What a child's bar has (#303): what it may open (kids.ts), and no Ajustes. */
const KID_SECTIONS = [
	'/series',
	'/musica',
	'/deberes',
	'/deseos',
	'/agenda',
	'/nevera',
	'/llamadas',
	'/oracion',
	'/emergencias'
];

/**
 * With `reach` false (no house connected, nor buckets), nothing of the house; with a bucket, its
 * section (Música, Juegos); `prayer`, Oración's on;
 * `sections`, what the family has out (Ajustes); `mine`, what this adult took out of their own
 * bar (a child's is the family's). Only the bar: their pages still open.
 */
export function navLinks(
	serviceAdmin = false,
	reach: Reach = true,
	kid = false,
	guardian = false,
	prayer = false,
	sections: SectionChoices = {},
	mine: SectionChoices = {}
) {
	const links = SECTIONS.filter(
		(s) =>
			(!kid || KID_SECTIONS.includes(s.path)) &&
			reaches(s, reach) &&
			shown(s, sections, prayer, kid ? {} : mine)
	).map(link);
	if (kid) return { links, menuLinks: links, userLinks: [] };
	const userLinks: UserLink[] = [
		// A QR read to let someone in (/qr): a child on its device (#303), for who lets some child in;
		// oneself on the house's TV (#172), with a house.
		...(guardian || houseIn(reach)
			? [
					{
						href: '/qr',
						label: 'Leer un QR',
						icon: guardian ? ('infantil' as const) : ('salon' as const)
					}
				]
			: []),
		// What the app told them and the messages left for them (#331).
		{ href: '/buzon', label: 'Buzón', icon: 'buzon' },
		{ href: '/ajustes', label: 'Ajustes', icon: 'ajustes' },
		// Their phone, handed to one of their children (#303).
		...(guardian ? [{ href: '/pasar', label: 'Pasar a un peque', icon: 'infantil' as const }] : []),
		// Who runs the service: its families, its copies, the waiting list and the apps (/admin).
		...(serviceAdmin ? [{ href: '/admin', label: 'Admin', icon: 'gestion' as const }] : [])
	];
	return { links, menuLinks: links, userLinks };
}

/**
 * The section a page is in, for /admin's «Qué usa» (section-visits.ts): the bar's, also by their
 * other paths, and the home page, Ajustes and the kitchen. Null, none of them (a shared link, an
 * invitation).
 */
export function sectionOfPath(pathname: string): { path: string; label: string } | null {
	const first = `/${pathname.split('/')[1] ?? ''}`;
	if (first === '/') return { path: '/', label: 'Inicio' };
	const s = SECTIONS.find((x) => x.path === first || x.also?.includes(first));
	if (s) return { path: s.path, label: s.label };
	return EXTRA_SECTIONS.find((x) => x.path === first) ?? null;
}

/** A section's icon, by its path; none for those out of the bar. */
export const sectionIcon = (path: string) => SECTIONS.find((s) => s.path === path)?.icon ?? null;

/**
 * The tabs inside a section, drawn: in their tab and in a shortcut to them (#691), so that
 * Agenda → Alarmas is not pinned with Agenda's calendar. By address; a query (`?ver=`) when the
 * tab is one. The first tab of each section is the section itself, with its own icon.
 */
const TAB_ICONS: { path: string; icon: Section }[] = [
	{ path: '/agenda/alarmas', icon: 'alarmas' },
	{ path: '/agenda/medicacion', icon: 'medicacion' },
	{ path: '/enchufes/consumo', icon: 'consumo' },
	{ path: '/enchufes/temperatura', icon: 'temperatura' },
	{ path: '/enchufes/prevision', icon: 'prevision' },
	{ path: '/enchufes/simulacion', icon: 'simulacion' },
	{ path: '/gastos/ingresos', icon: 'ingresos' },
	{ path: '/gastos/analisis', icon: 'analisis' },
	{ path: '/gastos/calorias', icon: 'calorias' },
	{ path: '/gastos/busqueda', icon: 'busqueda' },
	{ path: '/gastos/etiquetas', icon: 'etiquetas' },
	{ path: '/gastos/ia', icon: 'ia' },
	{ path: '/gastos/banco', icon: 'banco' },
	{ path: '/paseos/owntracks', icon: 'ubicacion' },
	{ path: '/preguntar/resumen', icon: 'resumen' },
	{ path: '/preguntar/informes', icon: 'informes' },
	{ path: '/viajes/hechos', icon: 'hechos' },
	{ path: '/radio/podcasts', icon: 'podcasts' },
	{ path: '/musica/listas', icon: 'listas' },
	{ path: '/musica/tu-musica/listas', icon: 'listas' },
	{ path: '/musica/carpetas', icon: 'carpetas' },
	{ path: '/musica/tu-musica/carpetas', icon: 'carpetas' },
	{ path: '/musica/tu-musica/subir', icon: 'subir' },
	{ path: '/musica/cola', icon: 'cola' },
	{ path: '/reglas?ver=encargos', icon: 'encargos' },
	{ path: '/reglas?ver=memoria', icon: 'memoria' },
	{ path: '/reglas?ver=fuentes', icon: 'fuentes' },
	{ path: '/notas?foto', icon: 'foto' },
	{ path: '/notas?texto', icon: 'texto' },
	{ path: '/notas?texto&solo=leer', icon: 'leer' },
	{ path: '/notas?leer', icon: 'leer' }
];

/** Whether a tab's address takes in this page: the same path or one under it, and its query. */
function underTab(url: URL, tab: string) {
	const [path, query] = tab.split('?') as [string, string | undefined];
	if (url.pathname !== path && !url.pathname.startsWith(`${path}/`)) return false;
	return [...new URLSearchParams(query)].every(([k, v]) => url.searchParams.get(k) === v);
}

/**
 * A page's icon (its path and query): its tab's, the most concrete one if several take it in;
 * else its section's; none for a page out of the bar (Ajustes).
 */
export function pageIcon(path: string): Section | null {
	const url = new URL(path, 'http://seilide');
	const tab = TAB_ICONS.filter((t) => underTab(url, t.path)).sort(
		(a, b) => b.path.length - a.path.length
	)[0];
	if (tab) return tab.icon;
	const section = sectionOfPath(url.pathname);
	return section ? sectionIcon(section.path) : null;
}

const EXTRA_SECTIONS = [
	{ path: '/ajustes', label: 'Ajustes' },
	{ path: '/vista', label: 'Vista' },
	{ path: '/cocina', label: 'Cocina' },
	{ path: '/mapa', label: 'Mapa' }
];

/** A section's name by its path: one no longer in the bar, as it was kept. */
export const sectionLabel = (path: string) =>
	(path === '/' ? 'Inicio' : null) ??
	SECTIONS.find((s) => s.path === path)?.label ??
	EXTRA_SECTIONS.find((s) => s.path === path)?.label ??
	path;
