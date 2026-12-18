import { expect, test } from 'bun:test';
import { leakedCalls, onlyUsedTag, withoutTags } from './leaked-calls.ts';

const names = new Set(['answer', 'set_alarm']);

test('the answer written as text (bedroom satellite, 2026-12-04)', () => {
	const said = `<answer>
<parameter name="text">Listo: alarma a las doce del mediodía para llamar al Palacil.</parameter>
<parameter name="expects_answer">false</parameter>
</answer>`;
	const [call, ...rest] = leakedCalls(said, names);
	expect(rest).toHaveLength(0);
	expect(call!.function.name).toBe('answer');
	expect(JSON.parse(call!.function.arguments)).toEqual({
		text: 'Listo: alarma a las doce del mediodía para llamar al Palacil.',
		expects_answer: false
	});
});

test('as invoke blocks, with numbers and lists', () => {
	const said = `<function_calls>
<invoke name="set_alarm">
<parameter name="time">12:00</parameter>
<parameter name="days">[]</parameter>
<parameter name="label">Llamar al Palacil</parameter>
</invoke>
</function_calls>`;
	const [call] = leakedCalls(said, names);
	expect(call!.function.name).toBe('set_alarm');
	expect(JSON.parse(call!.function.arguments)).toEqual({
		time: '12:00',
		days: [],
		label: 'Llamar al Palacil'
	});
});

test('only tools it has; plain text, none', () => {
	expect(
		leakedCalls('<borrar_todo><parameter name="x">1</parameter></borrar_todo>', names)
	).toEqual([]);
	expect(leakedCalls('Son las siete y media.', names)).toEqual([]);
	expect(leakedCalls(null, names)).toEqual([]);
});

test('no tag is ever read aloud', () => {
	expect(withoutTags('<answer> Hola <b>tú</b> </answer>')).toBe('Hola tú');
	expect(withoutTags('Menos de 3 < 5 grados')).toBe('Menos de 3 < 5 grados');
});

test('an answer that is only the «[Usó: …]» tag, copied with nothing said, is asked again', () => {
	expect(onlyUsedTag('[Usó: answer]')).toBe(true);
	expect(onlyUsedTag('  [Usó: web_search, do_now]  ')).toBe(true);
	expect(onlyUsedTag('[Usó: web_search] Gran Hermano VIP, a las 21:45.')).toBe(false);
	expect(onlyUsedTag('Hecho.')).toBe(false);
	expect(onlyUsedTag('')).toBe(false);
	expect(onlyUsedTag(null)).toBe(false);
});
