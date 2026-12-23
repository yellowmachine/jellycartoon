import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { inbox } from '#lib/server/db/schema.ts';
import type { ExpenseCategory } from 'comun/expenses.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import type { PushMessage } from '#lib/server/push.ts';
import type { RuleAct } from '#lib/rules.ts';
import type { PathCheck } from '#lib/server/rule-check.ts';

/**
 * The «Buzón» in the database (#331): what inbox.ts tells each one, kept, read and taken out. Apart
 * from the telling (phones, email), to be tried on its own. Each one's only theirs: the family's
 * row-level security keeps families apart, and these queries, its people.
 */

export type InboxKind =
	| 'agenda'
	| 'alarma'
	| 'medicacion'
	| 'deberes'
	| 'voz'
	| 'recado'
	| 'regla'
	| 'propuesta'
	| 'aprendido'
	// The family's AI stopped (ai-block.ts), to who runs it.
	| 'ia'
	// A smart plug's (#396): a washing machine done, a fridge stopped…
	| 'enchufe'
	// The family's storage almost full (#480), to who runs it.
	| 'espacio'
	// Butane or pellet about to run out (#513).
	| 'energia'
	// Someone's location, or their trip as it goes (#550).
	| 'ubicacion'
	// A car's insurance or its ITV about to run out (#798).
	| 'coche'
	// A week's or a month's Resumen, over (#624, phase 4).
	| 'resumen';

/**
 * Something offered in the inbox, answered with yes or no (#331): to remember (phase 5; older ones
 * have no `type`), a rule for what repeats, or an event for the agenda (phase 7).
 */
export type Proposal =
	| { type?: 'recuerdo'; text: string; untilDay: string | null; because: string }
	| { type: 'regla'; said: string; because: string }
	| ExpenseProposal
	| { type: 'cita'; title: string; day: string; time: string | null; because: string }
	| PlanProposal
	| OrderProposal;

/**
 * What an order said by voice would do (#711, phase 5: Pizca's `now`), offered for a yes: its
 * effects, each on its records (their ids, and how they read), all done or none, until `until`.
 */
export interface OrderProposal {
	type: 'orden';
	said: string;
	effects: {
		effect: string;
		targets: { id: string; label: string }[];
		args: Record<string, unknown>;
	}[];
	until: string;
	/** The order as the AI wrote it in Pizca, to see on the card while Pizca is young. */
	code?: string;
}

/**
 * What a rule wants to do only with a yes (#711, Pizca's `supervised`): its steps of that time,
 * all done or none, until `until` (ISO); `path`, the conditions it went through, looked at again
 * when answered: what no longer holds is not done.
 */
export interface PlanProposal {
	type: 'plan';
	ruleId: number;
	steps: { act: RuleAct; why: string }[];
	path: PathCheck[];
	because: string;
	until: string;
	/** The rule in Pizca, to see on the card while Pizca is young (#711). */
	code?: string;
}

/** An expense a rule proposes (#600), by an event of the Agenda marked as done. */
export interface ExpenseProposal {
	type: 'gasto';
	ruleId: number;
	eventId: number;
	/** The repetition's: the expense's day too. */
	day: string;
	total: number;
	store: string;
	category: ExpenseCategory;
	because: string;
}

export type InboxLevel = 'normal' | 'urgente';

export interface Notice extends PushMessage {
	kind: InboxKind;
	level?: InboxLevel;
	/** A message's: who left it. */
	fromUserId?: string | null;
	/** Something to remember, with «Guardar» and «No». */
	proposal?: Proposal | null;
	/** The day's «Hoy he aprendido»: its memories, each to take out. */
	learned?: { id: number; text: string }[] | null;
}

/** Kept a while: a family's letterbox, not an archive. */
const KEEP_DAYS = 60;
const KEEP_EACH = 200;

/**
 * Kept in their inboxes (inbox.ts’ `tell` does it, and then tells their phones). `k`, the whole
 * family's (`wholeFamilyKitchen`) or the one it is for: Postgres lets no one else into theirs (#682).
 */
