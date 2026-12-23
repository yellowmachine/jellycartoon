<script lang="ts">
	import GuideLink from '#lib/components/GuideLink.svelte';
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import Assistance from '#lib/components/Assistance.svelte';
	import PlacesMap from '#lib/components/PlacesMap.svelte';
	import { agoText, isMoving, MAX_CAR_NOTE, walkTo, whereAmI, type CarView } from '#lib/cars.ts';
	import { carDues, dueLine, DUE_LINK, isNear } from '#lib/due.ts';
	import { field, primary, section } from '#lib/styles.ts';
	import type { LngLat } from 'comun/road.ts';

	/**
	 * «¿Dónde está el coche?» (#317), in Viajes: each car of the family, where it is and since when,
	 * «Llévame» on foot, and «Aquí y ahora» to say it is where this phone is, with a note.
	 */
	let {
		cars,
		mine,
		map,
		problem
	}: {
		cars: CarView[];
		/** Their car, first. */
		mine: number | null;
		/** The app's own map is there. */
		map: boolean;
		problem: string | null;
	} = $props();

	const sorted = $derived([...cars].sort((a, b) => Number(b.id === mine) - Number(a.id === mine)));
	const marks = $derived(
		sorted.flatMap((c) => (c.place ? [{ at: c.place.at, label: c.name }] : []))
	);
	const today = new Date().toLocaleDateString('sv');
	/** The car whose «Asistencia» is open. */
	let assisting = $state<number | null>(null);
	let focus = $state<LngLat | null>(null);

	let now = $state(new Date());
	onMount(() => {
		const tick = setInterval(() => (now = new Date()), 30_000);
		return () => clearInterval(tick);
	});

	/** The car whose «Aquí y ahora» is asking the GPS, and why it could not. */
	let locating = $state<number | null>(null);
	let gpsProblem = $state<{ car: number; text: string } | null>(null);

	async function here(e: MouseEvent, carId: number) {
		const form = (e.currentTarget as HTMLButtonElement).form!;
		locating = carId;
		gpsProblem = null;
		try {
			const { lon, lat, accuracy } = await whereAmI();
			form.lon.value = String(lon);
			form.lat.value = String(lat);
			form.accuracy.value = String(accuracy);
			form.requestSubmit();
		} catch (err) {
			gpsProblem = { car: carId, text: (err as Error).message };
		} finally {
			locating = null;
		}
	}
</script>

<section class="{section} mt-6" id="coches">
	<h2 class="mb-3 font-semibold">
		¿Dónde está el coche?<GuideLink page="coche" label="el coche" />
	</h2>
	<ul class="flex flex-col gap-4">
		{#each sorted as c (c.id)}
			<li>
				<p class="font-medium">
					🚗 {c.name}{#if c.id === mine}<span class="font-normal text-zinc-400">
							· el tuyo</span
						>{/if}
				</p>
				{#if c.place}
					<p class="text-sm text-zinc-300">
						{#if isMoving(c.place, now)}
							En marcha{c.place.by ? ` con ${c.place.by}` : ''}
						{:else}
							{c.place.trip ? 'Acabó su viaje' : 'Aparcado'}
							{agoText(new Date(c.place.when), now)}{c.place.by ? ` · ${c.place.by}` : ''}
						{/if}
					</p>
					{#if c.place.note}
						<p class="text-sm text-amber-300">{c.place.note}</p>
					{/if}
					<p class="mt-1 flex gap-4 text-sm">
						<a
							href={walkTo(c.place.at)}
							target="_blank"
							rel="noreferrer"
							class="text-amber-400 hover:underline">Llévame</a
						>
						{#if map}
							<button class="text-amber-400 hover:underline" onclick={() => (focus = c.place!.at)}
								>En el mapa</button
							>
						{/if}
					</p>
				{:else}
					<p class="text-sm text-zinc-400">Aún no se sabe dónde está.</p>
				{/if}
				{#each carDues([c]).filter((d) => isNear(d, today)) as d (d.kind)}
					<p class="mt-1 text-sm text-amber-300">
						{dueLine(d, today)}.
						<a href={DUE_LINK} class="underline">Poner la siguiente</a>
					</p>
				{/each}
				{#if c.insurance.assistancePhone}
					<button
						class="mt-1 text-sm text-amber-400 hover:underline"
						aria-expanded={assisting === c.id}
						onclick={() => (assisting = assisting === c.id ? null : c.id)}>Asistencia</button
					>
					{#if assisting === c.id}
						<div class="mt-2"><Assistance cars={[c]} /></div>
					{/if}
				{/if}

				<form method="post" action="?/park" use:enhance class="mt-2 flex flex-wrap gap-2">
					<input type="hidden" name="id" value={c.id} />
					<input type="hidden" name="lon" />
					<input type="hidden" name="lat" />
					<input type="hidden" name="accuracy" />
					<input
						name="note"
						maxlength={MAX_CAR_NOTE}
						placeholder="Nota, si quieres: planta -2, plaza 47"
						class="{field} min-w-40 flex-1 text-sm"
					/>
					<button
						type="button"
						class={primary}
						disabled={locating !== null}
						onclick={(e) => here(e, c.id)}
						>{locating === c.id ? 'Buscando dónde estás…' : 'Aquí y ahora'}</button
					>
				</form>
				{#if gpsProblem?.car === c.id}
					<p class="mt-1 text-sm text-red-400">{gpsProblem.text}</p>
				{/if}
			</li>
		{/each}
	</ul>
	{#if problem}
		<p class="mt-2 text-sm text-red-400">{problem}</p>
	{/if}
	{#if map && marks.length}
		<div class="mt-4">
			<PlacesMap {marks} focus={focus ?? marks[0]!.at} />
		</div>
	{/if}
</section>
