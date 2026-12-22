<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import { formatBytes } from 'comun/format.ts';
	import { poll } from 'comun/poll.ts';
	import UploadItems from 'comun/components/UploadItems.svelte';
	import UploadPicker from 'comun/components/UploadPicker.svelte';
	import { seriesUpload as up } from '#lib/series-upload.svelte.ts';
	import type { UploadItem } from 'comun/upload-list.svelte.ts';
	import type { PageProps } from './$types';

	/**
	 * Series → Subir (#785): episodes from the browser, at home. Which series, and how each file
	 * will be (season, number, title) before sending it; then converted, as any other.
	 */

	let { data }: PageProps = $props();

	/** Back to a list begun before: of which series, before the address says none. */
	const before = up.list.items.length ? up.seriesId : null;

	let leftHalfway = $state(false);
	let seasonForAll = $state<number | null>(null);

	const list = up.list;
	const key = (p: { season: number; number: number }) => `${p.season}x${p.number}`;
	/** The series chosen, or the one whose name was written as a new one. */
	const sameName = $derived(
		up.newName.trim()
			? data.series.find((s) => s.title.toLowerCase() === up.newName.trim().toLowerCase())
			: undefined
	);
	const existing = $derived(new Set(data.existing.map(key)));

	const valid = (n: number | null | undefined, max: number) =>
		Number.isInteger(n) && n! >= 0 && n! <= max;
	const times = $derived.by(() => {
		const count: Record<string, number> = {};
		for (const v of up.videos) {
			const plan = up.plans.get(v.id);
			if (plan) count[key(plan)] = (count[key(plan)] ?? 0) + 1;
		}
		return count;
	});
	/** Why one is not as it should be; the first two keep it from starting. */
	function warning(item: UploadItem): { text: string; stops: boolean } | null {
		const plan = up.planOf(item);
		if (!plan || !valid(plan.season, 99) || !valid(plan.number, 999))
			return { text: 'Falta la temporada o el número', stops: true };
		if (times[key(plan)] > 1) return { text: 'Repetido en la lista', stops: true };
		if (existing.has(key(plan))) return { text: 'Ya está: no se sube', stops: false };
		return null;
	}
	const there = (item: UploadItem) => {
		const plan = up.planOf(item);
		return Boolean(plan && existing.has(key(plan)));
	};
	const toSend = $derived(list.items.reduce((sum, i) => sum + (there(i) ? 0 : i.size), 0));
	const named = $derived(Boolean(up.seriesId || (up.newName.trim() && !sameName)));
	const canStart = $derived(named && toSend > 0 && !up.videos.some((v) => warning(v)?.stops));

	const left = $derived(
		[
			up.notVideo && `${up.notVideo} sin subir porque no son vídeos`,
			up.orphans && `${up.orphans} subtítulos sin su vídeo`
		]
			.filter(Boolean)
			.join(' · ')
	);

	/** `?serie=`: its episodes come with the page, and those without a number go after them. */
	async function choose(id: number | null) {
		// Those just sent, out of the way of another series'.
		if (list.finished && id !== up.seriesId) up.reset();
		await goto(id ? `/subir?serie=${id}` : '/subir', { replace: true, reset: false });
	}
	// From the address: the select, or «Subir capítulos» in a series' page. While it sends, its own.
	$effect(() => {
		const id = data.selected;
		const there = data.existing;
		untrack(() => {
			if (list.started) return;
			if (up.seriesId === id && !up.videos.length) return;
			up.seriesId = id;
			if (id) up.newName = '';
			up.replan(there);
		});
	});

	function label(item: UploadItem) {
		const plan = up.planOf(item);
		if (!plan) return item.path;
		const lang = up.subtitles.get(item.id);
		return [
			`T${plan.season} · ${plan.number}`,
			plan.title,
			lang && `subtítulos${lang.lang ? ` (${lang.lang})` : ''}`
		]
			.filter(Boolean)
			.join(' · ');
	}

	/** The one they went into: a new one is there after the scan. */
	const mine = $derived(
		data.series.find((s) =>
			up.seriesId ? s.id === up.seriesId : s.title.toLowerCase() === up.newName.trim().toLowerCase()
		)
	);
	const inQueue = $derived(data.series.reduce((sum, s) => sum + s.converting, 0));

	// How the conversion goes, while it sends and after.
	$effect(() => {
		if (!list.started) return;
		return poll(() => invalidate('series:subir'), 5000);
	});

	onMount(() => {
		leftHalfway = list.leftHalfway();
		if (before && !data.selected) void choose(before);
	});
</script>

<svelte:head>
	<title>Subir capítulos · JellyCartoon</title>
</svelte:head>

