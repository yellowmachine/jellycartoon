/** What is not Pizca, where and why: said to the AI so it writes it again (#711). */
export class PizcaError extends Error {
	constructor(
		readonly line: number,
		readonly col: number,
		readonly why: string
	) {
		super(`line ${line}, column ${col}: ${why}`);
	}
}

export interface Pos {
	line: number;
	col: number;
}

/**
 * Where an offset of `text` is, from 1. `shift`: `text` is the inside of a `#{…}`, read on its
 * own; its first line is moved to where it is written.
 */
export function where(text: string, shift: Pos = { line: 0, col: 0 }) {
	const starts = [0];
	for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
	return (offset: number): Pos => {
		let lo = 0;
		let hi = starts.length - 1;
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1;
			if (starts[mid]! <= offset) lo = mid;
			else hi = mid - 1;
		}
		const line = lo + 1;
		const col = offset - starts[lo]! + 1;
		return { line: line + shift.line, col: col + (line === 1 ? shift.col : 0) };
	};
}
