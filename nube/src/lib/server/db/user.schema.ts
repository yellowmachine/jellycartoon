import { sql } from 'drizzle-orm';
import {
	date,
	integer,
	pgPolicy,
	pgTable,
	primaryKey,
	serial,
	text,
	timestamp,
	unique
} from 'drizzle-orm/pg-core';
import { user } from './auth.schema.ts';
import { adminReads, currentUser, serviceAdmin } from './family.schema.ts';

/**
 * What is a person's and of no family (#428): it goes with them when they leave or join one, with
 * nothing to do. Postgres shows only one's own rows, by `app.user_id` (`asUser`, family-scope.ts).
 */

/** A policy for all of a table's commands: only this person's rows, read or written. */
export const userRows = (name: string, userId: unknown) =>
	pgPolicy(name, {
		for: 'all',
		using: sql`${userId} = ${currentUser}`,
		withCheck: sql`${userId} = ${currentUser}`
	});

/**
 * Each person's data key: the key their secrets are encrypted with (user-secret-scope.ts), kept only
 * wrapped by the KMS, bound to them, as `family_data_key` is to a family. Made the first time a
 * secret of theirs is kept with the KMS on; without the KMS, none.
 */
export const userDataKey = pgTable(
	'user_data_key',
	{
		userId: text('user_id')
			.primaryKey()
			.references(() => user.id, { onDelete: 'cascade' }),
		/** As the KMS gave it back: its ciphertext. */
		wrapped: text('wrapped').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(t) => [userRows('user_data_key_own', t.userId)]
).enableRLS();

/** A person's secrets, by name, encrypted (user-secret-scope.ts): never the secret itself. */
export const userSecret = pgTable(
	'user_secret',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		value: text('value').notNull(),
		updatedAt: timestamp('updated_at')
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [primaryKey({ columns: [t.userId, t.name] }), userRows('user_secret_own', t.userId)]
).enableRLS();

/**
 * Their news reader (Noticias, #428, #638), by the Google Reader API: its address (Miniflux's own,
 * FreshRSS's `/api/greader.php`) and the user in it. Its login token, a secret of theirs.
 */
export const newsLink = pgTable(
	'news_link',
	{
		userId: text('user_id')
			.primaryKey()
			.references(() => user.id, { onDelete: 'cascade' }),
		url: text('url').notNull(),
		username: text('username').notNull(),
		updatedAt: timestamp('updated_at')
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [userRows('news_link_own', t.userId)]
).enableRLS();

/**
 * Which sections each person opens (/admin, «Qué usa»): how many times a day, at most once every
 * half hour (section-visits.ts), and when last. Only the section, never what was done in it; kept
 * VISITS_KEPT_DAYS. The service's administrator reads them and forgets the old ones.
 */
export const sectionVisit = pgTable(
	'section_visit',
	{
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		/** As the bar has it: `/gastos`, `/` for the home page. */
		section: text('section').notNull(),
		/** The house's day. */
		day: date('day').notNull(),
		visits: integer('visits').notNull().default(0),
		lastAt: timestamp('last_at').notNull().defaultNow()
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.section, t.day] }),
		userRows('section_visit_own', t.userId),
		adminReads('section_visit_admin_reads'),
		pgPolicy('section_visit_admin_forgets', { for: 'delete', using: serviceAdmin })
	]
).enableRLS();

/**
 * Their shortcuts (#691): pages of Seilide pinned with 📌, with what they were showing (`path` with
 * its query: Consumo with its plug), on their home page. Theirs only; a page of their family's that
 * they no longer reach just does not open.
 */
export const shortcut = pgTable(
	'shortcut',
	{
		id: serial('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		/** Inside Seilide: `/enchufes/temperatura`, `/enchufes/consumo?enchufe=3` (lib/shortcuts.ts). */
		path: text('path').notNull(),
		/** What it says under its icon: the page's own title when pinned, renamed in Ajustes. */
		name: text('name').notNull(),
		/** Its own picture, instead of its section's icon: a station's logo (#691, phase 3). */
		icon: text('icon'),
		/** Its order on their home page, from 0. */
		position: integer('position').notNull().default(0),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(t) => [unique('shortcut_user_path').on(t.userId, t.path), userRows('shortcut_own', t.userId)]
).enableRLS();
