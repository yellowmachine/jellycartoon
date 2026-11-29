import { ADMIN_EMAIL, ORIGIN } from '$app/env/private';
import { sendMail } from './mailer.ts';

/** The app's name in its emails: one place, while the new one is decided (#253). */
const NAME = 'Seilide';

const escape = (text: string) =>
	text.replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
	);

/** One email's page: the name above, the paragraphs, and where it comes from below. */
function page(paragraphs: string[]) {
	const body = paragraphs
		.map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#27272a">${p}</p>`)
		.join('');
	return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:32px 16px;background:#f4f4f5;font-family:system-ui,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table width="100%" style="max-width:560px;background:#fff;border-radius:8px;border:1px solid #e4e4e7">
<tr><td style="background:#18181b;padding:24px 32px;border-radius:8px 8px 0 0">
<p style="margin:0;font-size:22px;font-weight:bold;color:#fbbf24">${NAME}</p></td></tr>
<tr><td style="padding:32px">${body}</td></tr>
<tr><td style="padding:16px 32px;border-top:1px solid #e4e4e7;font-size:13px;color:#71717a">
<a href="${ORIGIN}" style="color:#71717a">${new URL(ORIGIN).host}</a></td></tr>
</table></td></tr></table></body></html>`;
}

/** To whoever asked to come in: it is written down, and they will hear back. */
export function sendWaitlistReceived(to: string, name: string) {
	return sendMail({
		to,
		subject: `Hemos recibido tu petición para ${NAME}`,
		html: page([
			`Hola, ${escape(name)}:`,
			`Gracias por querer probar ${NAME}. Tenemos apuntada tu petición y la miraremos pronto.`,
			'Cuando tengas acceso te llegará otro correo con el enlace para crear tu familia: de momento no tienes que hacer nada.',
			'Si quieres contarnos algo, responde a este correo.'
		])
	});
}

/** To the service's administrator: who asked, and what for; answering goes to them. */
export function sendWaitlistNotice(request: {
	email: string;
	name: string;
	message: string | null;
}) {
	if (!ADMIN_EMAIL) return Promise.resolve();
	return sendMail({
		to: ADMIN_EMAIL,
		replyTo: request.email,
		subject: `${NAME}: ${request.name} pide acceso`,
		html: page([
			`<strong>${escape(request.name)}</strong> (${escape(request.email)}) pide acceso.`,
			request.message ? `«${escape(request.message)}»` : 'Sin mensaje.'
		])
	});
}

/**
 * An invitation's link: into a family, by who invites; or, with no family, to make one's own (a
 * family let in from the waiting list).
 */
export function sendInvitation(i: {
	to: string;
	link: string;
	inviterName: string;
	familyName: string | null;
}) {
	const button = `<a href="${i.link}" style="display:inline-block;background:#f59e0b;color:#09090b;padding:10px 20px;border-radius:6px;font-weight:600;text-decoration:none">${i.familyName ? 'Ver la invitación' : 'Crear mi familia'}</a>`;
	const lapses = 'El enlace caduca en 7 días.';
	return sendMail({
		to: i.to,
		subject: i.familyName
			? `${i.inviterName} te invita a «${i.familyName}» en ${NAME}`
			: `Ya puedes entrar en ${NAME}`,
		html: page(
			i.familyName
				? [
						`${escape(i.inviterName)} te invita a la familia <strong>${escape(i.familyName)}</strong> en ${NAME}: la nevera, las recetas, la agenda y los gastos de casa, juntos.`,
						button,
						`${lapses} Si no esperabas este correo, no hagas nada.`
					]
				: [
						`¡Ya tienes acceso a ${NAME}! Con este enlace creas tu cuenta y tu familia, y luego invitas a los tuyos desde Ajustes.`,
						button,
						lapses
					]
		)
	});
}

/** To whoever now administers the family (#315): it was handed to them, with no accepting. */
export function sendAdminHandedOver(i: { to: string; fromName: string; familyName: string }) {
	return sendMail({
		to: i.to,
		subject: `Ahora administras «${i.familyName}» en ${NAME}`,
		html: page([
			`${escape(i.fromName)} te ha pasado la administración de la familia <strong>${escape(i.familyName)}</strong>, y ha dejado de administrarla.`,
			'Ahora decides sus invitaciones, sus personas y sus ajustes.',
			`<a href="${ORIGIN}/ajustes?seccion=familia" style="color:#b45309">Abrir los ajustes de la familia</a>`
		])
	});
}

/** The link to delete one's account (#315): it opens a page, and it is there it is done. */
export function sendDeleteAccountMail(to: string, link: string) {
	return sendMail({
		to,
		subject: `Eliminar tu cuenta de ${NAME}`,
		html: page([
			'Has pedido eliminar tu cuenta. Para hacerlo, abre este enlace con la sesión iniciada: allí verás lo que se borra y tendrás que confirmarlo.',
			`<a href="${escape(link)}" style="display:inline-block;background:#dc2626;color:#fff;padding:10px 20px;border-radius:6px;font-weight:600;text-decoration:none">Eliminar mi cuenta</a>`,
			'El enlace caduca en 24 horas. Si no lo has pedido tú, no hagas nada y cambia tu contraseña: alguien ha entrado con tu cuenta.'
		])
	});
}

/** The link to choose another password: it opens a page, and it is there it is done. */
export function sendPasswordResetMail(to: string, link: string) {
	return sendMail({
		to,
		subject: `Elegir otra contraseña en ${NAME}`,
		html: page([
			'Has pedido elegir otra contraseña. Hazlo con este enlace:',
			`<a href="${escape(link)}" style="display:inline-block;background:#f59e0b;color:#18181b;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:600">Elegir contraseña</a>`,
			'El enlace caduca en una hora. Si no lo has pedido tú, no hagas nada: tu contraseña sigue siendo la misma.'
		])
	});
}

/** So that a change nobody asked for does not go unnoticed. */
export function sendPasswordChanged(to: string) {
	return sendMail({
		to,
		subject: `Tu contraseña de ${NAME} ha cambiado`,
		html: page([
			'La contraseña de tu cuenta acaba de cambiar.',
			`Si no has sido tú, pide otra en <a href="${ORIGIN}/login/olvidada">${new URL(ORIGIN).host}/login/olvidada</a> y responde a este correo.`
		])
	});
}

/**
 * Someone came into the account from a device it had not been on (#657): which, from where and
 * when, and what to do if it was not them.
 */
export function sendNewSignIn(to: string, i: { device: string; ip: string | null; at: string }) {
	return sendMail({
		to,
		subject: `Has entrado en ${NAME} desde un aparato nuevo`,
		html: page([
			`Se ha entrado en tu cuenta desde <b>${escape(i.device)}</b>${i.ip ? `, con la dirección ${escape(i.ip)}` : ''}, ${escape(i.at)}.`,
			'Si has sido tú, no hagas nada.',
			`Si no has sido tú, ciérrala en <a href="${ORIGIN}/ajustes?seccion=cuenta#sesiones">Ajustes → Cuenta → Dónde tienes la sesión abierta</a> y cambia tu contraseña. Si no puedes entrar, pide otra en <a href="${ORIGIN}/login/olvidada">${new URL(ORIGIN).host}/login/olvidada</a>.`
		])
	});
}

/** All one's sessions closed by voice, at a satellite at home (#657). */
export function sendSessionsClosed(to: string, satellite: string) {
	return sendMail({
		to,
		subject: `Se han cerrado tus sesiones de ${NAME}`,
		html: page([
			`Alguien en casa ha pedido al satélite «${escape(satellite)}» que cierre todas tus sesiones de ${NAME}. Ya están cerradas en todos tus aparatos: para volver a entrar, tu contraseña y, si lo tienes activado, el código de tu app.`,
			`Si no lo esperabas, entra y mira en <a href="${ORIGIN}/ajustes?seccion=cuenta#sesiones">Ajustes → Cuenta</a> dónde tienes la sesión abierta.`
		])
	});
}

/** It is done (#315). */
export function sendAccountDeleted(to: string) {
	return sendMail({
		to,
		subject: `Tu cuenta de ${NAME} se ha eliminado`,
		html: page([
			'Tu cuenta se ha eliminado. Lo que quedaba sigue hasta 7 noches más en las copias de seguridad, y luego desaparece.',
			'Si no has sido tú, responde a este correo.'
		])
	});
}

/** To whoever was unlinked from their family (#315): what happened, and that they lost nothing. */
export function sendUnlinked(i: { to: string; oldFamily: string; family: string }) {
	return sendMail({
		to: i.to,
		subject: `Ya no estás en «${i.oldFamily}» en ${NAME}`,
		html: page([
			`Quien administra <strong>${escape(i.oldFamily)}</strong> te ha desvinculado de la familia.`,
			`Sigues teniendo tu cuenta, y ahora tienes tu propia familia, <strong>${escape(i.family)}</strong>, con lo tuyo: tus viajes, paseos, notas y fotos, lo que recuerda la voz, tu medicación, y una copia de las citas y papeles que compartías.`,
			'Los gastos, la nevera y las recetas se han quedado allí, y también lo de los peques.',
			`<a href="${ORIGIN}" style="color:#b45309">Entrar en ${NAME}</a>`
		])
	});
}

/** Something of their «Buzón» (#331): a message left for them, or an urgent notice. */
export function sendInboxMail(to: string, title: string, body: string, url: string) {
	const link = new URL(url, ORIGIN).href;
	return sendMail({
		to,
		subject: `${NAME}: ${title}`,
		html: page([
			`<strong>${escape(title)}</strong>`,
			escape(body).replace(/\n/g, '<br>'),
			`<a href="${escape(link)}" style="color:#b45309">Abrir en ${NAME}</a>`
		])
	});
}
