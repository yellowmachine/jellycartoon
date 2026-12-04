<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { page } from '$app/state';
	import { backdropUrl } from '#lib/backdrop.svelte.ts';
	import { screensaver } from '#lib/screensaver.svelte.ts';
	import type { watchSalon } from '#lib/salon.svelte.ts';
	import { videoHere } from '#lib/video-here.svelte.ts';
	import { voice } from '#lib/voice-client.svelte.ts';

	/**
	 * After a while without the remote, and with nothing being watched, the backdrops of the house's
	 * series passing slowly, with the time: the TV is not left on a still menu. Any key takes it away
	 * and does nothing else.
	 */
	let { salon }: { salon: ReturnType<typeof watchSalon> } = $props();

	const IDLE_MS = 5 * 60_000;
	const EACH_MS = 12_000;

	let series = $state<{ id: number; title: string }[] | null>(null);
	let index = $state(0);
	let now = $state(new Date());
	const current = $derived(series?.length ? series[index % series.length] : null);

	/** Not over what is watched or played, nor while the voice is listening. */
	function mayShow() {
		const mpv = salon.state;
		return (
			!(mpv?.active && !mpv.paused) &&
			!videoHere.playing &&
			voice.phase === 'idle' &&
			!page.state.snake &&
			!page.route.id?.endsWith('/jugar') &&
			!page.route.id?.endsWith('/sonando')
		);
	}

	onMount(() => {
		const timer = setInterval(() => {
			now = new Date();
			if (screensaver.shown) {
				if (!mayShow()) screensaver.shown = false;
			} else if (Date.now() - screensaver.last > IDLE_MS && mayShow()) {
				screensaver.shown = true;
				series ??= [];
				void fetch('/api/salvapantallas')
					.then((r) => (r.ok ? r.json() : []))
					.then((list) => (series = list.toSorted(() => Math.random() - 0.5)))
					.catch(() => {});
			}
		}, 5_000);
		const slides = setInterval(() => {
			if (screensaver.shown) index++;
		}, EACH_MS);
		return () => {
			clearInterval(timer);
			clearInterval(slides);
		};
	});

	/** First, before the page's own handlers: the press that wakes it goes no further. */
	function wake(e: Event) {
		if (screensaver.touch()) {
			e.preventDefault();
			e.stopImmediatePropagation();
		}
	}

	const time = $derived(now.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }));
	const date = $derived(
		now.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })
	);
</script>

<svelte:window
	onkeydowncapture={wake}
	onpointerdowncapture={wake}
	onpointermove={() => screensaver.touch()}
/>

{#if screensaver.shown}
	<div
		class="fixed inset-0 z-50 cursor-none overflow-hidden bg-black"
		transition:fade={{ duration: 800 }}
		aria-hidden="true"
	>
		{#if current}
			{#key index}
				<img
					src={backdropUrl('serie', current.id)}
					alt=""
					class="tv-drift absolute inset-0 h-full w-full object-cover"
					style:animation-duration="{EACH_MS + 2000}ms"
					transition:fade={{ duration: 1500 }}
					onerror={() => index++}
				/>
			{/key}
		{/if}
		<span class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30"></span>
		<div class="absolute inset-x-16 bottom-14 flex items-end justify-between gap-12">
			<p class="min-w-0 truncate text-3xl font-semibold text-white/80">{current?.title ?? ''}</p>
			<div class="shrink-0 text-right">
				<p class="text-8xl font-light text-white tabular-nums">{time}</p>
				<p class="mt-2 text-2xl text-white/70 first-letter:uppercase">{date}</p>
			</div>
		</div>
	</div>
{/if}
