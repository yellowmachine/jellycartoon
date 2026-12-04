<script lang="ts">
	import MediaIcon from 'comun/components/MediaIcon.svelte';
	import { music } from 'comun/music-player.svelte.ts';
	import { musicTarget } from 'comun/music-target.svelte.ts';
	import { COUNTRIES, headlineAgo } from 'comun/radio.ts';
	import { untrack } from 'svelte';
	import { vista } from '#lib/vista.svelte.ts';
	import type { PageProps } from './$types';

	/**
	 * A station's own page (#691): what a shortcut to it opens. Put on on arriving after a touch (a
	 * station of the list, a shortcut); opened cold (a bookmark, the app starting), the browser would
	 * not let it sound: its big button is there for that. With its headlines (#387), on or not.
	 */
	let { data }: PageProps = $props();
	const station = $derived(data.station);
	const on = $derived(music.radio?.uuid === station.uuid);
	const playing = $derived(on && music.playing);
	let connecting = $state(false);
	/** Locked Vista (#532): its headlines without their links to other sites. */
	const external = $derived(!vista.kiosk);

	async function putOn() {
		if (on) return music.resume();
		connecting = true;
		await musicTarget.playRadio(station.uuid, false);
		connecting = false;
	}

	function toggle() {
		if (playing) music.pause();
		else void putOn();
	}

	// On arriving (and from one station's page to another's): on at once, if a touch brought it here.
	$effect(() => {
		void station.uuid;
		untrack(() => {
			if (playing) return;
			if (navigator.userActivation && !navigator.userActivation.isActive) return;
			void putOn();
		});
	});
</script>

<svelte:head>
	<title>{station.name} · Radio · Seilide</title>
</svelte:head>

<a href="/radio" class="mb-4 inline-block text-sm text-zinc-400 hover:text-white">← Radio</a>

<header class="mb-6 flex items-center gap-4">
	{#if data.info?.favicon}
		<img
			src={data.info.favicon}
			alt=""
			class="h-20 w-20 shrink-0 rounded-lg bg-claro object-contain p-1"
			onerror={(e) => e.currentTarget.classList.add('invisible')}
		/>
	{:else}
		<span
			class="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-4xl"
			>📻</span
		>
	{/if}
	<div class="min-w-0">
		<h1 class="text-2xl font-bold">{station.name}</h1>
		<p class="text-zinc-400">{station.description}</p>
		<p class="text-sm text-zinc-500">
			{COUNTRIES[station.country] ?? station.country} · {station.kind === 'talk'
				? 'Hablada'
				: 'Música'}
		</p>
	</div>
</header>

<button
	type="button"
	onclick={toggle}
	disabled={connecting}
	class={[
		'mb-2 flex w-full items-center justify-center gap-2 rounded-xl border p-4 text-lg font-semibold disabled:opacity-60',
		playing
			? 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
			: 'border-amber-500/60 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
	]}
>
	{#if connecting}
		Conectando…
	{:else if playing}
		<MediaIcon name="pause" class="h-5 w-5" />Pausar
	{:else}
		<MediaIcon name="play" class="h-5 w-5" />Poner {station.name}
	{/if}
</button>
{#if musicTarget.error}
	<p class="mb-2 text-sm text-red-400">{musicTarget.error}</p>
{/if}
{#if data.info && !data.info.ok}
	<p class="mb-2 text-sm text-amber-400">Falló en la última comprobación: puede que no suene.</p>
{/if}

{#if data.headlines}
	<section class="mt-6 rounded-md border border-zinc-800 p-4">
		<h2 class="mb-3 font-semibold">Titulares</h2>
		{#await data.headlines}
			<p class="text-sm text-zinc-500">Trayendo sus titulares…</p>
		{:then list}
			{#if list?.length}
				<ul class="flex flex-col gap-2">
					{#each list as h (h.link)}
						<li>
							<svelte:element
								this={external ? 'a' : 'p'}
								href={external ? h.link : undefined}
								target={external ? '_blank' : undefined}
								rel={external ? 'noreferrer' : undefined}
								class="group flex items-baseline gap-3"
							>
								<span class={['min-w-0 flex-1', external && 'group-hover:underline']}
									>{h.title}</span
								>
								<span class="shrink-0 text-xs text-zinc-500">{headlineAgo(h.at)}</span>
							</svelte:element>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-zinc-400">Ahora mismo no se pueden traer sus titulares.</p>
			{/if}
		{/await}
	</section>
{/if}
