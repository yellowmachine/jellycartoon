<script lang="ts">
	import { enhance } from '$app/forms';
	import { sourceHost, type SourceCard } from '#lib/pizca/source.ts';

	/**
	 * A source suggested in Preguntar (#711): what site, what for, the address as it would be asked
	 * (only the holes change), «Probar» with what to ask and «Añadir» into «Reglas → Fuentes»,
	 * through /preguntar's actions from any page (the side panel, #504). The AI wrote it from what it
	 * knows: trying it first says whether the site really answers so.
	 */
	let {
		card,
		message,
		index,
		ondone
	}: {
		card: SourceCard;
		message: number;
		index: number;
		ondone?: (card: SourceCard) => void;
	} = $props();

	let adding = $state(false);
	let trying = $state(false);
	let problem = $state<string | null>(null);
	let tried = $state<{ results: Record<string, unknown>[] } | { problem: string } | null>(null);
	const failed = (result: { type: string; data?: Record<string, unknown> }) =>
		result.type === 'failure' ? String(result.data?.message ?? 'No se pudo') : 'No se pudo';
</script>

<div class="mt-2 rounded-xl border border-zinc-700 bg-zinc-900/80 p-3">
	<p class="text-sm font-semibold text-zinc-300">🌐 Fuente para las órdenes</p>
	<p class="mt-1 text-zinc-100">
		{card.def.label ?? card.def.name}
		<span class="text-sm text-zinc-500">· {sourceHost(card.def.url)}</span>
	</p>
	{#if card.def.does}<p class="text-sm text-zinc-300">{card.def.does}</p>{/if}
	{#if card.why}<p class="mt-1 text-sm text-zinc-400">{card.why}</p>{/if}
	<details class="mt-1 text-xs text-zinc-500">
		<summary class="cursor-pointer">Qué pide y qué lee</summary>
		<p class="mt-1 font-mono break-all text-zinc-400">{card.def.url}</p>
		<p class="mt-1">
			Lee: {Object.entries(card.def.fields)
				.map(([f, d]) => `${f} (${d.path})`)
				.join(', ')}
		</p>
	</details>

	<form
		method="post"
		action="/preguntar?/probarFuente"
		class="mt-2 flex flex-wrap items-end gap-2"
		use:enhance={() => {
			trying = true;
			tried = null;
			return async ({ result }) => {
				trying = false;
				tried =
					result.type === 'success' && result.data?.probada
						? (result.data.probada as typeof tried)
						: { problem: failed(result) };
			};
		}}
	>
		<input type="hidden" name="message" value={message} />
		<input type="hidden" name="card" value={index} />
		{#each Object.entries(card.def.params) as [p, d] (p)}
			<label class="text-xs text-zinc-400"
				>{d.label ?? p}
				<input
					name="p_{p}"
					required
					class="mt-0.5 block w-40 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm text-zinc-100"
				/>
			</label>
		{/each}
		<button
			disabled={trying}
			class="rounded-md border border-zinc-700 px-3 py-1 text-sm hover:bg-zinc-800 disabled:opacity-50"
			>{trying ? 'Probando…' : 'Probar'}</button
		>
	</form>
	{#if tried && 'problem' in tried}
		<p class="mt-2 text-sm text-red-400">{tried.problem}</p>
	{:else if tried && !tried.results.length}
		<p class="mt-2 text-sm text-zinc-400">No contesta nada para eso.</p>
	{:else if tried}
		<pre class="mt-2 overflow-x-auto rounded bg-zinc-950 p-2 text-xs text-zinc-200">{JSON.stringify(
				tried.results,
				null,
				1
			)}</pre>
	{/if}

	{#if card.added}
		<p class="mt-2 text-sm text-emerald-400">
			✓ Añadida en <a href="/reglas?ver=fuentes" class="underline">Reglas → Fuentes</a>
		</p>
	{:else}
		<form
			method="post"
			action="/preguntar?/fuente"
			class="mt-2"
			use:enhance={() => {
				adding = true;
				problem = null;
				// Not update(): from another page it would take there (Kit 3).
				return async ({ result }) => {
					adding = false;
					if (result.type === 'success' && result.data?.fuente)
						ondone?.(result.data.fuente as SourceCard);
					else problem = failed(result);
				};
			}}
		>
			<input type="hidden" name="message" value={message} />
			<input type="hidden" name="card" value={index} />
			<button
				disabled={adding}
				class="rounded-md bg-amber-500 px-3 py-1 text-sm font-medium text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
				>{adding ? 'Añadiendo…' : 'Añadir'}</button
			>
		</form>
	{/if}
	{#if problem}<p class="mt-2 text-sm text-red-400">{problem}</p>{/if}
</div>
