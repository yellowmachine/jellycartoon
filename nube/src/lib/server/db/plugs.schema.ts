import { sql } from 'drizzle-orm';
import {
	boolean,
	doublePrecision,
	index,
	integer,
	jsonb,
	pgPolicy,
	pgTable,
	primaryKey,
	real,
	serial,
	text,
	timestamp
} from 'drizzle-orm/pg-core';
import type { SwitchCause } from '#lib/plug-cause.ts';
import { family, familyRows } from './family.schema.ts';

/**
 * Smart plugs (#396): Shelly Gen2+ plugs that connect by themselves to Seilide through their
 * outbound WebSocket (`wss://…/api/enchufe/<token>`), so nothing is installed at home. Each is known
 * by its token, kept only as its SHA-256, as the satellites' keys.
 */
export const plug = pgTable(
	'plug',
	{
		id: text('id').primaryKey(),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		/** As the family calls it: «Lámpara del salón». */
		name: text('name').notNull(),
		/** What is plugged in (#396): its icon, and the termo's advice. */
		kind: text('kind', {
			enum: ['lampara', 'lavadora', 'termo', 'nevera', 'tele', 'otro']
		}).notNull(),
		/**
		 * How what it uses can be moved to other hours (Energía → Simulación, plug-load.ts): a whole
		 * cycle (a washing machine), spread over hours (a water heater) or fixed (a fridge). Null, by
		 * its kind.
		 */
		load: text('load', { enum: ['ciclo', 'repartible', 'fijo'] }),
		/** Its token's SHA-256: the token itself is shown once, inside the address. */
		hash: text('hash').notNull().unique(),
		/** The Shelly's own id («shellyplugmg3-9070696e4874»), once it has connected. */
		deviceId: text('device_id'),
		/** Its model («S3PL-30110EU»), once it has connected. */
		model: text('model'),
		/**
		 * Its address in the home's wifi («192.168.68.57»), as it said on connecting (Wifi.GetStatus):
		 * a link to its own page, for who runs the family. Null, not known.
		 */
		ip: text('ip'),
		/** On or off, as last told; null, never connected. */
		output: boolean('output'),
		/**
		 * What last switched it on or off, and why (plug-cause.ts): a rule, its schedule, the app, the
		 * voice, by hand… For its card; null, not known.
		 */
		lastSwitch: jsonb('last_switch').$type<SwitchCause>(),
		/** Watts, as last told. */
		power: real('power'),
		/** Its own energy counter, in Wh, as last told: what each hour used comes from its rise. */
		energyWh: doublePrecision('energy_wh'),
		/**
		 * «En pausa» (#396, a water heater in summer): off, and its schedules off; since when. A long
		 * pause ends with a long heat, against legionella.
		 */
		paused: boolean('paused').notNull().default(false),
		pausedAt: timestamp('paused_at'),
		/** That long heat, on until then; null, none. */
		heatUntil: timestamp('heat_until'),
		/**
		 * «Que no se encienda solo esta tarde» (#557): its schedules' «on» jobs off from `skipFrom` to
		 * `skipUntil` (their «off» jobs keep running: never left on); null, none. One at a time.
		 */
		skipFrom: timestamp('skip_from'),
		skipUntil: timestamp('skip_until'),
		/**
		 * «Esta noche de 1:00 a 5:00 en vez de su horario» (#741): through its skip, on, by two jobs
		 * of the plug's own for that day; false, a plain skip. A night at most (`MAX_WINDOW_MS`).
		 */
		skipOn: boolean('skip_on').notNull().default(false),
		/**
		 * On from then, if after its skip starts (#741, «una hora más tarde»): the skip starts with its
		 * schedule's run, or that run would switch it on first; null, from the skip's start.
		 */
		windowFrom: timestamp('window_from'),
		/**
		 * «Con candado»: not switched on or off from Seilide (the card, the voice), nor paused, nor
		 * given new schedules, against a slip (an office computer, measured only). Its schedules keep
		 * going: they were set on purpose.
		 */
		locked: boolean('locked').notNull().default(false),
		/**
		 * «Al volver la luz» (lib/plugs.ts POWER_ON): what the plug does after a power cut. Null, by
		 * its kind (powerOnDefault).
		 */
		powerOn: text('power_on', { enum: ['como_estaba', 'encendido', 'apagado'] }),
		/**
		 * What the Shelly itself has (its `initial_state`: restore_last, on, off, match_input…), as it
		 * said on connecting; null, not known.
		 */
		powerOnNow: text('power_on_now'),
		/**
		 * A temperature sensor's (#508): the one of «la casa», for the rules that say «si en casa hay
		 * menos de 15 grados» (#557). One per family at most (setHomeSensor).
		 */
		home: boolean('home').notNull().default(false),
		/**
		 * Its notices (#396, phase 3), set by its kind when added: a washing machine done, a fridge
		 * stopped, gone without connection (the power or the wifi), on longer than these hours (null,
		 * never); and said out loud by the satellites too.
		 */
		notifyDone: boolean('notify_done').notNull().default(false),
		notifyStopped: boolean('notify_stopped').notNull().default(false),
		notifyOffline: boolean('notify_offline').notNull().default(false),
		notifyOnHours: integer('notify_on_hours'),
		notifyAloud: boolean('notify_aloud').notNull().default(false),
		/**
		 * The satellite it comes through (#643), its fingerprint, as it last said: its plug rules go
		 * there (#651), also while it is not connected. Null, never through one.
		 */
		satelliteFp: text('satellite_fp'),
		/** The ids of the plug's own schedule jobs that are Seilide's: only these it rewrites. */
		scheduleJobs: integer('schedule_jobs')
			.array()
			.notNull()
			.default(sql`'{}'`),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		lastSeenAt: timestamp('last_seen_at')
	},
	(t) => [
		familyRows('plug_own', t.familyId),
		pgPolicy('plug_by_hash', {
			for: 'select',
			using: sql`${t.hash} = nullif(current_setting('app.key_hash', true), '')`
		})
	]
).enableRLS();

