import { describe, expect, mock, test } from 'bun:test';

/** «Cierra las sesiones de Ana», said to a satellite (#657): asked first, done after a «sí». */
const closed: string[] = [];
mock.module('#lib/server/auth.ts', () => ({
	auth: {
		$context: Promise.resolve({
			internalAdapter: { deleteUserSessions: async (id: string) => void closed.push(id) }
		})
	}
}));
mock.module('#lib/server/db/index.ts', () => ({
	authDb: {
		select: () => ({ from: () => ({ where: async () => [{ email: 'ana@example.com' }] }) })
	}
}));
const mailed: string[] = [];
mock.module('#lib/server/emails.ts', () => ({
	sendSessionsClosed: async (to: string, satellite: string) =>
		void mailed.push(`${to} ${satellite}`)
}));
const forgotten: string[] = [];
mock.module('#lib/server/trusted-devices.ts', () => ({
	forgetTrustedDevices: async (id: string) => void forgotten.push(id)
}));

const { closeSessionsByVoice } = await import('./close-sessions.ts');

const people = [
	{ name: 'Ana', userId: 'u-ana' },
	{ name: 'Luis', userId: 'u-luis' },
	{ name: 'Abuela', userId: null }
];
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const SAT = { id: 'sat-1', name: 'Salón' };

describe('cerrar las sesiones por voz (#657)', () => {
	test('primero pregunta; sin el sí no cierra nada', async () => {
		const asked = await closeSessionsByVoice(SAT, people, { person: 'ana' }, same, 0);
		expect(asked.done).toBe(false);
		expect(asked.result).toContain('¿Cierro todas las sesiones de Ana');
		expect(closed).toEqual([]);
	});

	test('el sí, en otro satélite, para otra persona o tarde, vuelve a preguntar', async () => {
		await closeSessionsByVoice(SAT, people, { person: 'Ana' }, same, 0);
		const other = { id: 'sat-2', name: 'Cocina' };
		expect(
			(await closeSessionsByVoice(other, people, { person: 'Ana', confirmed: true }, same, 1000))
				.done
		).toBe(false);
		await closeSessionsByVoice(SAT, people, { person: 'Ana' }, same, 0);
		expect(
			(await closeSessionsByVoice(SAT, people, { person: 'Luis', confirmed: true }, same, 1000))
				.done
		).toBe(false);
		await closeSessionsByVoice(SAT, people, { person: 'Ana' }, same, 0);
		expect(
			(await closeSessionsByVoice(SAT, people, { person: 'Ana', confirmed: true }, same, 61_000))
				.done
		).toBe(false);
		// A «sí» straight away, without asking: no.
		const fresh = { id: 'sat-3', name: 'Dormitorio' };
		expect(
			(await closeSessionsByVoice(fresh, people, { person: 'Ana', confirmed: true }, same, 0)).done
		).toBe(false);
		expect(closed).toEqual([]);
	});

	test('con el sí, todas sus sesiones, sus aparatos de confianza y un correo', async () => {
		await closeSessionsByVoice(SAT, people, { person: 'Ana' }, same, 0);
		const done = await closeSessionsByVoice(
			SAT,
			people,
			{ person: 'Ana', confirmed: true },
			same,
			5000
		);
		expect(done.done).toBe(true);
		expect(closed).toEqual(['u-ana']);
		expect(forgotten).toEqual(['u-ana']);
		await Promise.resolve();
		expect(mailed).toEqual(['ana@example.com Salón']);
		// Once: another «sí» asks again.
		expect(
			(await closeSessionsByVoice(SAT, people, { person: 'Ana', confirmed: true }, same, 6000)).done
		).toBe(false);
	});

	test('alguien sin cuenta, o que no está: dice quién la tiene', async () => {
		const none = await closeSessionsByVoice(SAT, people, { person: 'Abuela' }, same, 0);
		expect(none.done).toBe(false);
		expect(none.result).toContain('Ana, Luis');
		expect((await closeSessionsByVoice(SAT, people, { person: 'Pepe' }, same, 0)).result).toContain(
			'No hay nadie'
		);
	});
});
