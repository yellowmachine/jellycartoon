import { sql } from 'drizzle-orm';
import {
	boolean,
	foreignKey,
	integer,
	pgPolicy,
	pgTable,
	text,
	timestamp
} from 'drizzle-orm/pg-core';
import { familyPerson } from './agenda.schema.ts';
import { user } from './auth.schema.ts';
import { currentUser, family, familyMember, familyRows, wholeFamily } from './family.schema.ts';
import { kidGuardian } from './kids.schema.ts';

const adult = sql`exists (select 1 from ${familyMember} where ${familyMember.userId} = ${currentUser} and ${familyMember.role} <> 'peque')`;

/**
 * Who fills it in, changes it and deletes it: a grown-up, their own; a child's, or that of someone
 * without an account, its adults (kid_guardian), or every grown-up if it has none, as Medicación's.
 */
const caredFor = (personId: unknown) => sql`exists (
	select 1 from ${familyPerson}
	left join ${familyMember} on ${familyMember.userId} = ${familyPerson.userId}
	where ${familyPerson.id} = ${personId} and (
		(${familyPerson.userId} = ${currentUser} and ${familyMember.role} <> 'peque')
		or ((${familyPerson.userId} is null or ${familyMember.role} = 'peque') and ${adult} and (
			exists (select 1 from ${kidGuardian} where ${kidGuardian.kidId} = ${familyPerson.userId} and ${kidGuardian.guardianId} = ${currentUser})
			or not exists (select 1 from ${kidGuardian} where ${kidGuardian.kidId} = ${familyPerson.userId})
		))
	))`;

const theirOwn = (personId: unknown) =>
	sql`exists (select 1 from ${familyPerson} where ${familyPerson.id} = ${personId} and ${familyPerson.userId} = ${currentUser})`;

/**
 * Each person's «Ficha de salud» (#797): lib/health.ts, sealed whole with the family's key (only
 * with the KMS, health.ts), so that the database says only who has one. Postgres itself shows it
 * to nobody but who cares for them, a child to itself, and the other grown-ups if `shared`: never
 * to a house's or a satellite's key.
 */
export const healthCard = pgTable(
	'health_card',
	{
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		personId: integer('person_id').primaryKey(),
		card: text('card').notNull(),
		/** The other grown-ups of the family see it too; not by default. */
		shared: boolean('shared').notNull().default(false),
		/** Who agreed to keep it, and when: health data. */
		consentBy: text('consent_by').references(() => user.id, { onDelete: 'set null' }),
		consentAt: timestamp('consent_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(t) => [
		foreignKey({
			name: 'health_card_person_fk',
			columns: [t.familyId, t.personId],
			foreignColumns: [familyPerson.familyId, familyPerson.id]
		}).onDelete('cascade'),
		familyRows('health_card_own', t.familyId),
		pgPolicy('health_card_reads', {
			as: 'restrictive',
			for: 'select',
			using: sql`(${wholeFamily} or ${caredFor(t.personId)} or ${theirOwn(t.personId)} or (${t.shared} and ${adult}))`
		}),
		pgPolicy('health_card_adds', {
			as: 'restrictive',
			for: 'insert',
			withCheck: caredFor(t.personId)
		}),
		pgPolicy('health_card_changes', {
			as: 'restrictive',
			for: 'update',
			using: caredFor(t.personId),
			withCheck: caredFor(t.personId)
		}),
		pgPolicy('health_card_deletes', {
			as: 'restrictive',
			for: 'delete',
			using: caredFor(t.personId)
		})
	]
).enableRLS();
