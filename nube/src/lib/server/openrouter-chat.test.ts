import { afterAll, expect, spyOn, test } from 'bun:test';
import { chatWithTools } from './openrouter.ts';

/**
 * How a voice turn is asked of OpenRouter, with its answers faked: its session (all to the
 * provider with the cache), and a `tool_choice` no provider takes asked once, not with every turn.
 */
const sent: Record<string, unknown>[] = [];
const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (
	input: string | URL | Request,
	init?: RequestInit
) => {
	const url = String(input);
	if (url.endsWith('/models')) return Response.json({ data: [] });
	const body = JSON.parse(String(init?.body));
	sent.push(body);
	if (body.tool_choice)
		return Response.json(
			{
				error: {
					code: 404,
					message: "No endpoints found that support the provided 'tool_choice' value."
				}
			},
			{ status: 404 }
		);
	return Response.json({
		choices: [{ message: { content: 'hola', tool_calls: [] } }],
		usage: { prompt_tokens: 10, completion_tokens: 1 }
	});
}) as typeof fetch);
afterAll(() => fetchSpy.mockRestore());

const ask = () =>
	chatWithTools({
		apiKey: 'sk-prueba-tool-choice',
		label: 'prueba',
		model: 'prueba/sin-tool-choice',
		messages: [{ role: 'user', content: 'hola' }],
		tools: [],
		toolChoice: 'required',
		session: 'voz:familia'
	});

test('a refused tool_choice is asked once, then left out; the session goes with each', async () => {
	expect((await ask()).content).toBe('hola');
	expect(sent.map((b) => b.tool_choice ?? null)).toEqual(['required', null]);
	sent.length = 0;
	expect((await ask()).content).toBe('hola');
	expect(sent.map((b) => b.tool_choice ?? null)).toEqual([null]);
	expect(sent[0]!.session_id).toBe('voz:familia');
});
