import type { FixedMatch } from 'comun/expenses.ts';
import type { MergeNotice } from 'comun/page-notices.ts';

/**
 * The receipts of a photo with several (Gastos): each one checked and saved in the page's one form,
 * one after another. A skipped one can be opened again while others are left.
 */
export interface QueuedReceipt<T> {
	draft: T;
	state: 'pendiente' | 'guardado' | 'saltado';
}

export const pendingCount = (queue: QueuedReceipt<unknown>[]) =>
	queue.filter((q) => q.state === 'pendiente').length;

/** The next to check after the one at `from`, else the first left behind; -1, none. */
export function nextPending(queue: QueuedReceipt<unknown>[], from: number) {
	const after = queue.findIndex((q, i) => i > from && q.state === 'pendiente');
	return after >= 0 ? after : queue.findIndex((q) => q.state === 'pendiente');
}

/**
 * What the one at `by` took, no longer proposed to the others, read before it: the fixed expense it
 * is the receipt of, or those it gathered.
 */
export function withoutTaken(
	queue: QueuedReceipt<{
		fixed?: Pick<FixedMatch, 'id'> | null;
		merge?: MergeNotice | null;
		gathers?: boolean;
	}>[],
	by: number,
	{ fixed, gathered = [] }: { fixed?: number; gathered?: number[] }
) {
	queue.forEach(({ draft }, i) => {
		if (i === by) return;
		if (fixed !== undefined && draft.fixed?.id === fixed) draft.fixed = null;
		if (draft.merge?.some((p) => gathered.includes(p.id))) {
			draft.merge = null;
			draft.gathers = false;
		}
	});
}
