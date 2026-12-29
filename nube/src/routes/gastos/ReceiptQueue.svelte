<!--
@component
The receipts of a photo with several, or of several photos, over the form that checks them one by one: which are saved,
which is open, and a touch to go to another.
-->
<script lang="ts">
	import { pendingCount, type QueuedReceipt } from '#lib/receipt-queue.ts';

	interface Props {
		receipts: QueuedReceipt<{ store: string; total: string }>[];
		/** The one in the form; -1, something else is, or nothing. */
		current: number;
		/** Saving or reading: not to be changed meanwhile. */
		busy: boolean;
		/** Several photos still being read, by which one it goes. */
		batch: { at: number; of: number } | null;
		/** More photos were chosen than are read at once. */
		leftOut: boolean;
		onopen: (i: number) => void;
		/** Those left, not to be put in. */
		ondiscard: () => void;
	}
	let { receipts, current, busy, batch, leftOut, onopen, ondiscard }: Props = $props();

	const left = $derived(pendingCount(receipts));
	const MARK = { pendiente: '', guardado: '✓ ', saltado: '– ' };
	const STATE = { pendiente: 'por revisar', guardado: 'guardado', saltado: 'saltado' };
</script>

<section
	aria-label="Tickets por revisar"
	class="mb-3 rounded-lg border border-amber-500/40 bg-zinc-900 p-3 text-sm"
>
	<div class="mb-2 flex items-center justify-between gap-2">
		<p class="font-semibold" aria-live="polite">
			{current >= 0
				? `Ticket ${current + 1} de ${receipts.length}`
				: !left
					? 'Todo revisado hasta ahora'
					: left === 1
						? 'Queda un ticket por guardar'
						: `Quedan ${left} tickets por guardar`}
		</p>
		<button
			type="button"
			class="text-zinc-400 hover:text-white hover:underline disabled:opacity-40"
			disabled={busy}
			onclick={ondiscard}
			>Descartar {left === 1 && !batch ? 'el que queda' : 'los que quedan'}</button
		>
	</div>
	{#if batch}
		<p class="mb-2 text-zinc-400">Leyendo la foto {batch.at} de {batch.of}…</p>
	{/if}
	{#if leftOut}
		<p class="mb-2 text-amber-300">
			Solo se leen 20 fotos de una vez: elige las demás cuando acabes con estas.
		</p>
	{/if}
	<ol class="flex flex-wrap gap-2">
		{#each receipts as { draft, state }, i (i)}
			<li class="max-w-full">
				<button
					type="button"
					class={[
						'max-w-full truncate rounded-full border px-3 py-1.5',
						i === current ? 'border-amber-500 bg-amber-950/60' : 'border-zinc-700',
						state === 'pendiente' ? 'hover:bg-zinc-800' : 'text-zinc-500'
					]}
					aria-current={i === current}
					disabled={busy || state === 'guardado' || i === current}
					onclick={() => onopen(i)}
				>
					{MARK[state]}{draft.store || `Ticket ${i + 1}`}{draft.total ? ` · ${draft.total} €` : ''}
					<span class="sr-only">({STATE[state]})</span>
				</button>
			</li>
		{/each}
	</ol>
</section>
