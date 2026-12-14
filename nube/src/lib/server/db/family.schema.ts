import { sql, type SQL } from 'drizzle-orm';
import {
	boolean,
	index,
	jsonb,
	pgPolicy,
	pgTable,
	text,
	timestamp,
	uniqueIndex
} from 'drizzle-orm/pg-core';
import type { SubtitleStyle } from 'comun/subtitle-style.ts';
import type { ChargeNotices } from '#lib/charges.ts';
import type { SummaryChoice } from '#lib/summary.ts';
import { user } from './auth.schema.ts';

/**
 * Many families in one app (#253): every table of theirs has its `family_id`, and Postgres' own
 * row-level security keeps each to its own rows. The app enters as a role that is not the tables'
 * owner (scripts/init-db.sh), and `withFamily` (family.ts) says, for one transaction, who is asking
 * and from which family: without that, these tables give nothing. A filter forgotten in a query
 * cannot show another family's rows.
 */

/** Set by `withFamily` for its transaction only; empty outside one. */
export const currentFamily = sql`nullif(current_setting('app.family_id', true), '')`;
export const currentUser = sql`nullif(current_setting('app.user_id', true), '')`;

/** Set by `adminScope` (admin-scope.ts), for the service's administrator's counts in /admin. */
export const serviceAdmin = sql`current_setting('app.is_admin', true) = 'true'`;

/** What /admin counts of a table (admin-scope.ts): read only, every family's. */
export const adminReads = (name: string) => pgPolicy(name, { for: 'select', using: serviceAdmin });

/** A policy for all of a table's commands: only its family's rows, read or written. */
export const familyRows = (name: string, familyId: unknown) =>
	pgPolicy(name, {
		for: 'all',
		using: sql`${familyId} = ${currentFamily}`,
		withCheck: sql`${familyId} = ${currentFamily}`
	});

/**
 * Set by `asWholeFamily` (family-scope.ts) only: the clock's jobs, which go through everyone's rows
 * (the rules, learning from what was heard, forgetting the old). Never by a request with a house's
 * or a satellite's key: those see the house's rows, not each person's (#682).
 */
export const wholeFamily = sql`current_setting('app.whole_family', true) = 'true'`;

/**
 * What is a person's inside their family (#682): Postgres shows it only to them, besides the
 * house's rows (no person) and the clock's jobs. Restrictive, so it goes with `familyRows` by AND:
 * their family's, and theirs. One policy per command, as reading may be wider than changing:
 * `alsoSeen`, who else may read it (a note shared with the house), never change nor delete it;
 * `othersMayAdd`, the family may leave rows for someone (a message for Ana), never read theirs;
 * `privateWhen`, only the rows that hold it are theirs, the rest the whole family's for all (a
 * planned trip, private or not).
 */
export const onlyTheirs = (
	name: string,
	userId: unknown,
	{
		alsoSeen,
		othersMayAdd = false,
		privateWhen
	}: { alsoSeen?: SQL; othersMayAdd?: boolean; privateWhen?: SQL } = {}
) => {
	const own = sql`${userId} is null or ${userId} = ${currentUser} or ${wholeFamily}`;
	const theirs = privateWhen ? sql`(not (${privateWhen}) or ${own})` : sql`(${own})`;
	return [
		pgPolicy(`${name}_reads`, {
			as: 'restrictive',
			for: 'select',
			using: alsoSeen ? sql`(${theirs} or ${alsoSeen})` : theirs
		}),
		...(othersMayAdd
			? []
			: [pgPolicy(`${name}_adds`, { as: 'restrictive', for: 'insert', withCheck: theirs })]),
		pgPolicy(`${name}_changes`, {
			as: 'restrictive',
			for: 'update',
			using: theirs,
			withCheck: theirs
		}),
		pgPolicy(`${name}_deletes`, { as: 'restrictive', for: 'delete', using: theirs })
	];
};

