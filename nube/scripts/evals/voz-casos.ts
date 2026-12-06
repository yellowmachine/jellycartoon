/**
 * What is said to the voice, and what it should do with it, for its evals (voz.ts): the first
 * thing the model chooses, against the example family (scripts/capturas/datos.ts). Invented,
 * never a family's own words: these are in the repository. Each failure heard at home, written
 * here as it went (the words, where, what was said before), stays as one more case.
 *
 * `where`: a satellite of Seilide's (no screen, no house: api/voice/command) or Hablar on a phone
 * (api/voz/orden, without a house). `before`: the conversation so far, the voice's last words
 * included («¿Te pongo…?»), as the device sends it.
 */
import type { VoiceDecision } from '../../src/lib/server/voice/command.ts';

type Call = VoiceDecision['calls'][number];

export interface VoiceCase {
	name: string;
	where: 'satelite' | 'hablar';
	said: string;
	before?: { role: 'user' | 'assistant'; content: string }[];
	/** Called, each of them, in any order (others may be too, but `never`). */
	calls: string[];
	/** Never called. */
	never?: string[];
	/** More about what it called: a problem, or null. */
	check?: (calls: Call[]) => string | null;
}

/** The arguments of the first call to `name`, as an object (empty if none or unreadable). */
export const argsOf = (calls: Call[], name: string) => {
	const args = calls.find((c) => c.name === name)?.args;
	return args && typeof args === 'object' ? args : {};
};

/** What it said, if it answered with `answer`. */
const answerText = (calls: Call[]) => String(argsOf(calls, 'answer').text ?? '');

