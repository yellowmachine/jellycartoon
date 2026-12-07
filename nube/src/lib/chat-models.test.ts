import { describe, expect, test } from 'bun:test';
import { modelLabel } from '#lib/chat.ts';

describe('modelLabel', () => {
	test('said short: «Haiku 5.5»; any other, its name', () => {
		expect(modelLabel('anthropic/claude-haiku-5.5')).toBe('Haiku 5.5');
		expect(modelLabel('anthropic/claude-sonnet-5.5')).toBe('Sonnet 5.5');
		expect(modelLabel('google/gemini-3-flash')).toBe('gemini-3-flash');
	});
});
