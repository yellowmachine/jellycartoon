import { PizcaError, readRule, type Read } from './parse.ts';

/**
 * A rule asked of the AI in Pizca (#711): its answer read, and if it is not Pizca, asked again
 * with what was wrong (where, and why), at most `retries` more times. `ask`, the conversation's
 * next answer (the family's model, through OpenRouter).
 */

export type Message = { role: 'system' | 'user' | 'assistant'; content: string };

/** Its code, without ``` around it if the AI put them. */
export const codeOf = (text: string) =>
	text
		.trim()
		.replace(/^```[a-z]*\n?/i, '')
		.replace(/\n?```$/, '')
		.trim();

export async function askPizca(
	ask: (messages: Message[]) => Promise<string>,
	system: string,
	said: string,
	retries = 2
): Promise<{ read: Read; attempts: number } | { problem: string; why: string; attempts: number }> {
	const messages: Message[] = [
		{ role: 'system', content: system },
		{ role: 'user', content: said }
	];
	let last = '';
	for (let attempt = 1; attempt <= retries + 1; attempt++) {
		const text = await ask(messages);
		try {
			return { read: readRule(codeOf(text)), attempts: attempt };
		} catch (e) {
			if (!(e instanceof PizcaError)) throw e;
			last = e.message;
			messages.push(
				{ role: 'assistant', content: text },
				{
					role: 'user',
					content: `Eso no es Pizca válido: ${e.message}. Escribe la regla entera otra vez, solo el código.`
				}
			);
		}
	}
	// Pizca's error is the AI's, in English: for the log; the person, told in theirs.
	return {
		problem: 'No la he entendido bien: prueba a decirla de otra forma.',
		why: last,
		attempts: retries + 1
	};
}