{#if !data.writable}
	<div class="rounded-lg border border-amber-500/40 bg-zinc-900 p-4 text-sm">
		<p class="mb-2 font-semibold text-amber-400">No se puede escribir en la carpeta de series</p>
		<p class="text-zinc-300">
			En el ordenador de la casa, la carpeta de <code>HOST_MEDIA_DIR</code> tiene que ser del
			usuario con el que corre la app (<code>PUID</code>).
		</p>
	</div>
{:else}
	<UploadPicker
		label="Subir capítulos"
		disabled={list.busy}
		accept="video/*,.mkv,.avi,.ts,.m2ts,.vob,.srt,.vtt,.ass,.ssa"
		onadd={(chosen) => up.add(chosen, data.existing)}
	>
		<div class="mb-4 flex flex-wrap items-end gap-3">
			<label class="flex max-w-full min-w-0 flex-col gap-1 text-sm text-zinc-400">
				Serie
				<select
					value={up.seriesId ?? ''}
					onchange={(e) => choose(Number(e.currentTarget.value) || null)}
					disabled={list.busy}
					class="max-w-full rounded-md border-zinc-700 bg-zinc-900 text-white"
				>
					<option value="">Una nueva</option>
					{#each data.series as s (s.id)}
						<option value={s.id}>{s.title}</option>
					{/each}
				</select>
			</label>
			{#if !up.seriesId}
				<label class="flex min-w-0 flex-1 flex-col gap-1 text-sm text-zinc-400 sm:max-w-sm">
					Cómo se llama
					<input
						bind:value={up.newName}
						disabled={list.busy}
						placeholder="Nombre de la serie"
						class="w-full min-w-0 rounded-md border-zinc-700 bg-zinc-900 text-white"
					/>
				</label>
			{/if}
		</div>
		{#if sameName && !list.started}
			<p class="mb-3 text-sm text-amber-400">
				Ya hay una serie que se llama así.
				<button class="underline" onclick={() => choose(sameName.id)}>Subir a esa</button>
			</p>
		{/if}
	</UploadPicker>
	<p class="mt-3 text-xs text-zinc-500">
		Vídeos, con sus subtítulos sueltos si los tienen (.srt, .vtt, .ass). Después se convierten para
		verlos en cualquier aparato. Caben {formatBytes(data.room)}.
	</p>
	{#if leftHalfway && !list.items.length}
		<p class="mt-3 text-sm text-amber-400">
			Quedó una subida a medias: elige otra vez la misma serie y los mismos archivos, y seguirá por
			donde iba.
		</p>
	{/if}

	{#if list.items.length || left}
		<UploadItems
			{list}
			room={data.room}
			{left}
			{toSend}
			{canStart}
			nameOf={label}
			onstart={() => up.start(data.endpoint, there)}
			onreset={() => up.reset()}
		>
			{#snippet waiting()}
				{#if !named && up.videos.length}
					<p class="mb-3 text-sm text-amber-400">
						Elige la serie, o escribe el nombre de la nueva.
					</p>
				{/if}
				{#if up.videos.length}
					<form
						class="mb-3 flex flex-wrap items-center gap-2 text-sm text-zinc-400"
						onsubmit={(e) => {
							e.preventDefault();
							if (valid(seasonForAll, 99)) up.seasonForAll(seasonForAll!, data.existing);
						}}
					>
						<label class="flex items-center gap-2">
							Todos a la temporada
							<input
								type="number"
								min="0"
								max="99"
								bind:value={seasonForAll}
								class="w-20 rounded-md border-zinc-700 bg-zinc-900 text-white"
							/>
						</label>
						<button
							class="rounded-md bg-zinc-800 px-3 py-2 text-white hover:bg-zinc-700 disabled:opacity-50"
							disabled={!valid(seasonForAll, 99)}>Poner</button
						>
						<span class="text-xs text-zinc-500">La 0 es la de los extras.</span>
					</form>
				{/if}
				<ul class="divide-y divide-zinc-800 rounded-lg bg-zinc-900">
					{#each up.videos as item (item.id)}
						{@const plan = up.plans.get(item.id)}
						{@const problem = warning(item)}
						{@const subs = [...up.subtitles.values()].filter((s) => s.video === item.id).length}
						{#if plan}
							<li class="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm">
								<label class="flex items-center gap-1 text-zinc-400">
									T
									<input
										type="number"
										min="0"
										max="99"
										aria-label="Temporada de {item.path}"
										value={plan.season}
										oninput={(e) => up.change(item, { season: e.currentTarget.valueAsNumber })}
										class="w-16 rounded-md border-zinc-700 bg-zinc-950 px-2 py-1 text-white"
									/>
								</label>
								<label class="flex items-center gap-1 text-zinc-400">
									Cap.
									<input
										type="number"
										min="0"
										max="999"
										aria-label="Número de {item.path}"
										value={plan.number}
										oninput={(e) => up.change(item, { number: e.currentTarget.valueAsNumber })}
										class="w-20 rounded-md border-zinc-700 bg-zinc-950 px-2 py-1 text-white"
									/>
								</label>
								<div class="min-w-0 flex-1 basis-40">
									<p class="truncate">{plan.title || `Episodio ${plan.number}`}</p>
									<p class="truncate text-xs text-zinc-500" title={item.path}>
										{item.path}{subs
											? ` · ${subs === 1 ? 'con subtítulos' : `con ${subs} subtítulos`}`
											: ''}
									</p>
								</div>
								{#if problem}
									<span class={['text-xs', problem.stops ? 'text-red-400' : 'text-zinc-400']}
										>{problem.text}</span
									>
								{/if}
								<span class="shrink-0 text-xs text-zinc-500">{formatBytes(item.size)}</span>
								<button
									class="shrink-0 text-xs text-zinc-400 hover:text-white"
									aria-label="Quitar {item.path}"
									title="Quitar"
									onclick={() => up.remove(item)}>✕</button
								>
							</li>
						{/if}
					{/each}
				</ul>
			{/snippet}
			{#snippet doneText()}
				{#if data.worker !== 'running'}
					Subidos. La conversión está parada: se reanuda en
					<a href="/library" class="text-amber-400 underline">Gestión</a>.
				{:else if !mine}
					Subidos. En unos segundos empiezan a convertirse.
				{:else if mine.converting}
					Subidos. Quedan {mine.converting} por convertir de esta serie{inQueue > mine.converting
						? ` (${inQueue} en total)`
						: ''}: cada uno se puede ver en cuanto termina.
				{:else}
					Hecho. Si alguno no sale todavía, en unos segundos empieza a convertirse.
				{/if}
			{/snippet}
			{#snippet doneLink()}
				{#if mine}
					<a
						href="/series/{mine.id}"
						class="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400"
						>Ver la serie</a
					>
				{/if}
			{/snippet}
		</UploadItems>
	{/if}
{/if}
