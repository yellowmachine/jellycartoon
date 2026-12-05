import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { addEvent, familyPeople } from '#lib/server/agenda/agenda.ts';
import { answerPlan, saveRule, translateRule } from '#lib/server/rules.ts';
import { answerOrder } from '#lib/server/pizca-seilide.ts';
import { answerExpense, waitingExpenses } from '#lib/server/expense-proposals.ts';
import { kitchenOf, today } from '#lib/server/fridge.ts';
import { leaveMessage, MAX_MESSAGE } from '#lib/server/inbox.ts';
import {
	answerProposal,
	dropLearned,
	listInbox,
	markRead,
	removeFromInbox
} from '#lib/server/inbox-store.ts';
import { forget, remember } from '#lib/server/memory.ts';

/**
 * Their «Buzón» (#331): what the app told them, newest first, and the messages left for them; and
 * one to leave for someone of the family. Only theirs (inbox.ts); children have one too (kids.ts).
 */
export const load: PageServerLoad = async ({ locals }) => {
	const userId = locals.user!.id;
	const k = await kitchenOf(userId);
	// Before the list: the old ones go.
	const expenses = await waitingExpenses(k, userId);
	const [items, people] = await Promise.all([listInbox(k, userId), familyPeople(k)]);
	return {
		/** The expenses proposed (#600). */
		expenses,
		today: today(),
		items,
		/** Who a message may be left for: the others with an account. */
		people: people
			.filter((p) => p.userId && p.userId !== userId)
			.map((p) => ({ id: p.userId!, name: p.name })),
		maxMessage: MAX_MESSAGE
	};
};

const idOf = (form: FormData) => {
	const id = Number(form.get('id'));
	return Number.isInteger(id) ? id : null;
};

export const actions: Actions = {
	/** «Vale»: read. */
	read: async ({ request, locals }) => {
		const id = idOf(await request.formData());
		if (id !== null) await markRead(await kitchenOf(locals.user!.id), locals.user!.id, id);
	},
	/** «Marcar todo como leído». */
	readAll: async ({ locals }) => {
		await markRead(await kitchenOf(locals.user!.id), locals.user!.id);
	},
	remove: async ({ request, locals }) => {
		const id = idOf(await request.formData());
		if (id !== null) await removeFromInbox(await kitchenOf(locals.user!.id), locals.user!.id, id);
	},
	/** Something to remember offered (#331, phase 5): «Guardar», in their own memory, or «No». */
	proposal: async ({ request, locals }) => {
		const form = await request.formData();
		const id = idOf(form);
		if (id === null) return;
		const kept = form.get('keep') === 'true';
		const userId = locals.user!.id;
		const k = await kitchenOf(userId);
		const waiting = (await listInbox(k, userId)).find((n) => n.id === id)?.proposal;
		if (!waiting || waiting.type === 'gasto' || waiting.type === 'plan' || waiting.type === 'orden')
			return;
		// A rule: understood first; if it cannot be, it stays offered, with why.
		if (kept && waiting.type === 'regla') {
			const made = await translateRule(k, waiting.said, locals.user!.name);
			if ('problem' in made) return fail(400, { proposalProblem: made.problem, proposalId: id });
			await saveRule(k, userId, waiting.said, made.understood, made.spec);
		}
		const offered = await answerProposal(k, userId, id, kept);
		if (
			!offered ||
			!kept ||
			offered.type === 'gasto' ||
			offered.type === 'plan' ||
			offered.type === 'orden'
		)
			return;
		if (offered.type === 'cita')
			await addEvent(k, {
				title: offered.title,
				notes: null,
				startDay: offered.day,
				startTime: offered.time,
				endDay: null,
				endTime: null,
				repeat: { every: null },
				remind: offered.time ? 'hora' : 'dia',
				people: []
			});
		else if (offered.type !== 'regla')
			await remember(
				k,
				userId,
				offered.text,
				{ untilDay: offered.untilDay },
				{ source: 'telegram', ruleId: null, because: offered.because, chain: [] }
			);
	},
	/** What a rule wants to do only with a yes (#711): «Hazlo todo», or «No». */
	plan: async ({ request, locals }) => {
		const form = await request.formData();
		const id = idOf(form);
		if (id === null) return;
		const userId = locals.user!.id;
		const answer = await answerPlan(
			await kitchenOf(userId),
			userId,
			id,
			form.get('yes') === 'true'
		);
		if (answer) return fail(400, { proposalProblem: answer.problem, proposalId: id });
	},
	/** What an order said by voice would do (#711, phase 5): «Hazlo todo», or «No». */
	orden: async ({ request, locals }) => {
		const form = await request.formData();
		const id = idOf(form);
		if (id === null) return;
		const userId = locals.user!.id;
		const k = await kitchenOf(userId);
		const waiting = (await listInbox(k, userId)).find((n) => n.id === id)?.proposal;
		if (waiting?.type !== 'orden')
			return fail(400, { proposalProblem: 'Ya no está en tu Buzón.', proposalId: id });
		const yes = form.get('yes') === 'true';
		const answer = yes ? await answerOrder(k, userId, waiting) : null;
		if (answer && 'problem' in answer) {
			await answerProposal(k, userId, id, false);
			return fail(400, { proposalProblem: answer.problem, proposalId: id });
		}
		await answerProposal(k, userId, id, yes);
	},
	/** An expense proposed (#600): «Añadir a Dinero», or «No». */
	gasto: async ({ request, locals }) =>
		answerExpense(await kitchenOf(locals.user!.id), locals.user!.id, await request.formData()),
	/** One of «Hoy he aprendido» taken out (#331, phase 6): forgotten. */
	unlearn: async ({ request, locals }) => {
		const form = await request.formData();
		const id = idOf(form);
		const memoryId = Number(form.get('memory'));
		if (id === null || !Number.isInteger(memoryId)) return;
		const k = await kitchenOf(locals.user!.id);
		if (await dropLearned(k, locals.user!.id, id, memoryId))
			await forget(k, locals.user!.id, memoryId);
	},
	/** «Dejar un recado», to one or more of the family. */
	leave: async ({ request, locals }) => {
		const form = await request.formData();
		const text = String(form.get('text') ?? '');
		const wanted = form.getAll('to').map(String);
		const k = await kitchenOf(locals.user!.id);
		const people = (await familyPeople(k)).filter(
			(p) => p.userId && p.userId !== locals.user!.id && wanted.includes(p.userId)
		);
		if (!people.length) return fail(400, { problem: 'Elige a quién' });
		if (!text.trim()) return fail(400, { problem: 'Escribe el recado' });
		await leaveMessage(
			k,
			{ userId: locals.user!.id, name: locals.user!.name },
			people.map((p) => p.userId!),
			text
		);
		return { left: people.map((p) => p.name).join(', ') };
	}
};
