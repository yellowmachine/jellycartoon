import type {
	Condition,
	RuleAct,
	RuleNode,
	TranslatedCondition,
	TranslatedNode,
	TranslatedRule
} from '#lib/rules.ts';
import { isAsk, isDo, isExpand, isTry } from '#lib/rules.ts';
import type { Read } from './parse.ts';

/**
 * A rule the AI wrote in Pizca (#711), as if it had answered the JSON (`RULE_SCHEMA`): so it goes
 * through the very same checks (`specOf`: its limits, the people, plugs and sensors by their
 * names). Its words are the tree's already (parse.ts); here, only the shape changes.
 */

const NO_WEATHER = { what: 'ninguno', hours: 0, threshold: null, where: 'casa' };

function conditionOf(c: Condition): TranslatedCondition {
	const t = c.temperature;
	return {
		kind: c.kind,
		words: c.words,
		negate: c.negate,
		weather: c.weather ?? NO_WEATHER,
		solar: c.solar ?? 'ninguno',
		temperature: t
			? { sensor: t.name ?? 'casa', compare: t.below ? 'menos_de' : 'mas_de', degrees: t.degrees }
			: { sensor: '', compare: 'ninguno', degrees: 0 },
		sounding: c.sounding ?? 'ninguno',
		window: c.window ?? { from: null, to: null, days: [] },
		answer: c.answer
			? { name: c.answer.name, compare: c.answer.compare, value: String(c.answer.value ?? '') }
			: { name: '', compare: 'ninguno', value: '' }
	};
}

const actOf = (a: RuleAct) => ({
	then: a.then,
	deduce: a.deduce ?? { text: '', days: 0 },
	timer: a.timer ?? { minutes: 0, label: '' },
	plug_switch: a.plug
		? {
				plug: a.plug.name,
				on: a.plug.on,
				minutes: a.plug.minutes ?? 0,
				pause: a.plug.pause === true ? 'poner' : a.plug.pause === false ? 'quitar' : 'ninguno'
			}
		: { plug: '', on: false, minutes: 0, pause: 'ninguno' },
	rule_switch: { ids: a.rules?.ids ?? [] },
	expense: a.expense
		? { amount: a.expense.total / 100, store: a.expense.store, category: a.expense.category }
		: { amount: 0, store: '', category: 'Otros' },
	notice: {
		to: a.notice.to,
		people: a.notice.names,
		text: a.notice.text,
		level: a.notice.level
	},
	say: a.say ?? false,
	...(a.supervised ? { supervised: true } : {})
});

const NO_ACT = actOf({
	then: 'avisar',
	notice: { to: 'yo', userIds: [], names: [], text: '', level: 'normal' }
});

function nodeOf(n: RuleNode): TranslatedNode {
	const base = {
		...NO_ACT,
		id: n.id,
		said: n.said,
		conditions: [],
		yes: null,
		no: null,
		next: null,
		question: '',
		returns: 'ninguno',
		choices: [],
		into: ''
	};
	if (isDo(n)) return { ...base, ...actOf(n.do), kind: 'haz', next: n.next };
	if (isAsk(n)) return { ...base, kind: 'pregunta', ...n.ask, next: n.next };
	if (isExpand(n)) return { ...base, kind: 'expandir', ...n.expand, next: n.next };
	if (isTry(n)) {
		const { waitS, onFailure, ...t } = n.try;
		return { ...base, kind: 'intenta', ...t, wait: waitS, on_failure: onFailure, next: n.next };
	}
	return { ...base, kind: 'si', conditions: n.if.map(conditionOf), yes: n.then, no: n.else };
}

export function translatedOf(read: Read): TranslatedRule {
	if (read.whyNot !== undefined)
		return {
			possible: false,
			why_not: read.whyNot,
			understood: read.understood ?? '',
			when: {
				kind: 'agenda',
				words: [],
				minutes_before: 0,
				minutes_after: 0,
				time: null,
				weather: NO_WEATHER
			},
			nodes: [],
			once: false
		};
	const w = read.when;
	return {
		possible: true,
		why_not: null,
		understood: read.understood ?? '',
		when: {
			kind: w.kind,
			words: w.words,
			minutes_before: w.minutesBefore,
			minutes_after: w.minutesAfter ?? 0,
			time: w.time,
			weather: w.weather ?? NO_WEATHER,
			plug: w.plug ?? 'ninguno',
			day: w.day ?? null,
			place: w.place ?? 'ninguno'
		},
		nodes: read.nodes.map(nodeOf),
		once: read.once
	};
}
