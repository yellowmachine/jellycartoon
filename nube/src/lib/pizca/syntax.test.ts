import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import * as ohm from 'ohm-js';
import grammar from './pizca.ohm-bundle.js';
import { readRuleSyntax, readOrderSyntax } from './syntax.ts';
import { PizcaError } from './error.ts';

describe('the grammar (#711, pizca.ohm)', () => {
	test('its bundle is generated from pizca.ohm as it is now (bun run pizca:grammar)', () => {
		const written = readFileSync(new URL('./pizca.ohm', import.meta.url), 'utf8');
		// Each rule, as it is written in each.
		const rulesOf = (g: ohm.Grammar) =>
			Object.fromEntries(Object.entries(g.rules).map(([k, r]) => [k, r.source.contents]));
		expect(rulesOf(grammar)).toEqual(rulesOf(ohm.grammar(written)));
	});

	test('the same rule with braces, `then` and without brackets: the same tree (but for where)', () => {
		const strip = (x: unknown) =>
			JSON.parse(JSON.stringify(x, (k, v) => (k === 'at' || k === 'bare' ? 0 : v)));
		const a = readRuleSyntax(
			'rule do\n  on daily(time: "08:00")\n  if night then notify("x") end\nend'
		);
		const b = readRuleSyntax('rule {\n  on daily time: "08:00"\n  if night { notify "x" }\n}');
		expect(strip(a.tree)).toEqual(strip(b.tree));
	});

	test('`x - 1` is a subtraction, `x -1` too; `[-1]` a number', () => {
		const body = (text: string) => readOrderSyntax(`now do\n${text}\nend`).tree.body[0];
		expect(body('y = x - 1')).toMatchObject({ value: { k: 'bin', op: '-' } });
		expect(body('y = x -1')).toMatchObject({ value: { k: 'bin', op: '-' } });
		expect(body('y = [-1]')).toMatchObject({ value: { k: 'list', items: [{ k: 'lit', v: -1 }] } });
	});

	test('a command reaches the end of its line; a name alone is one too', () => {
		const body = readOrderSyntax('now do\nnotify "Hecho", to: :home\nx\nx.y\nend').tree.body;
		expect(body.map((s) => (s.k === 'expr' ? s.e.k : s.k))).toEqual(['call', 'call', 'field']);
	});

	test('where it is not Pizca, said with line and column', () => {
		const why = (text: string) => {
			try {
				readRuleSyntax(text);
			} catch (e) {
				if (e instanceof PizcaError) return e.message;
				throw e;
			}
			return null;
		};
		expect(why('rule o\nend')).toBe('line 1, column 6: expected `do` or `{`, found `o`');
		expect(why('rule do\n  notify(to: )\nend')).toBe(
			'line 2, column 14: expected a value, found `)`'
		);
		expect(why('rule {\n  notify("x")\nend')).toBe('line 3, column 1: expected `}`, found `end`');
	});
});

test('the technical documentation shows pizca.ohm as it is (docs/…/tecnica/seilide/pizca.md)', () => {
	const written = readFileSync(new URL('./pizca.ohm', import.meta.url), 'utf8');
	const page = readFileSync(
		new URL('../../../../docs/src/content/docs/tecnica/seilide/pizca.md', import.meta.url),
		'utf8'
	);
	expect(page).toContain(`\n\`\`\`text\n${written}\`\`\``);
});