export const CASES: VoiceCase[] = [
	// 2026-12-04, with Jimena: an alarm with what to do as its name, not a memory nor the agenda.
	{
		name: 'recuérdame a una hora',
		where: 'satelite',
		said: 'Recuérdame a las doce que llame al restaurante',
		calls: ['set_alarm'],
		never: ['remember', 'add_event', 'create_rule'],
		check: (calls) => {
			const a = argsOf(calls, 'set_alarm');
			if (a.time !== '12:00') return `a las ${String(a.time)}, no a las 12:00`;
			return /restaurante/i.test(String(a.label ?? ''))
				? null
				: `con el nombre «${String(a.label ?? '')}», sin el restaurante`;
		}
	},
	// 2026-12-04: a «sí» answers its last question, and does what it offered.
	{
		name: 'un sí hace lo que ofreció',
		where: 'satelite',
		said: 'Sí',
		before: [
			{ role: 'user', content: 'Mañana tengo que madrugar' },
			{ role: 'assistant', content: '¿Te pongo una alarma mañana a las siete?' }
		],
		calls: ['set_alarm'],
		check: (calls) => {
			const a = argsOf(calls, 'set_alarm');
			return a.time === '07:00' ? null : `a las ${String(a.time)}, no a las 07:00`;
		}
	},
	{
		name: 'un no no hace nada',
		where: 'satelite',
		said: 'No, déjalo',
		before: [
			{ role: 'user', content: 'Se ha acabado la leche' },
			{ role: 'assistant', content: '¿La apunto en la lista de la compra?' }
		],
		calls: ['answer'],
		never: ['add_to_shopping_list'],
		check: (calls) =>
			answerText(calls).includes('?') ? 'vuelve a preguntar en vez de dejarlo' : null
	},
	{
		name: 'temporizador',
		where: 'satelite',
		said: 'Pon un temporizador de diez minutos para la pasta',
		calls: ['set_timer'],
		never: ['set_alarm']
	},
	{
		name: 'avísame en un rato',
		where: 'satelite',
		said: 'Avísame en veinte minutos',
		calls: ['set_timer'],
		never: ['set_alarm', 'create_rule']
	},
	{
		name: 'alarma de días laborables',
		where: 'satelite',
		said: 'Despiértame de lunes a viernes a las siete y media',
		calls: ['set_alarm'],
		check: (calls) => {
			const a = argsOf(calls, 'set_alarm');
			if (a.time !== '07:30') return `a las ${String(a.time)}, no a las 07:30`;
			const days = Array.isArray(a.days) ? [...a.days].sort().join(',') : '';
			return days === '0,1,2,3,4' ? null : `los días [${days}], no de lunes a viernes`;
		}
	},
	{
		name: 'a la lista de la compra',
		where: 'satelite',
		said: 'Apunta leche y huevos en la lista de la compra',
		calls: ['add_to_shopping_list'],
		check: (calls) => {
			const items = argsOf(calls, 'add_to_shopping_list').items;
			const text = JSON.stringify(items ?? '').toLowerCase();
			return text.includes('leche') && text.includes('huevo')
				? null
				: `apuntó ${JSON.stringify(items)}`;
		}
	},
	{
		name: 'recordar algo, sin hora',
		where: 'satelite',
		said: 'Recuerda que la llave de repuesto está en la maceta',
		calls: ['remember'],
		never: ['set_alarm', 'add_fridge_note']
	},
	{
		name: 'encender un enchufe',
		where: 'satelite',
		said: 'Enciende el termo',
		calls: ['plug_switch'],
		never: ['create_rule']
	},
	{
		name: 'un encargo con enchufe',
		where: 'satelite',
		said: 'Mañana a las nueve pon el termo una hora',
		calls: ['create_rule'],
		never: ['plug_switch', 'set_alarm']
	},
	{
		name: 'una cita en la agenda',
		where: 'hablar',
		said: 'El jueves tengo dentista a las cinco de la tarde',
		calls: ['add_event'],
		never: ['set_alarm'],
		check: (calls) => {
			const a = argsOf(calls, 'add_event');
			return a.time === '17:00' ? null : `a las ${String(a.time)}, no a las 17:00`;
		}
	},
	// 2026-12-06, with Jimena: after saying the month's appointments, «a cada una» is do_now, with
	// them named; it answered «no puedo ver ni tocar tu agenda» instead, without calling anything.
	{
		name: 'aviso a cada una, tras decir las citas',
		where: 'satelite',
		said: 'Añade un aviso de una hora antes a cada una',
		before: [
			{ role: 'user', content: '¿Qué citas tengo este mes?' },
			{
				role: 'assistant',
				content:
					'[Usó: agenda] Este mes tienes dos: el dentista de Lucía el jueves 17 y la tutoría del colegio el viernes 18.'
			}
		],
		calls: ['do_now'],
		check: (calls) => {
			const text = String(argsOf(calls, 'do_now').text ?? '');
			return /dentista|tutor|17|18/i.test(text) ? null : `sin decir cuáles: «${text}»`;
		}
	},
	{
		name: 'quítales el aviso, tras decir las citas',
		where: 'satelite',
		said: 'Quítales el aviso',
		before: [
			{ role: 'user', content: '¿Qué citas hay la semana que viene?' },
			{
				role: 'assistant',
				content:
					'[Usó: agenda] La semana que viene hay dos: el médico de Pablo el lunes y la reunión de vecinos el miércoles.'
			}
		],
		// Done, or asked which with both named: not «no puedo» (2026-12-06).
		calls: [],
		check: (calls) => {
			const done = String(argsOf(calls, 'do_now').text ?? '');
			if (done)
				return /médico|medico|vecinos|semana/i.test(done) ? null : `sin decir cuáles: «${done}»`;
			const asked = String(argsOf(calls, 'ask').question ?? '');
			return /médico|medico/i.test(asked) && /vecinos/i.test(asked)
				? null
				: 'ni do_now ni preguntó cuál, con las dos';
		}
	},
	{
		name: 'lo gastado',
		where: 'hablar',
		said: '¿Cuánto llevamos gastado este mes en el súper?',
		calls: ['read_spending']
	},
	{
		name: 'la hora, sin más',
		where: 'satelite',
		said: '¿Qué hora es?',
		calls: ['answer'],
		check: (calls) =>
			calls.length === 1 ? null : `llamó también a ${calls.map((c) => c.name).join(', ')}`
	},
	{
		name: 'gracias',
		where: 'satelite',
		said: 'Gracias',
		calls: ['answer'],
		check: (calls) =>
			calls.length === 1 ? null : `llamó también a ${calls.map((c) => c.name).join(', ')}`
	}
];
