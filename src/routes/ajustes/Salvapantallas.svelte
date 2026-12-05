<script lang="ts">
	import Guardado from 'comun/components/Guardado.svelte';
	import { enhance } from '$app/forms';
	import SalvapantallasSet from './SalvapantallasSet.svelte';
	import { section } from './styles.ts';
	import type { PageData, ActionData } from './$types';

	/**
	 * El salvapantallas de la vista TV (#706): encendido o no, y sus sets de series y películas, de los
	 * que pasa uno.
	 */
	let { data, form, tab }: { data: PageData; form: ActionData; tab: string } = $props();
</script>

{#if data.screensaver}
	{@const s = data.screensaver}
	<section class={section} id="salvapantallas">
		<h2 class="mb-1 font-semibold">Salvapantallas de la tele</h2>
		<p class="mb-4 text-sm text-zinc-400">
			A los 5 minutos sin tocar el mando, si no se está viendo nada, la vista TV va pasando
			fotogramas al azar del set activo, cada 12 segundos, con de qué son («Dragon Ball Z · T2 E14»)
			y la hora. Un set es un conjunto de series y películas: de las series, cualquier capítulo ya
			convertido. Sin un set activo no sale.
		</p>
		<form method="post" action="?seccion={tab}&/screensaverOn" use:enhance class="mb-4">
			<input type="hidden" name="on" value={s.on ? '0' : '1'} />
			<label class="flex items-center gap-2 text-sm">
				<input
					type="checkbox"
					checked={s.on}
					onchange={(e) => e.currentTarget.form?.requestSubmit()}
					class="rounded border-zinc-600 bg-zinc-950 text-amber-500"
				/>
				Salvapantallas encendido
			</label>
		</form>

		{#if s.sets.length}
			<ul class="mb-4 divide-y divide-zinc-800 rounded-md border border-zinc-800 text-sm">
				{#each s.sets as set (set.id)}
					<li>
						<details>
							<summary class="flex cursor-pointer items-center gap-3 p-2">
								<span class="shrink-0 font-medium">{set.name}</span>
								<span class="min-w-0 flex-1 truncate text-zinc-400">
									{set.seriesIds.length} series · {set.movieIds.length} películas
								</span>
								{#if set.active}
									<span class="shrink-0 text-amber-400">Activo</span>
								{:else}
									<form method="post" action="?seccion={tab}&/activateScreensaverSet" use:enhance>
										<input type="hidden" name="id" value={set.id} />
										<button class="shrink-0 text-amber-400 hover:underline">Usar este</button>
									</form>
								{/if}
							</summary>
							<div class="border-t border-zinc-800 p-3">
								<SalvapantallasSet {set} series={s.series} movies={s.movies} {tab} />
							</div>
						</details>
					</li>
				{/each}
			</ul>
		{/if}
		<h3 class="mb-2 text-sm text-zinc-300">Nuevo set</h3>
		<SalvapantallasSet set={null} series={s.series} movies={s.movies} {tab} />

		{#if form && 'section' in form && form.section === 'screensaver'}
			<p class="mt-3 text-sm break-words text-red-400">{form.message}</p>
		{:else if form && 'saved' in form && form.saved === 'screensaver'}
			<Guardado class="mt-3 block text-sm text-amber-400">✓ Guardado</Guardado>
		{/if}
	</section>
{/if}
