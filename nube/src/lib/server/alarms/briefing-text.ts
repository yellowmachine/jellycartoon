/**
 * The «buenos días» of an alarm (#705), as text: what goes to the AI to write it, and the plain one
 * said without it. Apart from the server's (briefing.ts), to be tested.
 */

export interface BriefingFacts {
	/** «sábado 6 de diciembre». */
	day: string;
	/** «7:05». */
	time: string;
	/** Their name, if it is one person's. */
	name: string | null;
	/** The forecast as the voice gets it; null, unknown. */
	weather: string | null;
	/** Today's, as said: «17:00 Dentista (Lucía)». */
	agenda: string[];
	/** The newest headlines: «Título (medio)»; none for a child or without a reader. */
	headlines: string[];
}

export const BRIEFING_SYSTEM =
	'Escribes los «buenos días» que un altavoz dice en voz alta al despertar a una familia, en español de España. Un solo párrafo, unas 80 a 120 palabras, cálido y natural, sin listas, sin emojis, sin markdown, sin inventar nada que no esté en los datos. Empieza con «Buenos días» (y el nombre, si lo hay), di la hora y el día, cómo va a hacer hoy (temperaturas y si llueve, en una frase), lo que hay en la agenda hoy (si no hay nada, dilo en pocas palabras) y, si hay titulares, cuéntalos en una frase cada uno nombrando el medio. Las horas como se dicen («a las cinco de la tarde»).';

/** The data, for the AI. */
export function briefingPrompt(f: BriefingFacts) {
	return [
		`Hoy es ${f.day} y son las ${f.time}.`,
		f.name ? `Es para ${f.name}.` : 'Es para la casa, no para una persona.',
		`El tiempo:\n${f.weather ?? 'desconocido'}`,
		`La agenda de hoy:\n${f.agenda.length ? f.agenda.map((a) => `- ${a}`).join('\n') : 'nada'}`,
		f.headlines.length ? `Titulares:\n${f.headlines.map((h) => `- ${h}`).join('\n')}` : ''
	]
		.filter(Boolean)
		.join('\n\n');
}

/** Without the AI: the same, plainly. The weather only if the AI could say it (it is a table). */
export function plainBriefing(f: BriefingFacts) {
	const agenda = f.agenda.length
		? `Hoy tienes: ${f.agenda.join('; ')}.`
		: 'Hoy no hay nada en la agenda.';
	const news = f.headlines.length ? `Titulares: ${f.headlines.join('. ')}.` : '';
	return [
		`Buenos días${f.name ? `, ${f.name}` : ''}. Son las ${f.time} del ${f.day}.`,
		agenda,
		news
	]
		.filter(Boolean)
		.join(' ');
}
