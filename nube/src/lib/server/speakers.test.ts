import { expect, mock, test } from 'bun:test';

/** Altavoces: the house's Snapcast asked in this person's name (askHouse faked). */
class HouseProblem extends Error {
	constructor(
		message: string,
		readonly status?: number
	) {
		super(message);
	}
}
let answer: () => unknown = () => ({ ready: true, state: { active: false } });
const asked: { path: string; init?: RequestInit }[] = [];
mock.module('#lib/server/house.ts', () => ({
	HouseProblem,
	askHouse: async (_id: string, _email: string, path: string, init?: RequestInit) => {
		asked.push({ path, init });
		return answer();
	}
}));
const { controlSpeakers, isSpeakersOrder, speakersNow } = await import('./speakers.ts');

const who = { id: 'u1', email: 'ana@ejemplo.es' };

test('lo que suena, como lo dice la casa; sin Snapcast, sin casa o sin actualizar, por qué', async () => {
	answer = () => ({ ready: true, state: { active: true, paused: false } });
	expect(await speakersNow(who)).toEqual({ state: { active: true, paused: false } as never });
	answer = () => ({ ready: false, state: {} });
	expect(await speakersNow(who)).toEqual({ problem: 'La casa no tiene Snapcast en marcha' });
	answer = () => {
		throw new HouseProblem('Tu familia aún no ha conectado su casa');
	};
	expect(await speakersNow(who)).toEqual({ problem: 'Tu familia aún no ha conectado su casa' });
	answer = () => {
		throw new HouseProblem('No encontrado', 404);
	};
	expect(await speakersNow(who)).toEqual({
		problem: 'La casa no sabe decir qué suena: hay que actualizarla'
	});
});

test('los botones, como los toma la casa; otro no vale', async () => {
	answer = () => ({ ok: true });
	asked.length = 0;
	expect(await controlSpeakers(who, 'stop')).toBeNull();
	expect(await controlSpeakers(who, 'resume')).toBeNull();
	expect(asked.map((a) => [a.path, a.init?.method, a.init?.body])).toEqual([
		['/musica/snapcast', 'POST', '{"action":"stop"}'],
		['/musica/snapcast', 'POST', '{"action":"pause","value":false}']
	]);
	expect(isSpeakersOrder('next')).toBe(true);
	expect(isSpeakersOrder('toString')).toBe(false);
	expect(isSpeakersOrder('play')).toBe(false);
	answer = () => {
		throw new HouseProblem('La casa no contesta');
	};
	expect(await controlSpeakers(who, 'pause')).toBe('La casa no contesta');
});
