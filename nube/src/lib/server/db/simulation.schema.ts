import { index, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';
import { family, familyRows } from './family.schema.ts';

/**
 * Energía → Simulación, kept (#232): what was chosen (offers, promotion, appliances, the rest moved),
 * as the page's query, with a name, to open it again later; worked out again then, with the bills
 * and plugs of that day. The family's, as its bills.
 */
export const energySimulation = pgTable(
	'energy_simulation',
	{
		id: serial('id').primaryKey(),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		/** «Octopus con el termo de noche». */
		name: text('name').notNull(),
		/** The page's query, without the «?»: `a_tipo=fijo&a_precio=0,12&aparato=…`. */
		query: text('query').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(t) => [
		index('energy_simulation_family_idx').on(t.familyId),
		familyRows('energy_simulation_own', t.familyId)
	]
).enableRLS();
