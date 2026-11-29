import { describe, expect, mock, test } from 'bun:test';
import type { Cookies } from '@sveltejs/kit';

/** The email on coming in from a new device (#657): once per device and account, not the kids'. */
mock.module('$app/env/private', () => ({ BETTER_AUTH_SECRET: 'secreto-de-prueba' }));
const sent: { to: string; device: string; ip: string | null }[] = [];
mock.module('#lib/server/emails.ts', () => ({
	sendNewSignIn: async (to: string, i: { device: string; ip: string | null }) =>
		void sent.push({ to, device: i.device, ip: i.ip })
}));

const { noteSignIn } = await import('./new-device.ts');

/** A browser's cookies, as SvelteKit's. */
function browser() {
	const jar = new Map<string, string>();
	return {
		jar,
		cookies: {
			get: (name: string) => jar.get(name),
			set: (name: string, value: string) => void jar.set(name, value)
		} as unknown as Cookies
	};
}

const ANA = { id: 'ana', email: 'ana@example.com' };
const PHONE = {
	userAgent:
		'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
	ip: '83.1.2.3'
};

describe('aviso de entrada desde un aparato nuevo (#657)', () => {
	test('la primera vez en un aparato, un correo; luego, ninguno', () => {
		const b = browser();
		expect(noteSignIn(b.cookies, ANA, PHONE)).toBe(true);
		expect(sent).toEqual([{ to: 'ana@example.com', device: 'Chrome en Android', ip: '83.1.2.3' }]);
		expect(noteSignIn(b.cookies, ANA, PHONE)).toBe(false);
		expect(sent).toHaveLength(1);
	});

	test('otra cuenta en el mismo aparato, u otro aparato, sí', () => {
		const b = browser();
		noteSignIn(b.cookies, ANA, PHONE);
		expect(noteSignIn(b.cookies, { id: 'luis', email: 'luis@example.com' }, PHONE)).toBe(true);
		expect(noteSignIn(browser().cookies, ANA, PHONE)).toBe(true);
	});

	test('una cookie copiada de otra cuenta, o inventada, no vale', () => {
		const b = browser();
		b.jar.set('seilide-aparato-conocido', 'inventada');
		expect(noteSignIn(b.cookies, ANA, PHONE)).toBe(true);
	});

	test('las cuentas de los peques, nunca', () => {
		expect(noteSignIn(browser().cookies, { id: 'p', email: 'peque-1@peques.invalid' }, PHONE)).toBe(
			false
		);
	});
});
