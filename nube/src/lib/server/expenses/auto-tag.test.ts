import { beforeAll, expect, mock, test } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from '#lib/server/db/schema.ts';
import { expense, expenseLine, expenseTagRule, family } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { ownTagOf } from 'comun/expenses.ts';
import { autoTagSchema, tagsFromAnswer } from './auto-tag-parse.ts';
import { appRole } from '../test-roles.ts';

/** Etiquetas por la IA (#459, phase 4) on a real Postgres (PGlite, in memory). */
const db = drizzle(new PGlite(), { schema });
const kitchenOf = (familyId: string): Kitchen => ({
	familyId,
	userId: null,
	run: (fn) =>
		db.transaction(async (tx) => {
			await tx.execute(sql`set local role app_user`);
			await tx.execute(sql`select set_config('app.family_id', ${familyId}, true)`);
			return fn(tx);
		})
});
const a = kitchenOf('A');

/**
 * What the AI was asked, and what it answers: «barra…» is Pan, «agua…» is Agua if offered, the
 * rest none.
 */
const asked: string[] = [];
mock.module('#lib/server/openrouter.ts', () => ({
	completeJson: async ({ prompt, schema }: { prompt: string; schema: unknown }) => {
		asked.push(prompt);
		const names = JSON.stringify(schema);
		const texts = prompt.split('Textos:\n')[1]!.split('\n');
		return {
			lines: texts.map((line, i) => {
				const text = line.replace(/^\d+\. /, '').toLowerCase();
				const tag = text.startsWith('barra')
					? 'Pan'
					: text.startsWith('agua') && names.includes('"Agua"')
						? 'Agua'
						: null;
				return { n: i + 1, tag };
			})
		};
	}
}));
mock.module('#lib/server/family-settings.ts', () => ({ openRouterKey: async () => 'clave' }));
mock.module('#lib/server/fridge.ts', () => ({
	houseKitchen: (familyId: string) => kitchenOf(familyId)
}));

const { autoTagMissing, pendingTexts } = await import('./auto-tag.ts');
const { approveTags, aiTagged, ownTags, tagLine, tagLines } = await import('./own-tags.ts');

async function receipt(familyId: string, lines: string[]) {
	const [e] = await db
		.insert(expense)
		.values({
			familyId,
			date: '2026-12-01',
			store: 'Súper',
			category: 'Comida',
			total: 100,
			source: 'mano'
		})
		.returning();
	await db
		.insert(expenseLine)
		.values(
			lines.map((text, position) => ({ familyId, expenseId: e!.id, position, text, amount: 50 }))
		);
}

/** The texts in the last thing the AI was asked. */
const lastAsked = () =>
	asked
		.at(-1)!
		.split('Textos:\n')[1]!
		.split('\n')
		.map((l) => l.replace(/^\d+\. /, ''));

beforeAll(async () => {
	await migrate(db, { migrationsFolder: `${import.meta.dir}/../../../../drizzle` });
	await appRole(db);
	await db.insert(family).values([
		{ id: 'A', name: 'Casa A' },
		{ id: 'B', name: 'Casa B' }
	]);
	await receipt('A', ['BARRA PICOS', 'BARRA INTEGRAL', 'AGUA BEZOYA', 'DETERGENTE']);
	await receipt('B', ['BARRA RUSTICA']);
});

test('the schema: the tags by name, or null beside them through anyOf', () => {
	const item = autoTagSchema(['Pan']).properties.lines.items.properties.tag;
	expect(item).toEqual({ anyOf: [{ type: 'string', enum: ['Pan'] }, { type: 'null' }] });
});

test('the answer: a name not there or a number out of the batch, left out', () => {
	const tags = [{ id: 1, name: 'Pan', examples: [] }];
	const texts = [
		{ key: 'barra', text: 'BARRA' },
		{ key: 'lejia', text: 'LEJIA' },
		{ key: 'sal', text: 'SAL' }
	];
	const { tagged, none } = tagsFromAnswer(tags, texts, {
		lines: [
			{ n: 1, tag: 'Pan' },
			{ n: 2, tag: 'Limpieza' },
			{ n: 9, tag: 'Pan' }
		]
	});
	expect([...tagged]).toEqual([['barra', 1]]);
	// «sal», not answered: neither tagged nor seen, asked again next time.
	expect(none).toEqual(['lejia']);
	expect(tagsFromAnswer(tags, texts, null).tagged.size).toBe(0);
});

test('with no tag, nothing is asked', async () => {
	expect(await pendingTexts(a)).toEqual([]);
	await autoTagMissing('A');
	expect(asked).toEqual([]);
});

test('the AI tags with the family tags only, marked as its own; the rest is seen', async () => {
	await tagLine(a, 'BARRA PICOS', { name: 'Pan' });
	expect((await pendingTexts(a)).map((t) => t.key).sort()).toEqual([
		'agua bezoya',
		'barra integral',
		'detergente'
	]);
	await autoTagMissing('A');
	expect(lastAsked().sort()).toEqual(['AGUA BEZOYA', 'BARRA INTEGRAL', 'DETERGENTE']);
	// The person's text, shown as an example of the tag.
	expect(asked.at(-1)).toContain('- Pan (por ejemplo: «barra picos»)');
	const own = await ownTags(a);
	expect(ownTagOf(own, 'BARRA INTEGRAL')?.name).toBe('Pan');
	expect(own.tags.map((t) => t.name)).toEqual(['Pan']);
	expect(await aiTagged(a)).toEqual(['barra integral']);
	// Looked at: not asked again.
	expect(await pendingTexts(a)).toEqual([]);
	await autoTagMissing('A');
	expect(asked.length).toBe(1);
});

test('another family is not touched', async () => {
	const b = await kitchenOf('B').run((tx) => tx.select().from(expenseTagRule));
	expect(b).toEqual([]);
});

test('a newer tag, and the texts seen with none are asked again', async () => {
	await tagLine(a, 'AGUA FONT VELLA', { name: 'Agua' });
	expect((await pendingTexts(a)).map((t) => t.key).sort()).toEqual(['agua bezoya', 'detergente']);
	await autoTagMissing('A');
	expect(ownTagOf(await ownTags(a), 'AGUA BEZOYA')?.name).toBe('Agua');
	expect((await aiTagged(a)).sort()).toEqual(['agua bezoya', 'barra integral']);
});

test('taken as right, or changed by a person: no longer the AI’s', async () => {
	expect(await approveTags(a, ['Barra integral', 'DETERGENTE'])).toBe(1);
	await tagLines(a, ['AGUA BEZOYA'], { name: 'Pan' });
	expect(await aiTagged(a)).toEqual([]);
	// A person's choice the AI never touches: not pending.
	expect(await pendingTexts(a)).toEqual([]);
});

test('left with none by a person: the AI does not tag it again', async () => {
	await tagLine(a, 'BARRA INTEGRAL', null);
	expect(await pendingTexts(a)).toEqual([]);
	await autoTagMissing('A');
	expect(ownTagOf(await ownTags(a), 'BARRA INTEGRAL')).toBeNull();
});
