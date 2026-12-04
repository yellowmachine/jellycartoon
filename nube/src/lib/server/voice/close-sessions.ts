import type { Tool } from '#lib/server/openrouter.ts';
import { auth } from '#lib/server/auth.ts';
import { authDb } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import { eq } from 'drizzle-orm';
import { sendSessionsClosed } from '#lib/server/emails.ts';
import { forgetTrustedDevices } from '#lib/server/trusted-devices.ts';

/**
 * «Cierra las sesiones de Ana», said to a satellite (#657): for a phone lost or stolen when its
 * owner has no other way in (the code of the second step was on that phone). The thief is not at
 * home, and only a satellite can ask: a phone's or the car's voice cannot, so a thief with the
 * session open cannot use it against its owner. Anyone at home can, for anyone of the family with
 * an account: it only takes access away. Asked first and done only after a «sí» to the same
 * satellite within a minute (a TV saying it is not enough), and told to that person by email.
 */

export const closeSessionsTool: Tool = {
	type: 'function',
	function: {
		name: 'close_sessions',
		description:
			'Cierra todas las sesiones de Seilide de una persona de la familia (#657), en todos sus aparatos, para cuando pierde o le roban el móvil: «cierra las sesiones de Ana», «cierra mis sesiones» (di su nombre: el satélite no sabe quién habla), «saca a todos de la cuenta de papá». Primero sin confirmed: pregunta lo que te devuelva. Solo cuando conteste que sí, otra vez con confirmed true. Solo dicho a un satélite. No es bloquear los enchufes (plugs_lock).',
		parameters: {
			type: 'object',
			properties: {
				person: { type: 'string', description: 'Su nombre, como lo dicen.' },
				confirmed: {
					type: 'boolean',
					description: 'true solo después de que haya dicho que sí a la pregunta.'
				}
			},
			required: ['person'],
			additionalProperties: false
		}
	}
};

/** Asked, by satellite: for whom, until when. A «sí» counts only then. */
const ASK_MS = 60_000;
const asked = new Map<string, { userId: string; until: number }>();

export interface Person {
	name: string;
	userId: string | null;
}

/** What `close_sessions` did, in words for the model. */
export async function closeSessionsByVoice(
	satellite: { id: string; name: string },
	people: Person[],
	args: Record<string, unknown>,
	sameName: (a: string, b: string) => boolean,
	now = Date.now()
): Promise<{ result: string; done: boolean }> {
	const said = typeof args.person === 'string' ? args.person.trim() : '';
	const withAccount = people.filter((p): p is Person & { userId: string } => Boolean(p.userId));
	const found = withAccount.filter((p) => sameName(p.name, said));
	if (found.length !== 1)
		return {
			result: `${found.length ? 'Hay más de una persona' : 'No hay nadie con cuenta'} llamada «${said}»: con cuenta están ${withAccount.map((p) => p.name).join(', ') || 'nadie'}. Pregunta de quién son las sesiones.`,
			done: false
		};
	const person = found[0]!;
	const pending = asked.get(satellite.id);
	if (
		args.confirmed !== true ||
		!pending ||
		pending.userId !== person.userId ||
		pending.until < now
	) {
		asked.set(satellite.id, { userId: person.userId, until: now + ASK_MS });
		return {
			result: `Aún no se ha cerrado nada. Pregunta, corto: «¿Cierro todas las sesiones de ${person.name} en Seilide? Tendrá que volver a entrar en todos sus aparatos.» Si dice que sí, llama otra vez con confirmed true.`,
			done: false
		};
	}
	asked.delete(satellite.id);
	await closeAllSessions(person.userId);
	// Better Auth's role (#682): an account's email, as the one that just closed its sessions.
	const [row] = await authDb
		.select({ email: user.email })
		.from(user)
		.where(eq(user.id, person.userId));
	if (row)
		void sendSessionsClosed(row.email, satellite.name).catch((e) =>
			console.error('[cuentas] No se pudo avisar de las sesiones cerradas', e)
		);
	console.info(`[cuentas] Sesiones cerradas por voz desde el satélite ${satellite.name}`);
	return {
		result: `Cerradas todas las sesiones de ${person.name}, en todos sus aparatos, y olvidados los de confianza: tendrá que volver a entrar con su contraseña y su código. Se lo hemos dicho por correo. Si el móvil tenía los enchufes, que diga también «bloquea los enchufes». Dilo corto.`,
		done: true
	};
}

/** All of them, as a password reset does (Better Auth's), and its trusted devices. */
async function closeAllSessions(userId: string) {
	const ctx = await auth.$context;
	await ctx.internalAdapter.deleteUserSessions(userId);
	await forgetTrustedDevices(userId);
}
