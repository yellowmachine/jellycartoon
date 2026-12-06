import { expect, test } from 'bun:test';
import { endProgress, progressOf, watchProgress } from './chat-progress.ts';

test('a question’s progress (#711): only to whoever asked it; the last line to one that comes late', () => {
	const say = progressOf('ana', 'pregunta-1');
	say('Pensando…');
	const ana: string[] = [];
	const pepe: string[] = [];
	const stop = watchProgress('ana', 'pregunta-1', (l) => ana.push(l));
	watchProgress('pepe', 'pregunta-1', (l) => pepe.push(l));
	say('Leyendo Deseos…');
	expect(ana).toEqual(['Pensando…', 'Leyendo Deseos…']);
	expect(pepe).toEqual([]);
	stop();
	say('Otra');
	expect(ana).toHaveLength(2);
	endProgress('ana', 'pregunta-1');
	const late: string[] = [];
	watchProgress('ana', 'pregunta-1', (l) => late.push(l));
	expect(late).toEqual([]);
	// Without a good id, nothing.
	expect(() => progressOf('ana', '../x')('y')).not.toThrow();
});
