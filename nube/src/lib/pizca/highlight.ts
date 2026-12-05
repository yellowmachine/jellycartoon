/**
 * Pizca code coloured as Ruby is (#711), for the Buzón's cards: HTML, escaped, each piece in a
 * span with its kind's class. Line by line, by regular expression: enough to read, not a parser.
 */

const KEYWORDS = new Set([
	'now',
	'on',
	'do',
	'end',
	'if',
	'elsif',
	'else',
	'unless',
	'and',
	'or',
	'not',
	'for',
	'in',
	'begin',
	'rescue',
	'retry',
	'supervised',
	'ask',
	'expand',
	'true',
	'false',
	'nil',
	'it'
]);

export const PIZCA_CLASS = {
	keyword: 'text-pink-400',
	string: 'text-emerald-300',
	symbol: 'text-sky-300',
	number: 'text-amber-300',
	comment: 'text-zinc-500 italic',
	key: 'text-violet-300',
	call: 'text-yellow-200'
} as const;

const escape = (s: string) =>
	s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const span = (kind: keyof typeof PIZCA_CLASS, s: string) =>
	`<span class="${PIZCA_CLASS[kind]}">${escape(s)}</span>`;

const TOKEN =
	/(#.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(:[A-Za-z_]\w*[?!]?)|(\b[A-Za-z_]\w*[?!]?:(?!:))|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*[?!]?)(?=\s*\()|(\b[A-Za-z_]\w*[?!]?)/gm;

export function highlightPizca(code: string): string {
	let out = '';
	let last = 0;
	for (const m of code.matchAll(TOKEN)) {
		out += escape(code.slice(last, m.index));
		last = m.index + m[0].length;
		const [all, comment, string, symbol, key, number, call, word] = m;
		if (comment) out += span('comment', all);
		else if (string) out += span('string', all);
		else if (symbol) out += span('symbol', all);
		else if (key) out += span('key', all);
		else if (number) out += span('number', all);
		else if (call) out += KEYWORDS.has(call) ? span('keyword', all) : span('call', all);
		else if (word && KEYWORDS.has(word)) out += span('keyword', all);
		else out += escape(all);
	}
	return out + escape(code.slice(last));
}
