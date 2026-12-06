import { expect, test } from 'bun:test';
import {
	cancelQuestion,
	endProgress,
	progressOf,
	questionSignal,
	watchProgress
} from './chat-progress.ts';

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

test('«Parar» (#711): only their question stops, and only while it is answered; details reach the page', () => {
	const signal = questionSignal('ana', 'pregunta-2');
	expect(cancelQuestion('pepe', 'pregunta-2')).toBe(false);
	expect(signal.aborted).toBe(false);
	const seen: unknown[] = [];
	watchProgress('ana', 'pregunta-2', (line, detail) => seen.push({ line, detail }));
	progressOf('ana', 'pregunta-2')('Consultando ProtonDB (1)…', { what: 'ProtonDB', text: '620 ✓' });
	expect(seen).toEqual([
		{ line: 'Consultando ProtonDB (1)…', detail: { what: 'ProtonDB', text: '620 ✓' } }
	]);
	expect(cancelQuestion('ana', 'pregunta-2')).toBe(true);
	expect(signal.aborted).toBe(true);
	endProgress('ana', 'pregunta-2');
	expect(cancelQuestion('ana', 'pregunta-2')).toBe(false);
	// Without a good id, it never stops.
	expect(questionSignal('ana', '../x').aborted).toBe(false);
});
