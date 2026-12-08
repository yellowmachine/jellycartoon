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
	// A plug's exception (#741): «Termo: encendido de esta noche a las 03:00 a …».
	if (e.effect === 'plug_window')
		return `${e.targets[0]?.label ?? 'enchufe'}: encendido ${String(e.args.said ?? '')}, en vez de su horario`;
	return `avisar: «${String(e.args.text ?? '')}»`;
}

/** An order's effect as kept (pizca-seilide.ts `SavedEffect`): on its records, by id and label. */
export interface OrderEffect {
	effect: string;
	targets: { id: string; label: string }[];
	args: Record<string, unknown>;
}

/**
 * An order asked in Preguntar (#711): what Pizca would do, never done before the person's
 * «Hazlo todo», all at once, while in time (`until`). Done, what came of it.
 */
export interface OrderCard {
	kind: 'orden';
	said: string;
	understood: string | null;
	effects: OrderEffect[];
	until: string;
	/** The order in Pizca, to see on the card while Pizca is young. */
	code?: string;
	done: boolean;
	result: string | null;
}

/** What the AI is told of the card later. */
export const orderLine = (c: OrderCard) =>
	`[Tarjeta de orden: ${c.effects.map(effectSaid).join('; ')} (${c.done ? `hecho: ${c.result ?? ''}` : 'sin confirmar'})]`;
