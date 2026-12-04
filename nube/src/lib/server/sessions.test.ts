import { describe, expect, mock, test } from 'bun:test';
import { APIError } from 'better-auth/api';

/**
 * One's sessions in Ajustes → Cuenta (#657): Better Auth and its table, faked; what matters here
 * is what goes to the page (never a token), which one is closed, that this one is not, and that
 * closing asks for the code or the password, a few times at most.
 */
const open = [
	{
		id: 's1',
		token: 'secreto-1',
		userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
		ipAddress: '83.1.2.3',
		createdAt: new Date('2026-11-01T10:00:00Z'),
		updatedAt: new Date('2026-11-29T10:00:00Z')
	},
	{
		id: 's2',
		token: 'secreto-2',
		userAgent:
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
		ipAddress: null,
		createdAt: new Date('2026-11-20T10:00:00Z'),
		updatedAt: new Date('2026-11-28T10:00:00Z')
	},
	{
		id: 's3',
		token: 'secreto-3',
		userAgent: null,
		ipAddress: null,
		createdAt: new Date('2026-11-02T10:00:00Z'),
		updatedAt: new Date('2026-11-29T11:00:00Z')
	}
];
mock.module('#lib/server/db/index.ts', () => ({
	authDb: { select: () => ({ from: () => ({ where: async () => open }) }) }
}));
const revoked: string[] = [];
let others = 0;
const checked: string[] = [];
mock.module('#lib/server/auth.ts', () => ({
	auth: {
		api: {
			revokeSession: async ({ body }: { body: { token: string } }) => void revoked.push(body.token),
			revokeOtherSessions: async () => void others++,
			verifyTOTP: async ({ body }: { body: { code: string } }) => {
				checked.push(`código ${body.code}`);
				if (body.code !== '123456') throw new APIError('UNAUTHORIZED');
			},
			verifyBackupCode: async ({ body }: { body: { code: string } }) => {
				checked.push(`recuperación ${body.code}`);
				if (body.code !== 'abcde-12345') throw new APIError('UNAUTHORIZED');
			},
			verifyPassword: async ({ body }: { body: { password: string } }) => {
				checked.push(`clave ${body.password}`);
				if (body.password !== 'buena') throw new APIError('BAD_REQUEST');
			}
		}
	}
}));
const forgotten: string[] = [];
mock.module('#lib/server/trusted-devices.ts', () => ({
	forgetTrustedDevices: async (userId: string) => void forgotten.push(userId)
}));

const { closeOtherSessions, closeSession, confirmOwner, confirmSecondStep, openSessions } =
	await import('./sessions.ts');
const headers = new Headers();

describe('dónde tienes la sesión abierta (#657)', () => {
	test('esta primero, luego la última usada; sin sus tokens', async () => {
		const list = await openSessions('u', 's2');
		expect(list.map((s) => [s.id, s.device, s.current])).toEqual([
			['s2', 'Chrome en Android', true],
			['s3', 'Aparato desconocido', false],
			['s1', 'Firefox en Linux', false]
		]);
		expect(JSON.stringify(list)).not.toContain('secreto');
	});

	test('una por su id, nunca esta ni una que no está', async () => {
		expect(await closeSession(headers, 's2', 's2', 'u')).toBe(false);
		expect(await closeSession(headers, 'otra', 's2', 'u')).toBe(false);
		expect(revoked).toEqual([]);
		expect(forgotten).toEqual([]);
		expect(await closeSession(headers, 's1', 's2', 'u')).toBe(true);
		expect(revoked).toEqual(['secreto-1']);
		// And the devices trusted to skip the code: also the stolen one.
		expect(forgotten).toEqual(['u']);
	});

	test('todas las demás', async () => {
		await closeOtherSessions(headers, 'u');
		expect(others).toBe(1);
		expect(forgotten).toEqual(['u', 'u']);
	});

	test('para cerrar, el código si hay segundo paso; si no, la contraseña', async () => {
		const withCode = { id: 'con', twoFactorEnabled: true };
		expect(await confirmOwner(headers, withCode, 'buena')).toBe('wrong');
		expect(await confirmOwner(headers, withCode, '123 456')).toBe('ok');
		const without = { id: 'sin', twoFactorEnabled: false };
		expect(await confirmOwner(headers, without, '123456')).toBe('wrong');
		expect(await confirmOwner(headers, without, 'buena')).toBe('ok');
		expect(await confirmOwner(headers, without, '')).toBe('wrong');
		expect(await confirmOwner(headers, withCode, 'abcde-12345')).toBe('ok');
		expect(checked).toEqual([
			'recuperación buena',
			'código 123456',
			'clave 123456',
			'clave buena',
			'recuperación abcde-12345'
		]);
	});

	test('cinco mal y nada en un cuarto de hora, ni el bueno', async () => {
		const user = { id: 'ladron', twoFactorEnabled: true };
		const at = 1_000_000;
		for (let i = 0; i < 5; i++)
			expect(await confirmOwner(headers, user, '000000', at)).toBe('wrong');
		expect(await confirmOwner(headers, user, '123456', at + 1000)).toBe('locked');
		expect(await confirmOwner(headers, user, '123456', at + 16 * 60_000)).toBe('ok');
	});

	test('quitar el segundo paso o códigos nuevos: el de la app o uno de recuperación', async () => {
		expect(await confirmSecondStep(headers, 'otra', '123456')).toBe('ok');
		expect(await confirmSecondStep(headers, 'otra', 'ABCDE-12345')).toBe('wrong');
		expect(await confirmSecondStep(headers, 'otra', 'abcde-12345')).toBe('ok');
		expect(await confirmSecondStep(headers, 'otra', '')).toBe('wrong');
	});
});