/** What each plug used, hour by hour (the hour's start), in Wh: today's, the month's. */
export const plugEnergy = pgTable(
	'plug_energy',
	{
		plugId: text('plug_id')
			.notNull()
			.references(() => plug.id, { onDelete: 'cascade' }),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		hour: timestamp('hour').notNull(),
		wh: real('wh').notNull().default(0),
		/**
		 * Looked at (energy-fix.ts): taken out as impossible or wrong (`wh` 0), corrected by hand, or
		 * said to be right. Null, as it came.
		 */
		mark: text('mark', { enum: ['sin_dato', 'corregido', 'confirmado'] }),
		/** As it came, taken out or corrected. */
		rawWh: real('raw_wh')
	},
	(t) => [
		primaryKey({ columns: [t.plugId, t.hour] }),
		index('plug_energy_family_hour_idx').on(t.familyId, t.hour),
		familyRows('plug_energy_own', t.familyId)
	]
).enableRLS();

/**
 * When each plug goes on and off by itself (#396): on these days (0 Sunday … 6 Saturday, as the
 * plug's cron), from `start` to `end` («HH:MM»); ending before it starts, the next day. Written to
 * the plug as its own schedule jobs, so it keeps them without Seilide or internet.
 */
export const plugSchedule = pgTable(
	'plug_schedule',
	{
		id: serial('id').primaryKey(),
		plugId: text('plug_id')
			.notNull()
			.references(() => plug.id, { onDelete: 'cascade' }),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		days: integer('days').array().notNull(),
		start: text('start').notNull(),
		end: text('end').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(t) => [index('plug_schedule_plug_idx').on(t.plugId), familyRows('plug_schedule_own', t.familyId)]
).enableRLS();

/**
 * What each sensor read (#508, a Shelly H&T): its temperature, humidity and battery, at the moment
 * it woke to send them (every 10 minutes on USB, or when they change). Kept on the plug row it was
 * added as: the same token and connection.
 */
export const plugReading = pgTable(
	'plug_reading',
	{
		plugId: text('plug_id')
			.notNull()
			.references(() => plug.id, { onDelete: 'cascade' }),
		familyId: text('family_id')
			.notNull()
			.references(() => family.id, { onDelete: 'cascade' }),
		at: timestamp('at').notNull(),
		/** °C; null, it could not read it (out of range, or failed). */
		tempC: real('temp_c'),
		/** Relative humidity, in %. */
		humidity: real('humidity'),
		/** Its battery, in %; null, it did not say. */
		battery: integer('battery'),
		/** Powered by USB. */
		external: boolean('external')
	},
	(t) => [
		primaryKey({ columns: [t.plugId, t.at] }),
		index('plug_reading_family_at_idx').on(t.familyId, t.at),
		familyRows('plug_reading_own', t.familyId)
	]
).enableRLS();
