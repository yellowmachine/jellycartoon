<script lang="ts">
	import type { Snippet } from 'svelte';
	import { formatBytes, formatRemaining } from '../format.ts';
	import {
		CHUNK,
		type UploadItem,
		type UploadList,
		type UploadStatus
	} from '../upload-list.svelte.ts';

	/** The files of an UploadList: the total and its buttons, and each one with its progress. */
	let {
		list,
		room = Infinity,
		left,
		toSend = list.total,
		canStart = true,
		nameOf = (item) => item.path,
		onstart,
		onreset,
		waiting,
		doneText,
		doneLink
	}: {
		list: UploadList;
		/** Bytes that fit; without it, all do (a bucket). */
		room?: number;
		/** What was left out of what was chosen, and why. */
		left?: string;
		/** Before starting: fewer bytes than the list's, when some are not to be sent. */
		toSend?: number;
		canStart?: boolean;
		nameOf?: (item: UploadItem) => string;
		onstart: () => void;
		onreset: () => void;
		/** Before starting, instead of the plain list. */
		waiting?: Snippet;
		doneText: Snippet;
		doneLink?: Snippet;
	} = $props();

	const fits = $derived(toSend <= room);
	const remaining = $derived.by(() => {
		const sent = list.sent;
		const seconds = (Date.now() - list.startedAt) / 1000;
		if (!list.busy || sent < CHUNK || seconds < 5) return null;
		return ((list.total - sent) / sent) * seconds;
	});

	const statusText: Record<UploadStatus, string> = {
		cola: 'En cola',
		subiendo: 'Subiendo',
		hecho: 'Subido',
		ya: 'Ya estaba',
		error: 'Error'
	};
	const percent = (part: number, whole: number) =>
		whole ? Math.min(100, Math.round((part / whole) * 100)) : 0;
</script>

<section class="mt-6">
	<div class="mb-3 flex flex-wrap items-center gap-3">
		<p class="text-sm">
			{#if list.started}
				<span class="font-semibold">{list.done} de {list.items.length}</span> · {formatBytes(
					list.sent
				)} de
				{formatBytes(list.total)}
				{#if remaining !== null}<span class="text-zinc-400">
						· quedan {formatRemaining(remaining)}</span
					>{/if}
				{#if list.failed}<span class="text-red-400"> · {list.failed} con error</span>{/if}
			{:else}
				<span class="font-semibold"
					>{list.items.length === 1 ? '1 archivo' : `${list.items.length} archivos`}</span
				>
				· {formatBytes(toSend)}
				{#if !fits}<span class="text-red-400">
						· no caben: quedan {formatBytes(room)} libres</span
					>{/if}
			{/if}
			{#if left}<span class="text-zinc-500"> · {left}</span>{/if}
		</p>
		<div class="ml-auto flex gap-2">
			{#if !list.started}
				<button class="rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700" onclick={onreset}
					>Quitar todo</button
				>
				<button
					class="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
					disabled={!fits || !list.items.length || !canStart}
					onclick={onstart}>Subir</button
				>
			{:else if list.busy}
				<button
					class="rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700"
					onclick={() => list.cancelAll()}>Cancelar todo</button
				>
			{:else}
				{@render doneLink?.()}
				<button class="rounded-md bg-zinc-800 px-4 py-2 hover:bg-zinc-700" onclick={onreset}
					>Subir más</button
				>
			{/if}
		</div>
	</div>
	{#if list.started}
		<div class="mb-4 h-2 overflow-hidden rounded bg-zinc-800">
			<div
				class="h-full bg-amber-500 transition-[width]"
				style:width="{list.total ? percent(list.sent, list.total) : 100}%"
			></div>
		</div>
	{/if}
	{#if list.finished && !list.failed}
		<p class="mb-3 text-sm text-zinc-400">{@render doneText()}</p>
	{/if}

	{#if !list.started && waiting}
		{@render waiting()}
	{:else}
		<ul class="divide-y divide-zinc-800 rounded-lg bg-zinc-900">
			{#each list.items as item (item.id)}
				<li class="flex items-center gap-3 px-3 py-2 text-sm">
					<div class="min-w-0 flex-1">
						<p class="truncate" title={item.path}>{nameOf(item)}</p>
						{#if item.status === 'subiendo'}
							<div class="mt-1 h-1 overflow-hidden rounded bg-zinc-800">
								<div
									class="h-full bg-amber-500"
									style:width="{percent(item.sent, item.size)}%"
								></div>
							</div>
						{/if}
					</div>
					<span class="shrink-0 text-xs text-zinc-500">{formatBytes(item.size)}</span>
					<span
						class={[
							'shrink-0 text-right text-xs sm:w-24',
							item.status === 'hecho' && 'text-green-400',
							item.status === 'ya' && 'text-zinc-400',
							item.status === 'error' && 'text-red-400',
							item.status === 'subiendo' && 'text-amber-400',
							item.status === 'cola' && 'text-zinc-500'
						]}
						title={item.problem}
						>{item.status === 'subiendo'
							? `${percent(item.sent, item.size)} %`
							: (item.problem ?? statusText[item.status])}</span
					>
					<div class="shrink-0 text-right sm:w-20">
						{#if item.status === 'error'}
							<button
								class="text-xs text-amber-400 hover:underline"
								onclick={() => list.retry(item)}>Reintentar</button
							>
						{:else if item.status === 'cola' || item.status === 'subiendo'}
							<button
								class="text-xs text-zinc-400 hover:text-white"
								aria-label="Quitar {nameOf(item)}"
								title={item.status === 'subiendo' ? 'Cancelar' : 'Quitar'}
								onclick={() => list.remove(item)}>✕</button
							>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>