export async function keepInInbox(k: Kitchen, userIds: string[], notice: Notice) {
	await k.run(async (tx) => {
		for (const userId of userIds) {
			const row = {
				familyId: k.familyId,
				userId,
				kind: notice.kind,
				level: notice.level ?? 'normal',
				title: notice.title,
				body: notice.body,
				url: notice.url,
				tag: notice.tag || null,
				fromUserId: notice.fromUserId ?? null,
				proposal: notice.proposal ?? null,
				learned: notice.learned ?? null
			};
			// The same, still unread (a reminder said again): in its place, as on the phone.
			const [again] = notice.tag
				? await tx
						.update(inbox)
						.set({ ...row, createdAt: new Date() })
						.where(
							and(
								eq(inbox.familyId, k.familyId),
								eq(inbox.userId, userId),
								eq(inbox.tag, notice.tag),
								isNull(inbox.readAt)
							)
						)
						.returning({ id: inbox.id })
				: [];
			if (!again) await tx.insert(inbox).values(row);
			await tx
				.delete(inbox)
				.where(
					and(
						eq(inbox.familyId, k.familyId),
						eq(inbox.userId, userId),
						lt(inbox.createdAt, sql`now() - make_interval(days => ${KEEP_DAYS})`)
					)
				);
			const over = await tx
				.select({ id: inbox.id })
				.from(inbox)
				.where(and(eq(inbox.familyId, k.familyId), eq(inbox.userId, userId)))
				.orderBy(desc(inbox.createdAt))
				.offset(KEEP_EACH);
			if (over.length)
				await tx.delete(inbox).where(
					inArray(
						inbox.id,
						over.map((r) => r.id)
					)
				);
		}
	});
}

export interface InboxItem {
	id: number;
	kind: string;
	level: InboxLevel;
	title: string;
	body: string;
	url: string;
	createdAt: Date;
	readAt: Date | null;
	proposal: Proposal | null;
	learned: { id: number; text: string }[] | null;
	tag: string | null;
}

/** Theirs, newest first. */
export function listInbox(k: Kitchen, userId: string): Promise<InboxItem[]> {
	return k.run((tx) =>
		tx
			.select({
				id: inbox.id,
				kind: inbox.kind,
				level: inbox.level,
				title: inbox.title,
				body: inbox.body,
				url: inbox.url,
				createdAt: inbox.createdAt,
				readAt: inbox.readAt,
				proposal: inbox.proposal,
				learned: inbox.learned,
				tag: inbox.tag
			})
			.from(inbox)
			.where(and(eq(inbox.familyId, k.familyId), eq(inbox.userId, userId)))
			.orderBy(desc(inbox.createdAt))
	);
}

/** «Vale»: one read; without `id`, all of theirs. */
export async function markRead(k: Kitchen, userId: string, id?: number) {
	await k.run((tx) =>
		tx
			.update(inbox)
			.set({ readAt: new Date() })
			.where(
				and(
					eq(inbox.familyId, k.familyId),
					eq(inbox.userId, userId),
					isNull(inbox.readAt),
					id === undefined ? undefined : eq(inbox.id, id)
				)
			)
	);
}

/** Out of their inbox, if theirs. */
export async function removeFromInbox(k: Kitchen, userId: string, id: number) {
	await k.run((tx) =>
		tx
			.delete(inbox)
			.where(and(eq(inbox.familyId, k.familyId), eq(inbox.userId, userId), eq(inbox.id, id)))
	);
}

/**
 * An offered memory answered (#331, phase 5): what it offered, if it is theirs and still waiting;
 * then read, with its answer in its title, and no longer offered.
 */
export async function answerProposal(k: Kitchen, userId: string, id: number, kept: boolean) {
	return k.run(async (tx) => {
		const [row] = await tx
			.select({ proposal: inbox.proposal })
			.from(inbox)
			.where(and(eq(inbox.familyId, k.familyId), eq(inbox.userId, userId), eq(inbox.id, id)));
		if (!row?.proposal) return null;
		await tx
			.update(inbox)
			.set({
				proposal: null,
				readAt: new Date(),
				title: kept
					? row.proposal.type === 'regla'
						? '✓ Regla creada'
						: row.proposal.type === 'cita'
							? '✓ Añadido a la Agenda'
							: row.proposal.type === 'gasto'
								? '✓ Añadido a Dinero'
								: row.proposal.type === 'plan' || row.proposal.type === 'orden'
									? '✓ Hecho'
									: '✓ Guardado en lo que la voz recuerda'
					: '✗ No'
			})
			.where(eq(inbox.id, id));
		return row.proposal;
	});
}

/** One of «Hoy he aprendido» taken out (its memory is forgotten by the caller): the rest stay. */
export async function dropLearned(k: Kitchen, userId: string, id: number, memoryId: number) {
	return k.run(async (tx) => {
		const [row] = await tx
			.select({ learned: inbox.learned })
			.from(inbox)
			.where(and(eq(inbox.familyId, k.familyId), eq(inbox.userId, userId), eq(inbox.id, id)));
		if (!row?.learned?.some((l) => l.id === memoryId)) return false;
		const learned = row.learned.filter((l) => l.id !== memoryId);
		await tx
			.update(inbox)
			.set({ learned, body: learned.map((l) => l.text).join(' · ') || 'Nada' })
			.where(eq(inbox.id, id));
		return true;
	});
}
