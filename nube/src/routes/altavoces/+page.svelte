<script lang="ts">
	import { enhance } from '$app/forms';
	import MediaIcon from 'comun/components/MediaIcon.svelte';
	import { invalidate } from '$app/navigation';
	import { trackCover } from 'comun/music.ts';
	import { primary, secondary, section } from '#lib/styles.ts';
	import type { PageProps } from './$types';
	import PorSatelite from './PorSatelite.svelte';

	/**
	 * Altavoces: what the house's speakers play, from anywhere, and its buttons (pause, go on, next,
	 * stop). Asked again every few seconds while the page is in sight. At home a satellite watching
	 * the snapserver rules (#751): PorSatelite, with the house's words where it has none.
	 */
	let { data, form }: PageProps = $props();

	/** Often enough to see a song change; only with the page in sight. */
	const EVERY_MS = 5_000;
	$effect(() => {
		const id = setInterval(() => {
			if (document.visibilityState === 'visible') void invalidate('altavoces:ahora');
		}, EVERY_MS);
		return () => clearInterval(id);
	});

	const snap = $derived('state' in data.now ? data.now.state : null);
	/** Something loaded, playing or paused. */
	const on = $derived(Boolean(snap?.active && (snap.track || snap.radio || snap.episode)));
	const cover = $derived(snap?.track ? trackCover(snap.track) : (snap?.radio?.favicon ?? null));
	/** Those listening: connected and not muted, by themselves or with their group. */
	const listening = $derived(
		(snap?.speakers ?? []).filter((s) => s.connected && !s.muted && !s.groupMuted)
	);
	const silent = $derived(
		(snap?.speakers ?? []).filter((s) => s.connected && (s.muted || s.groupMuted))
	);

	const clock = (sec: number | null) => {
		if (sec === null || !Number.isFinite(sec)) return '';
		const s = Math.floor(sec);
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	};

	let busy = $state<string | null>(null);
</script>

<svelte:head>
	<title>Altavoces · Seilide</title>
</svelte:head>

<h1 class="text-2xl font-bold">Altavoces</h1>
<p class="mt-1 text-sm text-zinc-400">Lo que suena en los altavoces de casa, desde donde estés.</p>

<div class="mt-4">
	{#if data.satellite}
		<PorSatelite
			status={data.satellite.status}
			at={data.satellite.at}
			house={snap}
			problem={form?.problem ?? null}
		/>
	{:else if 'problem' in data.now}
		<p class="{section} text-zinc-400">{data.now.problem}.</p>
	{:else if !on || !snap}
		<p class="{section} text-zinc-400">No suena nada en los altavoces.</p>
	{:else}
		<section class="{section} flex flex-col gap-4">
			<div class="flex items-center gap-4">
				{#if cover}
					<img src={cover} alt="" class="size-20 shrink-0 rounded-md object-cover" />
				{/if}
				<div class="min-w-0">
					{#if snap.track}
						<p class="truncate text-lg font-semibold">{snap.track.title}</p>
						<p class="truncate text-zinc-400">
							{snap.track.artist}{snap.track.album ? ` · ${snap.track.album}` : ''}
						</p>
					{:else if snap.radio}
						<p class="truncate text-lg font-semibold">{snap.radio.name}</p>
						<p class="truncate text-zinc-400">{snap.nowPlaying ?? 'Radio'}</p>
					{:else if snap.episode}
						<p class="truncate text-lg font-semibold">{snap.episode.title}</p>
						<p class="truncate text-zinc-400">{snap.episode.subtitle}</p>
					{/if}
					<p class="mt-1 text-sm text-zinc-500">
						{snap.paused
							? 'En pausa'
							: 'Sonando'}{#if snap.positionSec !== null && snap.durationSec}
							· {clock(snap.positionSec)} / {clock(snap.durationSec)}{/if}{#if snap.dj}
							· Modo DJ{/if}{#if snap.playlistCount && snap.playlistPos && snap.track}
							· {snap.playlistPos} de {snap.playlistCount}{/if}
					</p>
				</div>
			</div>

			<form
				method="POST"
				action="?/control"
				class="flex flex-wrap gap-2"
				use:enhance={({ submitter }) => {
					busy = submitter instanceof HTMLButtonElement ? submitter.value : null;
					return async ({ update }) => {
						await update();
						busy = null;
					};
				}}
			>
				{#if snap.paused}
					<button name="what" value="resume" class={primary} disabled={Boolean(busy)}
						><MediaIcon name="play" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Seguir</button
					>
				{:else}
					<button name="what" value="pause" class={secondary} disabled={Boolean(busy)}
						><MediaIcon name="pause" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Pausa</button
					>
				{/if}
				{#if snap.track && snap.playlistPos !== null && snap.playlistCount !== null && snap.playlistPos < snap.playlistCount}
					<button name="what" value="next" class={secondary} disabled={Boolean(busy)}
						><MediaIcon
							name="next"
							class="mr-1.5 inline h-4 w-4 align-[-0.15em]"
						/>Siguiente</button
					>
				{/if}
				<button name="what" value="stop" class={secondary} disabled={Boolean(busy)}
					><MediaIcon name="stop" class="mr-1.5 inline h-4 w-4 align-[-0.15em]" />Parar</button
				>
			</form>
			{#if form?.problem}<p class="text-sm text-red-400">{form.problem}</p>{/if}
		</section>
	{/if}

	{#if !data.satellite && snap?.speakers?.length}
		<section class={section}>
			<h2 class="mb-2 font-semibold">Dónde</h2>
			{#if listening.length}
				<ul class="flex flex-col gap-1 text-sm">
					{#each listening as s (s.id)}
						<li class="flex justify-between gap-2">
							<span>{s.name}</span><span class="text-zinc-500">{s.volume} %</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-zinc-400">Ningún altavoz está escuchando.</p>
			{/if}
			{#if silent.length}
				<p class="mt-2 text-sm text-zinc-500">
					En silencio: {silent.map((s) => s.name).join(', ')}
				</p>
			{/if}
		</section>
	{/if}
</div>
