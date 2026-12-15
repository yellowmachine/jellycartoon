/**
 * Etiquetas por la IA (#459, phase 4): what the AI is asked of a batch of receipt texts, and its
 * answer as kept. Only the family's own tags, never a new one: most texts are meant to have none.
 * Every property required and no others, as OpenRouter's strict schemas want; the null beside the
 * enum through anyOf, never in a type list (a list breaks Anthropic's strict schemas).
 */

/** A text to tag: its key (lineKey) and as written most. */
export interface TextAsked {
	key: string;
	text: string;
}

/** A tag, with a few texts a person gave it, so the AI sees what it means to the family. */
export interface TagShown {
	id: number;
	name: string;
	examples: string[];
}

export function autoTagSchema(names: string[]) {
	return {
		type: 'object',
		properties: {
			lines: {
				type: 'array',
				items: {
					type: 'object',
					properties: {
						n: { type: 'integer' },
						tag: { anyOf: [{ type: 'string', enum: names }, { type: 'null' }] }
					},
					required: ['n', 'tag'],
					additionalProperties: false
				}
			}
		},
		required: ['lines'],
		additionalProperties: false
	};
}

export const AUTO_TAG_SYSTEM =
	'Pones las etiquetas de una familia a los productos de sus tickets de compra, solo cuando les van.';

export function autoTagPrompt(tags: TagShown[], texts: TextAsked[]) {
	const list = tags
		.map(
			(t) =>
				`- ${t.name}${t.examples.length ? ` (por ejemplo: ${t.examples.map((e) => `«${e}»`).join(', ')})` : ''}`
		)
		.join('\n');
	return (
		'Son textos de líneas de tickets de compra españoles, tal cual (abreviados). La familia ' +
		'usa estas etiquetas propias para saber cuánto gasta en algunas cosas:\n' +
		`${list}\n\n` +
		'Para cada texto, por su número n, di la etiqueta que le va, con su nombre exacto, o null ' +
		'si ninguna le va de verdad. La mayoría no llevan ninguna, y es lo normal: pon una solo si ' +
		'el producto es claramente de esa etiqueta, como los ejemplos; si dudas, null. No inventes ' +
		`etiquetas.\n\nTextos:\n${texts.map((t, i) => `${i + 1}. ${t.text}`).join('\n')}`
	);
}

/**
 * The answer: each text's tag id by its key, those given one; the rest, looked at with none. A
 * number out of the batch or a name not there, left out.
 */
export function tagsFromAnswer(tags: TagShown[], texts: TextAsked[], answer: unknown) {
	const tagged = new Map<string, number>();
	const items = (answer as { lines?: unknown })?.lines;
	if (!Array.isArray(items)) return { tagged, none: [] as string[] };
	const byName = new Map(tags.map((t) => [t.name, t.id]));
	const answered = new Set<string>();
	for (const item of items) {
		const { n, tag } = (item ?? {}) as Record<string, unknown>;
		const text = typeof n === 'number' ? texts[n - 1] : undefined;
		if (!text) continue;
		answered.add(text.key);
		const id = typeof tag === 'string' ? byName.get(tag) : undefined;
		if (id !== undefined) tagged.set(text.key, id);
	}
	const none = texts.filter((t) => answered.has(t.key) && !tagged.has(t.key)).map((t) => t.key);
	return { tagged, none };
}
