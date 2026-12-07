<!--
@component
A bought one's tracking (lib/tracking.ts, Deseos and Comprados): «Ver el envío», where it comes from, and for
who bought it, pasting one and «Ha llegado». Its forms go to the page's own actions (`?/tracking`).
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { countryName, flagOf } from '#lib/tracking.ts';
	import { field, primary, secondary } from '#lib/styles.ts';
	import { seenOn } from '#lib/wishes.ts';
	import type { WishView } from '#lib/server/wishes.ts';

	/** `ids`: its whole parcel (several bought with the same tracking), changed and come together. */
	let { w, ids = [] }: { w: WishView; ids?: number[] } = $props();
	/** Its tracking being pasted. */
	let pasting = $state(false);
</script>

{#if w.bought}
	{@const b = w.bought}
	{#if b.tracking}
		<a
			href={b.tracking.url}
			target="_blank"
			rel="noopener noreferrer"
			class="text-amber-400 hover:underline">🚚 Ver el envío · {b.tracking.carrier}</a
		>
	{/if}
	{#if b.mine && !b.received}
		{#if pasting}
			<form
				method="post"
				action="?/tracking"
				class="flex w-full flex-wrap gap-2"
				use:enhance={() =>
					async ({ result, update }) => {
						await update();
						if (result.type === 'success') pasting = false;
					}}
			>
				<input type="hidden" name="id" value={w.id} />
				{#if ids.length > 1}<input type="hidden" name="ids" value={ids.join(',')} />{/if}
				<!-- svelte-ignore a11y_autofocus -->
				<input
					name="seguimiento"
					autofocus
					value={b.tracking?.url ?? ''}
					placeholder="Pega el enlace o el número del correo (si lo hay)"
					aria-label="Seguimiento del envío"
					class="{field} min-w-0 flex-1 py-1 text-sm"
				/>
				<!-- Sometimes all the shop says: the day it comes. -->
				<label class="flex items-center gap-2 text-sm text-zinc-400">
					Llega el
					<input
						type="date"
						name="llega"
						value={b.expected ?? ''}
						min={b.on}
						class="{field} py-1 text-sm"
					/>
				</label>
				<button class={primary}>Guardar</button>
				{#if b.tracking || b.expected}
					<!-- Out of «En camino» without saying it came: a wrong one, an order cancelled. -->
					<button name="quitar" value="1" class={secondary}>Quitar el seguimiento</button>
				{/if}
				<button type="button" class={secondary} onclick={() => (pasting = false)}>Cancelar</button>
			</form>
		{:else}
			<button type="button" class="text-zinc-400 hover:underline" onclick={() => (pasting = true)}
				>{b.tracking || b.expected ? 'Cambiar' : '🚚 Seguimiento o fecha'}</button
			>
		{/if}
	{/if}
	{#if b.expected && !b.received}
		<span class="text-zinc-300">llega {seenOn(`${b.expected}T12:00:00`)}</span>
	{/if}
	{#if b.origin && !b.received}
		<!-- From abroad: a longer wait, maybe customs. -->
		<span class="text-zinc-400" title="País desde el que se envía"
			>{flagOf(b.origin)} desde {countryName(b.origin)}</span
		>
	{/if}
	{#if b.mine && (b.tracking || b.expected) && !b.received}
		<form method="post" action="?/received" use:enhance>
			<input type="hidden" name="id" value={w.id} />
			{#if ids.length > 1}<input type="hidden" name="ids" value={ids.join(',')} />{/if}
			<button class="text-emerald-400 hover:underline"
				>{ids.length > 1 ? `Ha llegado todo (${ids.length})` : 'Ha llegado'}</button
			>
		</form>
	{:else if b.received}
		<span class="text-zinc-400">llegó {seenOn(`${b.received}T12:00:00`)}</span>
	{/if}
{/if}
