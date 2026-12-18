import type { ToolCall } from '#lib/server/openrouter.ts';

/**
 * A model that writes its tool calls as text instead of making them (Haiku 5.5 without
 * `tool_choice`, 2026-12-04: «<answer><parameter name="text">Listo…</parameter></answer>», read aloud
 * and the alarm never set): those calls, as if made. Both shapes it writes: `<answer>…</answer>` and
 * `<invoke name="answer">…</invoke>`, each with `<parameter name="…">`. Only tools in `names`; none,
 * an empty list.
 */
export function leakedCalls(content: string | null, names: ReadonlySet<string>): ToolCall[] {
	if (!content || !content.includes('<parameter')) return [];
	const calls: ToolCall[] = [];
	// `<invoke>` inside `<function_calls>`, or else each tool as its own tag.
	const blocks = [...content.matchAll(/<invoke\s+name="([\w-]+)"\s*>([\s\S]*?)<\/invoke>/g)];
	if (!blocks.length) blocks.push(...content.matchAll(/<([\w-]+)>([\s\S]*?)<\/\1>/g));
	for (const [, name, body] of blocks) {
		if (!names.has(name!)) continue;
		const args: Record<string, unknown> = {};
		for (const p of body!.matchAll(/<parameter\s+name="([\w-]+)"\s*>([\s\S]*?)<\/parameter>/g))
			args[p[1]!] = valueOf(p[2]!.trim());
		calls.push({
			id: `texto-${calls.length}`,
			type: 'function',
			function: { name: name!, arguments: JSON.stringify(args) }
		});
	}
	return calls;
}

/** «false», «3», «[0,1]» as what they are; anything else, the text. */
function valueOf(raw: string): unknown {
	if (/^(true|false|null|-?\d+(\.\d+)?|\[[\s\S]*\]|\{[\s\S]*\})$/.test(raw))
		try {
			return JSON.parse(raw);
		} catch {
			// As text.
		}
	return raw;
}

/** Text to read aloud without tags: nothing in `<…>` is ever said. */
export const withoutTags = (text: string) =>
	text
		.replace(/<\/?[a-zA-Z_][\w-]*(\s[^<>]*)?>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The «[Usó: …]» its earlier answers carry (assistantTurn), copied at the start of a new one. */
export const USED_TAG = /^\s*\[Usó:[^\]]*\]\s*/;

/**
 * An answer that is only that tag, copied with nothing said (2026-12-18: «Sí.» to «¿lo busco?»
 * gave «[Usó: answer]», no search, and nothing to say aloud): asked again, once.
 */
export const onlyUsedTag = (text: string | null | undefined) =>
	Boolean(text && USED_TAG.test(text) && !text.replace(USED_TAG, '').trim());
