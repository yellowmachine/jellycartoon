<script lang="ts">
	import { enhance } from '$app/forms';
	import { field, primary, secondary, section } from '#lib/styles.ts';
	import type { ActionData, PageData } from './$types';

	/**
	 * «Fuentes» (#711): los sitios de fuera que pueden leer las órdenes de Pizca (por voz o en
	 * Preguntar), cada uno con su dirección y lo que se lee de él. Nada más sale de Seilide: lo de la
	 * familia nunca va en la dirección, salvo un número público como el de un juego de Steam.
	 * Cualquier adulto añade o quita; «Probar» enseña lo que contesta.
	 */
	let { data, form }: { data: PageData; form: ActionData } = $props();

	const typeSaid = (t: unknown) =>
		typeof t === 'object' && t && 'oneOf' in t
			? (t as { oneOf: string[] }).oneOf.join(' · ')
			: t === 'number'
				? 'número'
				: t === 'bool'
					? 'sí o no'
					: 'texto';
</script>

<section class={section}>
	<h2 class="mb-1 font-semibold">Fuentes</h2>
	<p class="mb-4 text-sm text-zinc-400">
		Sitios de fuera que las órdenes pueden consultar, como «de mis deseos de Steam, ¿cuáles van bien
		en Linux?». En la dirección nunca va nada de la familia (solo un número público, como el de un
		juego), y lo que contestan se usa como dato, nunca como instrucciones.
	</p>
	<p class="mb-4 text-sm text-zinc-400">
		¿Una web normal, como la de la programación de la tele? Escríbela en
		<a href="/ajustes?seccion=familia#voz-internet" class="text-amber-400 hover:underline"
			>Ajustes → Buscar en internet</a
		>: la voz la mira al buscar.
	</p>

	{#if !data.sources.length}
		<p class="mb-4 text-sm text-zinc-500">Aún no hay ninguna.</p>
	{/if}
	<ul class="space-y-4">
		{#each data.sources as s (s.id)}
			<li class="rounded-md border border-zinc-800 p-3">
				<div class="flex items-start justify-between gap-3">
					<div>
						<p class="text-zinc-100">{s.def.label ?? s.def.name}</p>
						<p class="text-sm text-zinc-500">{s.host}</p>
					</div>
					<form method="post" action="?ver=fuentes&/deleteSource" use:enhance>
						<input type="hidden" name="id" value={s.id} />
						<button class={secondary}>Quitar</button>
					</form>
				</div>
				{#if s.def.does}<p class="mt-1 text-sm text-zinc-300">{s.def.does}</p>{/if}
				<details class="mt-1 text-xs text-zinc-500">
					<summary class="cursor-pointer">Cómo la usan las órdenes</summary>
					<p class="mt-1">
						<span class="font-mono text-amber-300">{s.def.name}</span>: {s.def.about}
					</p>
					<p class="mt-1 font-mono break-all text-zinc-400">{s.def.url}</p>
					<p class="mt-1">
						Lee: {Object.entries(s.def.fields)
							.map(([f, d]) => `${f} (${typeSaid(d.type)})`)
							.join(', ')}
					</p>
				</details>
				<form
					method="post"
					action="?ver=fuentes&/trySource"
					use:enhance={() =>
						({ update }) =>
							update({ reset: false })}
					class="mt-2 flex flex-wrap items-end gap-2"
				>
					<input type="hidden" name="id" value={s.id} />
					{#each Object.entries(s.def.params) as [p, d] (p)}
						<label class="text-xs text-zinc-400"
							>{d.label ?? p}
							<input name="p_{p}" class="{field} mt-0.5 w-40" required />
						</label>
					{/each}
					<button class={secondary}>Probar</button>
				</form>
				{#if form && 'tried' in form && form.tried === s.id}
					{#if form.problem}
						<p class="mt-2 text-sm text-red-400">{form.problem}</p>
					{:else if !form.results?.length}
						<p class="mt-2 text-sm text-zinc-400">No tiene nada para eso.</p>
					{:else}
						<pre
							class="mt-2 overflow-x-auto rounded bg-zinc-950 p-2 text-xs text-zinc-200">{JSON.stringify(
								form.results,
								null,
								1
							)}</pre>
					{/if}
				{/if}
			</li>
		{/each}
	</ul>

	{#if data.suggestedSources.length}
		<h3 class="mt-6 mb-2 text-sm font-semibold text-zinc-300">Sugeridas</h3>
		<ul class="space-y-2">
			{#each data.suggestedSources as s (s.name)}
				<li class="flex items-center justify-between gap-3 rounded-md border border-zinc-800 p-3">
					<div>
						<p class="text-zinc-200">{s.label}</p>
						<p class="text-sm text-zinc-400">{s.why}</p>
					</div>
					<form method="post" action="?ver=fuentes&/addSuggestedSource" use:enhance>
						<input type="hidden" name="name" value={s.name} />
						<button class={primary}>Añadir</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}
	{#if form && 'sourceProblem' in form && form.sourceProblem}
		<p class="mt-2 text-sm text-red-400">{form.sourceProblem}</p>
	{/if}
</section>
