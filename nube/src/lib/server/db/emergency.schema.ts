import { pgTable, serial, text } from 'drizzle-orm/pg-core';
import { family, familyRows } from './family.schema.ts';

/**
 * The family's own numbers in Emergencias (#794): the health centre, the home insurance, a
 * grandmother. The whole family's, its children's too. The public ones are in lib/emergency.ts,
 * and each car's assistance, in `car`.
 */
export const emergencyContact = pgTable(
	'emergency_contact',
	{
		id: serial('id').primaryKey(),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		phone: text('phone').notNull(),
		/** «De 8 a 15 h», «nº de cliente 123». */
		note: text('note')
	},
	(t) => [familyRows('emergency_contact_own', t.familyId)]
).enableRLS();
