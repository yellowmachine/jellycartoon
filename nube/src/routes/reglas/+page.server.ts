import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { withFamily } from '#lib/server/family.ts';
import { familyPlace } from '#lib/server/family-settings.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { addSource, deleteSource, listSources } from '#lib/server/sources/store.ts';
import { readSource, SourceError } from '#lib/server/sources/read.ts';
import { sourceHost } from '#lib/pizca/source.ts';
import { SUGGESTED_SOURCES } from '#lib/pizca-sources.ts';
import { forgetLearned, listLearned } from '#lib/server/voice/learned.ts';
import { editMemory, forget, listMemories, remember } from '#lib/server/memory.ts';
import { RULE_TEMPLATES } from '#lib/rule-templates.ts';
import {
	HAPPENS,
	NO_IFS,
	WEATHER_IFS,
	type HappensKind,
	type WhatIf
} from '#lib/server/rule-sim.ts';
import { actsOf, ruleSaid, treeLines } from '#lib/rules.ts';
import {
	deleteRule,
	listErrands,
	listRules,
	moveErrand,
	rulesNow,
	saveRule,
	setRulePaused,
	simulateRules,
	translateCost,
	translateRule,
	tryRule
} from '#lib/server/rules.ts';

/**
 * «Reglas» (#331, #389) and what the voice remembers, out of Ajustes into their own page: they had
 * grown past a setting. Children never get here: kids.ts does not let them in (neither the page nor
 * its actions).
 */

/** «¿Qué pasaría…?»'s «y si…» (#389, phase 2), from its form: what is not known, as it is. */
function ifsOf(form: FormData): WhatIf {
	const weather = String(form.get('ifWeather') ?? '');
	const doses = String(form.get('ifDoses') ?? '');
	const kind = String(form.get('ifKind') ?? '');
	const text = String(form.get('ifText') ?? '')
		.trim()
		.slice(0, 200);
	return {
		weather: (WEATHER_IFS as readonly string[]).includes(weather)
			? (weather as WhatIf['weather'])
			: NO_IFS.weather,
		away: form.get('ifAway') === 'on',
		doses: doses === 'sin_marcar' || doses === 'marcadas' ? doses : NO_IFS.doses,
		happens:
			text && (HAPPENS as readonly string[]).includes(kind)
				? { kind: kind as HappensKind, text }
				: null
	};
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const k = await kitchenOf(locals.user!.id);
	const admin = await withFamily(locals.user!.id, async (_, m) => m.role === 'admin');
	const [all, errands, sources] = await Promise.all([
		listRules(k, locals.user!.id),
		listErrands(k, locals.user!.id),
		listSources(k)
	]);
	// The errands (#557, phase 3), in their own tab: one day at one time, not a rule that stays.
	const rules = all.filter((r) => r.spec.when.kind !== 'en_fecha');
	const errand = (r: (typeof all)[number]) => ({
		id: r.id,
		mine: Boolean(r.userId),
		said: r.said,
		read: ruleSaid(r),
		understood: r.understood,
		day: r.spec.when.day ?? '',
		time: r.spec.when.time ?? '',
		plug: actsOf(r.spec).find((a) => a.then === 'enchufe')?.plug?.name ?? null,
		lastFiredAt: r.lastFiredAt,
		lastWhy: r.lastWhy
	});
	const tab = url.searchParams.get('ver') ?? 'reglas';
	return {
		/**
		 * «Ahora mismo» (#666): what the rules deduced and still holds, and what it may bring today;
		 * only in Reglas' tab, streamed (it works the rest of the day out).
		 */
		now:
			tab === 'reglas'
				? rulesNow(k, locals.user!.id).catch((error) => {
						console.error('[reglas] Ahora mismo:', error);
						return [];
					})
				: Promise.resolve([]),
		/** What the voice remembers: theirs (no one else sees it) and the house's. */
		memories: await listMemories(k, locals.user!.id, true),
		/** What the voice learned from its questions, by place (learned.ts): its administrator. */
		voiceLearned: admin ? await listLearned(k) : null,
		/** «¿Qué pasaría…?» (#389): about what understanding a rule written to try costs; streamed. */
		ruleDraftCost: translateCost(k).catch(() => null),
		/** Rules ready to turn on (#331, phase 7), and whether they have each one on. */
		ruleTemplates: RULE_TEMPLATES.map((t) => ({
			id: t.id,
			title: t.title,
			does: t.does,
			on: rules.some((r) => r.userId === locals.user!.id && r.spec.template === t.id)
		})),
		/** «Fuentes» (#711): the family's sources for Pizca, and those offered not added yet. */
		sources: sources.map((x) => ({ id: x.id, def: x.def, host: sourceHost(x.def.url) ?? '' })),
		suggestedSources: SUGGESTED_SOURCES.filter(
			(x) => !sources.some((y) => y.def.name === x.def.name)
		).map((x) => ({ name: x.def.name, label: x.label, why: x.why })),
		/** Their errands and the house's (#557): to come, by their moment; and the last ones past. */
		errands: { coming: errands.coming.map(errand), past: errands.past.map(errand) },
		/** Their rules and the house's (#331): as understood, and the last time each told. */
		rules: rules.map((r) => ({
			id: r.id,
			mine: Boolean(r.userId),
			said: r.said,
			understood: r.understood,
			paused: r.paused,
			aloud: actsOf(r.spec).some(
				(a) =>
					a.then !== 'temporizador' &&
					a.then !== 'enchufe' &&
					a.then !== 'gasto' &&
					a.then !== 'musica' &&
					(a.say ?? !r.userId)
			),
			timer: actsOf(r.spec).find((a) => a.then === 'temporizador')?.timer ?? null,
			/** The plug it switches (#557). */
			plug: actsOf(r.spec).find((a) => a.then === 'enchufe')?.plug ?? null,
			/** Its tree (#710), in lines; empty for one with no «si no» nor more steps. */
			tree: treeLines(r.spec),
			lastFiredAt: r.lastFiredAt,
			lastWhy: r.lastWhy
		}))
	};
};

