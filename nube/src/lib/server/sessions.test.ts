import { describe, expect, mock, test } from 'bun:test';

/**
 * One's sessions in Ajustes → Cuenta (#657): Better Auth's, faked; what matters here is what goes
 * to the page (never a token), which one is closed, and that this one is not.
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
const revoked: string[] = [];
let others = 0;
mock.module('#lib/server/auth.ts', () => ({
	auth: {
		api: {
			listSessions: async () => open,
			revokeSession: async ({ body }: { body: { token: string } }) => void revoked.push(body.token),
			revokeOtherSessions: async () => void others++
		}
	}
}));

const forgotten: string[] = [];
mock.module('#lib/server/trusted-devices.ts', () => ({
	forgetTrustedDevices: async (userId: string) => void forgotten.push(userId)
}));

const { closeOtherSessions, closeSession, openSessions } = await import('./sessions.ts');
const headers = new Headers();

describe('dónde tienes la sesión abierta (#657)', () => {
	test('esta primero, luego la última usada; sin sus tokens', async () => {
		const list = await openSessions(headers, 's2');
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
});
