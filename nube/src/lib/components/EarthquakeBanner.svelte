<!--
@component
«Terremotos cerca» (#795), on every page, as AEMET's warnings: the strongest of the last hours near
where the family lives, with the others inside. «Visto» hides those there are, for this person on
this device; a new one brings it back. Asked every few minutes and on coming back to the app, which
is when someone who felt it looks.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { agoText } from '#lib/cars.ts';
	import { kmText, magnitudeText, SHOWN_MS, strongest, type Earthquake } from '#lib/earthquakes.ts';
	import { vista } from '#lib/vista.svelte.ts';

	const ASK_MS = 5 * 60_000;
	/** Coming back again and again does not ask each time. */
	const AGAIN_MS = 60_000;

	let all = $state<Earthquake[]>([]);
	/** Seen: its id, and when it is over (to forget it then). */
	let seen = $state<Record<string, number>>({});
	let open = $state(false);
	let now = $state(Date.now());
	let askedAt = 0;

	const seenKey = $derived(`terremotos-vistos:${page.data.user?.id ?? ''}`);
	const showing = $derived(all.filter((q) => now - q.at < SHOWN_MS && !(q.id in seen)));
	const main = $derived(strongest(showing));
	const others = $derived(showing.filter((q) => q !== main));

	async function load() {
		askedAt = Date.now();
		const res = await fetch('/api/terremotos').catch(() => null);
		if (res?.ok) all = await res.json();
		now = Date.now();
	}

	function back() {
		if (document.visibilityState === 'visible' && Date.now() - askedAt > AGAIN_MS) void load();
	}

	function markSeen() {
		seen = { ...seen, ...Object.fromEntries(showing.map((q) => [q.id, q.at + SHOWN_MS])) };
		open = false;
		try {
			localStorage.setItem(seenKey, JSON.stringify(seen));
		} catch {
			// No storage: hidden until the page is reloaded.
		}
	}

	onMount(() => {
		try {
			const kept = JSON.parse(localStorage.getItem(seenKey) ?? '{}') as Record<string, number>;
			seen = Object.fromEntries(Object.entries(kept).filter(([, until]) => until > Date.now()));
		} catch {
			// Nothing seen.
		}
		void load();
		const ask = setInterval(load, ASK_MS);
		const tick = setInterval(() => (now = Date.now()), 30_000);
		return () => {
			clearInterval(ask);
			clearInterval(tick);
		};
	});
</script>

<svelte:document onvisibilitychange={back} />

{#if main}
	<div
		class="border-b border-amber-500/50 bg-amber-500/15 px-4 py-2 text-center text-amber-100"
		role="status"
	>
		<div class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
			<button class="text-base hover:underline" aria-expanded={open} onclick={() => (open = !open)}>
				<strong>Terremoto de {magnitudeText(main.magnitude)}</strong>
				{kmText(main.km)}, {agoText(new Date(main.at), new Date(now))}{#if others.length}<span
						class="text-sm opacity-80">{` · y ${others.length} más`}</span
					>{/if}
			</button>
			<button
				class="rounded-md border border-amber-400/50 px-3 py-1 text-sm hover:bg-amber-500/20"
				onclick={markSeen}>Visto</button
			>
		</div>
		{#if open}
			<div class="mx-auto mt-2 max-w-2xl space-y-2 text-left text-sm">
				<ul>
					{#each [main, ...others] as q (q.id)}
						<li>
							{magnitudeText(q.magnitude)}, {q.zone}, {kmText(q.km)} de casa, {agoText(
								new Date(q.at),
								new Date(now)
							)}
							{#if !vista.kiosk}· <a href={q.url} class="underline" target="_blank" rel="noreferrer"
									>Ver en el IGN</a
								>{/if}
						</li>
					{/each}
				</ul>
				<p>Puede haber réplicas. Si se ha notado fuerte:</p>
				<ul class="list-disc pl-5 opacity-90">
					<li>Con réplicas: agáchate, cúbrete bajo una mesa y agárrate.</li>
					<li>Si hay daños, cierra el agua, la luz y el gas, y no enciendas fuego.</li>
					<li>Para salir, por las escaleras. Fuera, lejos de fachadas, muros y postes.</li>
					<li>En la costa, si ha sido fuerte o largo, ve a un sitio alto y lejos del mar.</li>
					<li>El teléfono, solo si hace falta. Con heridos o peligro, al 112.</li>
				</ul>
				<p class="text-xs opacity-70">
					No es una alerta: el IGN lo publica minutos después, y puede corregir la magnitud. Datos y
					consejos: Instituto Geográfico Nacional.
				</p>
				{#if !vista.kiosk}
					<a href="/emergencias" class="inline-block underline">Teléfonos de emergencias</a>
				{/if}
			</div>
		{/if}
	</div>
{/if}
