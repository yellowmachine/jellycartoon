import { isCallable } from '#lib/sim-number.ts';

/**
 * Emergencias (#794): the public numbers, and what the family adds. Each public one checked on
 * 2026-12-23 against its own body's site (`source`): check them again there before changing one.
 */
export type PublicNumber = { number: string; name: string; about: string; source: string };

/** Spain's only one for everything: ambulance, fire brigade, police. Apart, big. */
export const EMERGENCY_NUMBER = '112';

export const PUBLIC_NUMBERS: PublicNumber[] = [
	{
		number: '915620420',
		name: 'Toxicología',
		about: 'Alguien ha tragado o respirado algo tóxico. A todas horas.',
		source:
			'https://www.mjusticia.gob.es/es/institucional/organismos/instituto-nacional/servicios/servicio-informacion/servicio-informacion1'
	},
	{
		number: '091',
		name: 'Policía Nacional',
		about: 'Urgencias, sobre todo en ciudades.',
		source: 'https://www.interior.gob.es/opencms/es/contacta-con-nosotros/index.html'
	},
	{
		number: '062',
		name: 'Guardia Civil',
		about: 'Urgencias, sobre todo en pueblos y carreteras.',
		source: 'https://www.interior.gob.es/opencms/es/contacta-con-nosotros/index.html'
	},
	{
		number: '024',
		name: 'Ayuda ante el suicidio',
		about: 'Si tú, o alguien cercano, piensa en quitarse la vida. Gratis, a todas horas.',
		source: 'https://www.sanidad.gob.es/linea024/home.htm'
	},
	{
		number: '016',
		name: 'Violencia contra las mujeres',
		about:
			'Gratis, a todas horas. No sale en la factura, pero sí en las llamadas del móvil: bórrala de ahí.',
		source:
			'https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/igualdad/paginas/2026/telefono-016-que-es.aspx'
	},
	{
		number: '900202010',
		name: 'ANAR, para niños y adolescentes',
		about: 'Si eres menor y tienes un problema o alguien te hace daño. Gratis, a todas horas.',
		source: 'https://www.anar.org/'
	},
	{
		number: '011',
		name: 'Tráfico (DGT)',
		about: 'Cómo están las carreteras. La llamada se paga.',
		source: 'https://www.dgt.es/conoce-el-estado-del-trafico/'
	}
];

export type EmergencyContact = { id: number; name: string; phone: string; note: string | null };
/** A car's insurance, to call: without its policy nor its plate, as the children see it. */
export type EmergencyCar = { name: string; insurer: string | null; phone: string };
/** The family's, as `/api/emergencias` gives them and the device keeps them. */
export type FamilyNumbers = { contacts: EmergencyContact[]; cars: EmergencyCar[] };

export const MAX_CONTACT_NAME = 60;
export const MAX_CONTACT_PHONE = 30;
export const MAX_CONTACT_NOTE = 120;
/** To find one at a glance. */
export const MAX_CONTACTS = 30;

/** The form's contact, or what is wrong with it. */
export function parseContact(
	form: FormData
): { name: string; phone: string; note: string | null } | { problem: string } {
	const text = (key: string, max: number) =>
		String(form.get(key) ?? '')
			.trim()
			.replace(/\s+/g, ' ')
			.slice(0, max);
	const name = text('name', MAX_CONTACT_NAME);
	const phone = text('phone', MAX_CONTACT_PHONE);
	if (!name) return { problem: 'Falta de quién es el teléfono' };
	if (!isCallable(phone)) return { problem: 'Ese teléfono no parece un número' };
	return { name, phone, note: text('note', MAX_CONTACT_NOTE) || null };
}
