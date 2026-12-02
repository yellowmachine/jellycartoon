import { date, index, integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from './auth.schema.ts';
import { family, familyRows, onlyTheirs } from './family.schema.ts';
import { rule } from './rule.schema.ts';

/**
 * What the family asked the voice to remember («la llave de repuesto está en la maceta»), to
 * answer with it later (memory.ts). A person's, only theirs: no one else sees it, not even the
 * family's administrator; without a person, the whole house's.
 */
export const memory = pgTable(
	'memory',
	{
		id: serial('id').primaryKey(),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		/** Whose; null, the house's (said on a satellite, or for everyone). */
		userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
		/** As it is to be told: «La llave de repuesto está en la maceta de la entrada». */
		text: text('text').notNull(),
		/** Folded, to find it by the words of a question. */
		words: jsonb('words').$type<string[]>().notNull(),
		/** Its first day («a partir del lunes…»), in the family's time zone; null, from now. */
		fromDay: date('from_day'),
		/** Its last day («hasta el viernes…»): then forgotten; null, for good. */
		untilDay: date('until_day'),
		/** Deduced by a rule (#331, phase 4: «si pongo la lavadora, hay ropa tendida»), and why. */
		ruleId: integer('rule_id').references(() => rule.id, { onDelete: 'set null' }),
		because: text('because'),
		/**
		 * Where it came from, if not asked with «recuerda»: a rule's deduction, a Telegram message
		 * kept from the «Buzón» (only those of before #553), or what was said to the voice (#331,
		 * phase 6).
		 */
		source: text('source', { enum: ['regla', 'telegram', 'conversacion'] }),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(t) => [
		index('memory_family_user_idx').on(t.familyId, t.userId),
		familyRows('memory_own', t.familyId),
		// Only theirs, by Postgres too (#682); the house's, everyone's.
		...onlyTheirs('memory_theirs', t.userId)
	]
).enableRLS();
