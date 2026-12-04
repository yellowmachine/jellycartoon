<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import TvNowPlaying from './TvNowPlaying.svelte';

	/**
	 * The top of each TV page: where you are, what is playing, and the time, big enough for the sofa.
	 * `plain`: only the time, for a page whose content says where you are (Sonando).
	 */
	let { title, plain = false }: { title?: string; plain?: boolean } = $props();

	let now = $state(new Date());
	onMount(() => {
		const timer = setInterval(() => (now = new Date()), 10_000);
		return () => clearInterval(timer);
	});
	const time = $derived(now.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }));
	/** Where this page hangs from, above its name: «Inicio», or «Inicio › Series» deeper in. */
	const SECTIONS: Record<string, string> = {
		series: 'Series',
		cine: 'Cine',
		canales: 'Canales',
		radio: 'Radio',
		podcasts: 'Podcasts',
		musica: 'Música',
		juegos: 'Juegos'
	};
	const trail = $derived.by(() => {
		const [, section, ...deeper] = page.url.pathname.split('/').filter(Boolean);
		return deeper.length && SECTIONS[section] ? ['Inicio', SECTIONS[section]] : ['Inicio'];
	});
	const date = $derived(
		now.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' })
	);
</script>

<header class="mb-10 flex items-end justify-between gap-8">
	<div class="min-w-0">
		{#if plain}
			<!-- Nothing: the time stays on the right. -->
		{:else if title}
			<p class="flex items-center gap-2 text-xl text-zinc-400">
				{#each trail as step, i (step)}
					{#if i}<span class="text-zinc-600" aria-hidden="true">›</span>{/if}
					<span>{step}</span>
				{/each}
			</p>
			<h1 class="truncate text-5xl font-bold">{title}</h1>
		{:else}
			<p class="text-xl text-zinc-400 first-letter:uppercase">{date}</p>
			<h1 class="flex items-center gap-4 text-5xl font-bold">
				<img src="/icon.svg" alt="" class="h-14 w-14 rounded-xl shadow-lg" />
				<span><span class="text-amber-400">Jelly</span>Cartoon</span>
			</h1>
		{/if}
	</div>
	<div class="flex min-w-0 items-center gap-6">
		<TvNowPlaying />
		<p class="shrink-0 text-6xl font-light text-zinc-200 tabular-nums">{time}</p>
	</div>
</header>
