import { describe, expect, test } from 'bun:test';
import { VOICE_STREAM, type VoiceReply } from '../../packages/comun/src/voice.ts';
import { readReply } from './server.ts';

/** The answer in parts (#373), as Seilide sends it: each piece as it comes. */
function streamed(pieces: string[]) {
	const encoder = new TextEncoder();
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			for (const piece of pieces) controller.enqueue(encoder.encode(piece));
			controller.close();
		}
	});
	return new Response(body, { headers: { 'content-type': VOICE_STREAM } });
}

const reply: VoiceReply = {
	reply: 'El Madrid ganó 2 a 1.',
	actions: [],
	options: [],
	expectsAnswer: false
};

describe('readReply', () => {
	test('«va a tardar» told, then the reply, a line split anywhere', async () => {
		const said: string[] = [];
		const whole = `{"slow":true}\n${JSON.stringify(reply)}\n`;
		const res = streamed([whole.slice(0, 7), whole.slice(7, 30), whole.slice(30)]);
		expect(await readReply(res, () => said.push('slow'))).toEqual(reply);
		expect(said).toEqual(['slow']);
	});

	test('why it will take a while, when Seilide says: looking something up', async () => {
		const said: (string | undefined)[] = [];
		const res = streamed([`{"slow":true,"why":"search"}\n${JSON.stringify(reply)}\n`]);
		expect(await readReply(res, (why) => said.push(why))).toEqual(reply);
		expect(said).toEqual(['search']);
	});

	test('the reply alone, without its last newline', async () => {
		let slow = false;
		expect(await readReply(streamed([JSON.stringify(reply)]), () => (slow = true))).toEqual(reply);
		expect(slow).toBe(false);
	});

	test('from a Seilide that sends it whole, as JSON', async () => {
		expect(await readReply(Response.json(reply))).toEqual(reply);
	});

	test('cut before the reply: an error, as a failed request', async () => {
		await expect(readReply(streamed(['{"slow":true}\n']))).rejects.toThrow('sin respuesta');
	});
});