export const family = pgTable(
	'family',
	{
		id: text('id').primaryKey(),
		name: text('name').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(t) => [familyRows('family_own', t.id), adminReads('family_admin_reads')]
).enableRLS();

/**
 * Who is in which family: one each, for now. Its administrator manages its people and its house;
 * the service's administrator, who lets families in, is not one of these (scripts/crear-familia.ts).
 */
export const familyMember = pgTable(
	'family_member',
	{
		userId: text('user_id')
			.primaryKey()
			.references(() => user.id, { onDelete: 'cascade' }),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		role: text('role', { enum: ['admin', 'member', 'peque'] })
			.notNull()
			.default('member'),
		/** «Cómo quieres que te hable la voz», theirs; null, none. */
		voiceStyle: text('voice_style'),
		/** Their colours (Ajustes, comun/themes.ts); null or unknown, the default. */
		theme: text('theme'),
		/** «Guardar mis viajes» (Viajes): the road mode keeps where they went. */
		recordTrips: boolean('record_trips').notNull().default(false),
		/** «Mostrar el gasto en IA bajo la cabecera» (Ajustes, #193). */
		spendLine: boolean('spend_line').notNull().default(false),
		/** «Accesos directos» (#691) also under the header, on every page, as icons only. */
		shortcutBar: boolean('shortcut_bar').notNull().default(false),
		/** «Cómo te aviso» (Ajustes, #331): the messages left for them by email too. */
		inboxByEmail: boolean('inbox_by_email').notNull().default(false),
		/** How their subtitles look (Ajustes, comun/subtitle-style.ts); unset choices, the default. */
		subtitleStyle: jsonb('subtitle_style').$type<Partial<SubtitleStyle>>(),
		/**
		 * «Guardar lo que veo», as their house says it (#421): off, what they listen to here is not
		 * counted for Estadísticas. Children's always is.
		 */
		keepHistory: boolean('keep_history').notNull().default(true),
		/**
		 * «Botón de llamar siempre a mano» (#330): the big green phone at the bottom right of every page,
		 * for grandparents. Off by default; they or another adult of the family turn it on.
		 */
		callButton: boolean('call_button').notNull().default(false),
		/** Who it calls (#330): up to three of the family's accounts; one alone is called with a tap. */
		callFavorites: jsonb('call_favorites').$type<string[]>().notNull().default([]),
		/**
		 * «Mi barra» (Ajustes → Para mí, nav.ts): the sections they took out of their own bar, among
		 * those the family has; one not here, out. Children have none: theirs is the family's.
		 */
		sections: jsonb('sections').$type<Record<string, boolean>>().notNull().default({}),
		/**
		 * «De dónde sale la música» (Ajustes → Para mí, #534): the house's or the family's own bucket,
		 * when there are both (music-source.ts); null, the house's.
		 */
		musicSource: text('music_source').$type<'casa' | 'propia'>(),
		/** And where Juegos' games come from (#564), the same way (game-source.ts); null, the house's. */
		gameSource: text('game_source').$type<'casa' | 'propia'>(),
		/** «Cargos que vienen» (Ajustes → Para mí, charges.ts): their usual, and those they closed. */
		chargeNotices: jsonb('charge_notices').$type<Partial<ChargeNotices>>().notNull().default({}),
		/** «Resumen» (Ajustes → Para mí, summary.ts): its card, and the blocks they took out. */
		summary: jsonb('summary').$type<Partial<SummaryChoice>>().notNull().default({}),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(t) => [
		index('family_member_family_idx').on(t.familyId),
		familyRows('family_member_own', t.familyId),
		// One's own row, before knowing one's family: how `withFamily` finds it.
		pgPolicy('family_member_self', { for: 'select', using: sql`${t.userId} = ${currentUser}` })
	]
).enableRLS();

/**
 * The family's house (jellycartoon): where its APIs are reached from outside (MEDIA_HOST, through
 * the rathole tunnel) and the key it gave the cloud (Ajustes → Casa → «La nube»), kept encrypted
 * (secret-box.ts). Without one, a family uses only the cloud.
 */
export const house = pgTable(
	'house',
	{
		familyId: text('family_id')
			.primaryKey()
			.references(() => family.id, { onDelete: 'cascade' }),
		url: text('url').notNull(),
		key: text('key').notNull(),
		/**
		 * jellycartoon's own address (its ORIGIN), for the bar's sections that are the house's: only
		 * reached at home or through its VPN. Optional.
		 */
		webUrl: text('web_url'),
		updatedAt: timestamp('updated_at')
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [familyRows('house_own', t.familyId), adminReads('house_admin_reads')]
).enableRLS();

/**
 * The family's music house (#762): a second jellycartoon, the one that feeds the snapserver some of
 * its satellites play from (a Raspberry with the music's disk). Not reached from outside: its
 * satellites in the same network call it for Seilide (music-house.ts). Its address there, the key
 * it gave (sealed, as the house's) and its snapserver, as the satellites have it in Ajustes.
 */
export const musicHouse = pgTable(
	'music_house',
	{
		familyId: text('family_id')
			.primaryKey()
			.references(() => family.id, { onDelete: 'cascade' }),
		url: text('url').notNull(),
		key: text('key').notNull(),
		snapserver: text('snapserver').notNull(),
		updatedAt: timestamp('updated_at')
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [familyRows('music_house_own', t.familyId), adminReads('music_house_admin_reads')]
).enableRLS();

/** Set by invitation-scope.ts and family-join-scope.ts while a link is open: the token it carries. */
const currentInvitationToken = sql`nullif(current_setting('app.invitation_token', true), '')`;
/** Set by invitation-scope.ts and account-deletion-scope.ts: the email asked about, in lower case. */
const currentInvitationEmail = sql`nullif(current_setting('app.invitation_email', true), '')`;

/**
 * An invitation: a link with its own token, for one email, that lapses after 7 days (invitation.ts).
 * Into a family, with a role; or, with no family, to make one's own and administer it (a family let
 * in from the waiting list, /admin/lista-de-espera). Read before having a family, so row-level
 * security by what each one brings (#682): its family, the link's token, the email asked about
 * (one open per email, whichever family: also to sign up and to delete one's account), and the
 * service's administrator making a new family's.
 */
export const invitation = pgTable(
	'invitation',
	{
		id: text('id').primaryKey(),
		email: text('email').notNull(),
		/** Opaque and unique: the link's `/invitacion/<token>`. A new one on sending it again. */
		token: text('token')
			.notNull()
			.unique()
			.default(sql`gen_random_uuid()::text`),
		/** None: a new family, theirs, named on accepting. */
		familyId: text('family_id').references(() => family.id, { onDelete: 'cascade' }),
		role: text('role', { enum: ['admin', 'member'] })
			.notNull()
			.default('member'),
		invitedBy: text('invited_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		expiresAt: timestamp('expires_at')
			.notNull()
			.default(sql`now() + interval '7 days'`),
		/** Accepted. */
		usedAt: timestamp('used_at'),
		cancelledAt: timestamp('cancelled_at')
	},
	(t) => [
		// One open invitation per email; a used or cancelled one does not stop another.
		uniqueIndex('invitation_open_email_idx')
			.on(sql`lower(${t.email})`)
			.where(sql`${t.usedAt} is null and ${t.cancelledAt} is null`),
		familyRows('invitation_own', t.familyId),
		// The link's page, accepting it and joining with it.
		pgPolicy('invitation_by_token', {
			for: 'select',
			using: sql`${t.token} = ${currentInvitationToken}`
		}),
		pgPolicy('invitation_accept', {
			for: 'update',
			using: sql`${t.token} = ${currentInvitationToken}`,
			withCheck: sql`${t.token} = ${currentInvitationToken}`
		}),
		// The email asked about: read, renewed or cancelled whichever family's; never added this way.
		pgPolicy('invitation_by_email_reads', {
			for: 'select',
			using: sql`lower(${t.email}) = ${currentInvitationEmail}`
		}),
		pgPolicy('invitation_by_email_changes', {
			for: 'update',
			using: sql`lower(${t.email}) = ${currentInvitationEmail}`,
			withCheck: sql`lower(${t.email}) = ${currentInvitationEmail}`
		}),
		pgPolicy('invitation_by_email_deletes', {
			for: 'delete',
			using: sql`lower(${t.email}) = ${currentInvitationEmail}`
		}),
		// To make a family of one's own: only the service's administrator invites to it.
		pgPolicy('invitation_new_family', {
			for: 'insert',
			withCheck: sql`${t.familyId} is null and ${serviceAdmin}`
		})
	]
).enableRLS();

/**
 * The keys the family gives its house (jellycartoon), for it to write on the family's fridge and
 * read its recipes (its voice, its TV): made in Ajustes and pasted into jellycartoon. Only their
 * SHA-256 is kept. Found by it before knowing the family: Postgres shows the row whose hash the
 * request presented (`app.key_hash`, house-keys.ts), and otherwise only the family's own.
 */
export const houseKey = pgTable(
	'house_key',
	{
		id: text('id').primaryKey(),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		hash: text('hash').notNull().unique(),
		/** How it starts, to tell one from another. */
		start: text('start').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		lastUsedAt: timestamp('last_used_at')
	},
	(t) => [
		familyRows('house_key_own', t.familyId),
		pgPolicy('house_key_by_hash', {
			for: 'select',
			using: sql`${t.hash} = nullif(current_setting('app.key_hash', true), '')`
		})
	]
).enableRLS();

/** Set by family-links.ts while a link's page is open: the token its address carries. */
const currentLinkToken = sql`nullif(current_setting('app.link_token', true), '')`;

/**
 * Two families linked (#464), each still closed: only what is chosen crosses, for now that their
 * adults call each other. An adult of one invites with a link (its token), and an adult of the
 * other accepts it: then `to_family_id` is theirs and the token goes. In pairs, never chained.
 * Either family removes it, and it stops at once; each keeps its own calls.
 */
export const familyLink = pgTable(
	'family_link',
	{
		id: text('id').primaryKey(),
		/** The family that invited. */
		fromFamilyId: text('from_family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		/** The family that accepted; none while the link waits. */
		toFamilyId: text('to_family_id').references(() => family.id, { onDelete: 'cascade' }),
		/** The link's `/vincular/<token>`, while it waits; gone once accepted. */
		token: text('token').unique(),
		invitedBy: text('invited_by').references(() => user.id, { onDelete: 'set null' }),
		acceptedBy: text('accepted_by').references(() => user.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		expiresAt: timestamp('expires_at').notNull(),
		acceptedAt: timestamp('accepted_at')
	},
	(t) => [
		// One link per pair, whichever invited.
		uniqueIndex('family_link_pair_idx')
			.on(
				sql`least(${t.fromFamilyId}, ${t.toFamilyId})`,
				sql`greatest(${t.fromFamilyId}, ${t.toFamilyId})`
			)
			.where(sql`${t.toFamilyId} is not null`),
		index('family_link_to_idx').on(t.toFamilyId),
		pgPolicy('family_link_own', {
			for: 'all',
			using: sql`${currentFamily} in (${t.fromFamilyId}, ${t.toFamilyId})`,
			withCheck: sql`${currentFamily} in (${t.fromFamilyId}, ${t.toFamilyId})`
		}),
		// The other family, with the link's address: to read what it invites to, and accept it.
		pgPolicy('family_link_by_token', {
			for: 'select',
			using: sql`${t.token} = ${currentLinkToken}`
		}),
		pgPolicy('family_link_accept', {
			for: 'update',
			using: sql`${t.token} = ${currentLinkToken} and ${t.toFamilyId} is null`,
			withCheck: sql`${t.toFamilyId} = ${currentFamily}`
		})
	]
).enableRLS();