export const actions: Actions = {
	/** «Lo que la voz recuerda»: one more, theirs or the house's. */
	addMemory: async ({ request, locals }) => {
		const form = await request.formData();
		const text = String(form.get('text') ?? '');
		if (!text.trim()) return fail(400, { memoryProblem: 'Escribe qué tiene que recordar' });
		await remember(
			await kitchenOf(locals.user!.id),
			form.get('whose') === 'house' ? null : locals.user!.id,
			text,
			{ untilDay: String(form.get('until') ?? '') || null }
		);
		return { saved: 'memory' };
	},
	/** One changed: its words and its last day (theirs, or the house's). */
	editMemory: async ({ request, locals }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));
		const text = String(form.get('text') ?? '');
		if (!Number.isInteger(id) || !text.trim())
			return fail(400, { memoryProblem: 'Escribe qué tiene que recordar' });
		await editMemory(
			await kitchenOf(locals.user!.id),
			locals.user!.id,
			id,
			text,
			String(form.get('until') ?? '') || null
		);
		return { saved: 'memory' };
	},
	/** And one forgotten: theirs, or the house's. */
	forgetMemory: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (Number.isInteger(id)) await forget(await kitchenOf(locals.user!.id), locals.user!.id, id);
		return { saved: 'memory' };
	},
	/** One of «Costumbres de la voz», forgotten: only its administrator. */
	forgetVoiceLearned: async ({ request, locals }) => {
		const admin = await withFamily(locals.user!.id, async (_, m) => m.role === 'admin');
		if (!admin) return fail(403, { memoryProblem: 'Solo quien administra la familia' });
		const id = Number((await request.formData()).get('id'));
		if (Number.isInteger(id)) await forgetLearned(await kitchenOf(locals.user!.id), id);
		return { saved: 'voiceLearned' };
	},
	/** «Reglas» (#331): a new one, or (with `id`) one said again, understood by the AI. */
	saveRule: async ({ request, locals }) => {
		const form = await request.formData();
		const said = String(form.get('text') ?? '');
		const id = form.get('id') ? Number(form.get('id')) : null;
		if (!said.trim()) return fail(400, { ruleProblem: 'Escribe la regla', ruleId: id });
		const k = await kitchenOf(locals.user!.id);
		const made = await translateRule(k, said, locals.user!.name);
		if ('problem' in made) return fail(400, { ruleProblem: made.problem, ruleId: id });
		const whose = form.get('whose') === 'house' ? null : locals.user!.id;
		const saved = await saveRule(
			k,
			id === null ? whose : locals.user!.id,
			said,
			made.understood,
			made.spec,
			Number.isInteger(id) ? id : null
		);
		if (!saved)
			return fail(400, { ruleProblem: 'Ya hay demasiadas reglas en la familia', ruleId: id });
		return { saved: 'rule', ruleId: saved };
	},
	/** One ready (#331, phase 7), turned on: its rules, theirs. */
	activateTemplate: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const template = RULE_TEMPLATES.find((t) => t.id === id);
		if (!template) return fail(400, { ruleProblem: 'Esa regla lista no existe', ruleId: null });
		const k = await kitchenOf(locals.user!.id);
		// At sunset where the family lives (#666): without it, it would never come.
		if (template.rules.some((r) => r.spec.when.kind === 'anochecer') && !(await familyPlace(k)))
			return fail(400, {
				ruleProblem:
					'Para saber cuándo anochece hace falta dónde vivís: ponlo en Ajustes → «Dónde vivís».',
				ruleId: null
			});
		for (const r of template.rules)
			if (!(await saveRule(k, locals.user!.id, r.said, r.understood, { ...r.spec, template: id })))
				return fail(400, { ruleProblem: 'Ya hay demasiadas reglas en la familia', ruleId: null });
		return { saved: 'rule' };
	},
	/** «Pausar» and «Seguir». */
	pauseRule: async ({ request, locals }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));
		if (Number.isInteger(id))
			await setRulePaused(
				await kitchenOf(locals.user!.id),
				locals.user!.id,
				id,
				form.get('paused') === 'true'
			);
		return { saved: 'rule' };
	},
	/** «Probar»: what it would do now. */
	tryRule: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		const said = Number.isInteger(id)
			? await tryRule(await kitchenOf(locals.user!.id), locals.user!.id, id)
			: null;
		return { ruleTried: { id, said: said ?? 'Esa regla ya no está.' } };
	},
	/** «¿Qué pasaría…?» (#389): the rules on a day to come, with nothing told nor kept. */
	simulateRules: async ({ request, locals }) => {
		const form = await request.formData();
		const asked = {
			day: String(form.get('day') ?? ''),
			time: String(form.get('time') ?? ''),
			wholeDay: form.get('span') === 'dia',
			draft: String(form.get('draft') ?? ''),
			draftHouse: form.get('whose') === 'house',
			ai: form.get('ai') === '1',
			ifs: ifsOf(form)
		};
		const result = await simulateRules(
			await kitchenOf(locals.user!.id),
			locals.user!.id,
			locals.user!.name,
			asked
		);
		if ('problem' in result) return fail(400, { simulation: { asked, problem: result.problem } });
		return { simulation: { asked, ...result } };
	},
	/** An errand to another day or time (#557, phase 3), without the AI. */
	moveErrand: async ({ request, locals }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));
		const problem = await moveErrand(
			await kitchenOf(locals.user!.id),
			locals.user!.id,
			id,
			String(form.get('day') ?? ''),
			String(form.get('time') ?? '')
		);
		if (problem) return fail(400, { ruleProblem: problem, ruleId: id });
		return { saved: 'rule', ruleId: id };
	},
	/** «Fuentes» (#711): one already written, added with a tap. Any adult. */
	addSuggestedSource: async ({ request, locals }) => {
		const name = String((await request.formData()).get('name') ?? '');
		const offered = SUGGESTED_SOURCES.find((x) => x.def.name === name);
		if (!offered) return fail(400, { sourceProblem: 'Esa fuente no está entre las sugeridas.' });
		const problem = await addSource(await kitchenOf(locals.user!.id), locals.user!.id, offered.def);
		if (problem) return fail(400, { sourceProblem: problem });
		return { saved: 'source' };
	},
	deleteSource: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (Number.isInteger(id)) await deleteSource(await kitchenOf(locals.user!.id), id);
		return { saved: 'source' };
	},
	/** «Probar»: what it answers for what was written, as an order would read it. */
	trySource: async ({ request, locals }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));
		const source = (await listSources(await kitchenOf(locals.user!.id))).find((x) => x.id === id);
		if (!source) return fail(404, { tried: id, problem: 'Esa fuente ya no está.', results: [] });
		const args = Object.fromEntries(
			Object.keys(source.def.params).map((p) => [p, String(form.get(`p_${p}`) ?? '')])
		);
		try {
			return { tried: id, problem: null, results: await readSource(source.def, args) };
		} catch (error) {
			return {
				tried: id,
				problem: error instanceof SourceError ? error.message : 'No se ha podido leer.',
				results: []
			};
		}
	},
	deleteRule: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (Number.isInteger(id))
			await deleteRule(await kitchenOf(locals.user!.id), locals.user!.id, id);
		return { saved: 'rule' };
	}
};
