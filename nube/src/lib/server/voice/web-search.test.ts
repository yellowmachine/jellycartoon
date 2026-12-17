import { describe, expect, test } from 'bun:test';
import { chatWebTool, webSearchTool } from './web-search.ts';

const queryOf = (tool: ReturnType<typeof webSearchTool>) =>
	(tool.function.parameters as { properties: { query: { description: string } } }).properties.query
		.description;

describe('what is searched', () => {
	test('never anything private, by voice as in Preguntar', () => {
		for (const tool of [webSearchTool(), chatWebTool()])
			expect(queryOf(tool)).toContain('Nunca nombres de la familia');
	});

	test('with the family’s words for searching, for the query to carry their webs and town', () => {
		const hints = 'Baloncesto: nba.com. Vivimos en Vélez-Rubio.';
		for (const tool of [webSearchTool(hints), chatWebTool(hints)])
			expect(queryOf(tool)).toContain(`«${hints}»`);
		expect(queryOf(webSearchTool('  '))).not.toContain('Lo que la familia pide');
	});
});
