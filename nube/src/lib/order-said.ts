/** An order's effect in words (#711, phase 5), for the Buzón and the voice's answer. */
/** «aviso una hora antes en «Dentista», «Pediatra» y 2 más». */
export function effectSaid(e: {
	effect: string;
	targets: { label: string }[];
	args: Record<string, unknown>;
}) {
	const on = (list: { label: string }[]) =>
		list.length <= 3
			? list.map((t) => `«${t.label}»`).join(', ')
			: `${list
					.slice(0, 2)
					.map((t) => `«${t.label}»`)
					.join(', ')} y ${list.length - 2} más`;
	if (e.effect === 'remind') {
		const v = e.args.value;
		const what =
			v === 'hour_before'
				? 'aviso una hora antes'
				: v === 'day_before'
					? 'aviso el día antes'
					: 'quitar el aviso';
		return `${what} en ${on(e.targets)}`;
	}
	return `avisar: «${String(e.args.text ?? '')}»`;
}
