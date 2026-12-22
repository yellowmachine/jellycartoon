<script lang="ts">
	import { onMount } from 'svelte';
	import { formatBytes } from 'comun/format.ts';
	import UploadItems from 'comun/components/UploadItems.svelte';
	import UploadPicker from 'comun/components/UploadPicker.svelte';
	import { filmFile, validYear } from '#lib/film-names.ts';
	import { filmUpload as up } from '#lib/film-upload.svelte.ts';
	import type { UploadItem } from 'comun/upload-list.svelte.ts';
	import type { PageProps } from './$types';

	/** Cine → Subir (#785): films from the browser, at home, with their title and year. */

	let { data }: PageProps = $props();

	const list = up.list;
	let leftHalfway = $state(false);

	/** The name it will have; null if it cannot be. */
	const fileOf = (item: UploadItem) => {
		const plan = up.plans.get(item.id);
		return plan ? filmFile(plan.title, plan.year, item.path) : null;
	};
	const titles = $derived(new Map(data.films.map((f) => [f.title.toLowerCase(), f.year])));

	/** Why one is not as it should be; `stops`, it keeps them from starting. */
	function warning(item: UploadItem): { text: string; stops: boolean } | null {
		const plan = up.plans.get(item.id);
		if (!plan?.title.trim()) return { text: 'Falta el título', stops: true };
		if (plan.year !== null && !validYear(plan.year))
			return { text: 'Ese año no vale', stops: true };
		const file = fileOf(item);
		if (!file) return { text: 'Ese título no vale', stops: true };
		if (list.items.some((i) => i.id !== item.id && fileOf(i) === file))
			return { text: 'Repetida en la lista', stops: true };
		const year = titles.get(plan.title.trim().toLowerCase());
		// Another of the same name, from another year: not the same.
		if (year !== undefined && (!year || !plan.year || year === plan.year))
			return { text: 'Ya hay una que se llama así', stops: false };
		return null;
	}
	const canStart = $derived(!list.items.some((i) => warning(i)?.stops));

	const smaller = $derived(list.items.some((i) => up.plans.get(i.id)?.smaller));
	const asTheyAre = $derived(list.items.some((i) => !up.plans.get(i.id)?.smaller));

	function label(item: UploadItem) {
		const plan = up.plans.get(item.id);
		return plan ? `${plan.title}${plan.year ? ` (${plan.year})` : ''}` : item.path;
	}

	onMount(() => {
		leftHalfway = list.leftHalfway();
	});
</script>

<svelte:head>
	<title>Subir películas · JellyCartoon</title>
</svelte:head>

<a href="/cine" class="text-sm text-zinc-400 hover:text-white">← Cine</a>
<h1 class="mt-3 mb-6 text-2xl font-bold">Subir películas</h1>

{#if !data.writable}
	<div class="rounded-lg border border-amber-500/40 bg-zinc-900 p-4 text-sm">
		<p class="mb-2 font-semibold text-amber-400">No se puede escribir en la carpeta de Cine</p>
		<p class="text-zinc-300">
			En el ordenador de la casa, la carpeta de <code>HOST_CINEMA_DIR</code> tiene que ser del
			usuario con el que corre la app (<code>PUID</code>).
		</p>
	</div>
{:else}
	<UploadPicker
		label="Subir películas"
		accept="video/*,.mkv,.avi,.ts,.m2ts"
		disabled={list.busy}
		onadd={(chosen) => up.add(chosen)}
	/>
	<p class="mt-3 text-xs text-zinc-500">
		Un archivo por película. Caben {formatBytes(data.room)}.
	</p>
	{#if leftHalfway && !list.items.length}
		<p class="mt-3 text-sm text-amber-400">
			Quedó una subida a medias: elige otra vez el mismo archivo, con el mismo título y año, y
			seguirá por donde iba.
		</p>
	{/if}

	{#if list.items.length || up.notVideo}
		<UploadItems
			{list}
			room={data.room}
			left={up.notVideo ? `${up.notVideo} sin subir porque no son vídeos` : undefined}
			{canStart}
			nameOf={label}
			onstart={() => up.start(data.endpoint)}
			onreset={() => up.reset()}
		>
			{#snippet waiting()}
				<p class="mb-3 text-sm text-zinc-400">
					Revisa el título y el año: con ellos se busca la ficha de cada película.
				</p>
				<ul class="divide-y divide-zinc-800 rounded-lg bg-zinc-900">
					{#each list.items as item (item.id)}
						{@const plan = up.plans.get(item.id)}
						{@const problem = warning(item)}
						{#if plan}
							<li class="px-3 py-3 text-sm">
								<div class="flex flex-wrap items-center gap-2">
									<input
										aria-label="Título de {item.path}"
										placeholder="Título"
										value={plan.title}
										oninput={(e) => up.change(item, { title: e.currentTarget.value })}
										class="min-w-0 flex-1 basis-48 rounded-md border-zinc-700 bg-zinc-950 px-2 py-1 text-white"
									/>
									<input
										type="number"
										aria-label="Año de {item.path}"
										placeholder="Año"
										value={plan.year}
										oninput={(e) =>
											up.change(item, {
												year: e.currentTarget.value ? e.currentTarget.valueAsNumber : null
											})}
										class="w-24 rounded-md border-zinc-700 bg-zinc-950 px-2 py-1 text-white"
									/>
									<span class="shrink-0 text-xs text-zinc-500">{formatBytes(item.size)}</span>
									<button
										class="shrink-0 px-1 text-xs text-zinc-400 hover:text-white"
										aria-label="Quitar {item.path}"
										title="Quitar"
										onclick={() => list.remove(item)}>✕</button
									>
								</div>
								<p class="mt-1 truncate text-xs text-zinc-500" title={item.path}>
									{item.path}
									{#if problem}<span class={problem.stops ? 'text-red-400' : 'text-amber-400'}
											>· {problem.text}</span
										>{/if}
								</p>
								{#if up.canShrink(item)}
									<label class="mt-2 flex items-center gap-2 text-zinc-300">
										<input
											type="checkbox"
											checked={plan.smaller}
											onchange={(e) => up.change(item, { smaller: e.currentTarget.checked })}
											class="rounded border-zinc-600 bg-zinc-950"
										/>
										Es un disco recién ripeado: hacerlo más pequeño
									</label>
								{/if}
							</li>
						{/if}
					{/each}
				</ul>
				{#if smaller}
					<p class="mt-3 text-xs text-zinc-500">
						Las que se hacen más pequeñas tardan horas en salir en Cine: el ordenador lo hace
						mientras nadie usa el salón. Si ya vienen comprimidas, mejor sin marcar.
					</p>
				{/if}
			{/snippet}
			{#snippet doneText()}
				Hecho.
				{#if asTheyAre}Aparecen en Cine en unos segundos.{/if}
				{#if smaller}
					Las que se hacen más pequeñas van saliendo en
					<a href="/library/entrada" class="text-amber-400 underline">Gestión → Entrada</a>.
				{/if}
			{/snippet}
			{#snippet doneLink()}
				<a
					href="/cine?orden=recientes"
					class="rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400"
					>Ver en Cine</a
				>
			{/snippet}
		</UploadItems>
	{/if}
{/if}
