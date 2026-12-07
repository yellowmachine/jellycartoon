/** Comprados' periods (#631): «2026» or «2026-10». */
export const isPeriod = (v: string | null): v is string =>
	!!v && /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(v);

/** «2026-02» → «2026-02-28». */
export const monthEnd = (month: string) => {
	const [y, m] = month.split('-').map(Number) as [number, number];
	return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** The month before or after: «2026-01», -1 → «2025-12». */
export const monthPlus = (month: string, n: number) => {
	const [y, m] = month.split('-').map(Number) as [number, number];
	const d = new Date(Date.UTC(y, m - 1 + n, 1));
	return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
