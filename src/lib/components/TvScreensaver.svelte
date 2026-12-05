<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { page } from '$app/state';
	import { screensaver } from '#lib/screensaver.svelte.ts';
	import type { watchSalon } from '#lib/salon.svelte.ts';
	import { videoHere } from '#lib/video-here.svelte.ts';
	import { voice } from '#lib/voice-client.svelte.ts';

	/**
	 * After a while without the remote, and with nothing being watched, frames at random of the set
	 * chosen in Ajustes → Casa (#706) passing slowly, with what each is and the time: the TV is not
	 * left on a still menu. Off, or with no set active, it does not come on. Any key takes it away
	 * and does nothing else.
	 */
	let { salon }: { salon: ReturnType<typeof watchSalon> } = $props();

	const IDLE_MS = 5 * 60_000;
	const EACH_MS = 12_000;

	/** Whether it comes on is asked again at most this often, not every 5 s. */
	const ASK_MS = 60_000;

	interface Frame {
		url: string;
		caption: string;
		key: number;
	}

	let current = $state<Frame | null>(null);
	let now = $state(new Date());
	let on: boolean | null = null;
	let askedAt = 0;
	let made = 0;
	/** The next one, asked while this one shows: it comes in without waiting for ffmpeg. */
	let next: Promise<Frame | null> | null = null;

	async function comesOn() {
		if (on !== null && Date.now() - askedAt < ASK_MS) return on;
		askedAt = Date.now();
		on = await fetch('/api/salvapantallas')
			.then((r) => (r.ok ? r.json() : { on: false }))
			.then((r: { on: boolean }) => r.on)
			.catch(() => false);
		return on;
	}

	async function load(): Promise<Frame | null> {
		try {
			const res = await fetch('/api/salvapantallas/fotograma');
			if (!res.ok) return null;
			const caption = decodeURIComponent(res.headers.get('x-pie') ?? '');
			return { url: URL.createObjectURL(await res.blob()), caption, key: ++made };
		} catch {
			return null;
		}
	}

	/** The one prepared comes in, and the next is asked for; the old one let go once faded. */
	async function advance() {
		const got = await (next ?? load());
		next = load();
		if (!screensaver.shown) {
			if (got) URL.revokeObjectURL(got.url);
			return;
		}
		if (!got) return;
		const old = current;
		current = got;
		if (old) setTimeout(() => URL.revokeObjectURL(old.url), 3000);
	}

	function clear() {
		if (current) URL.revokeObjectURL(current.url);
		current = null;
		void next?.then((f) => f && URL.revokeObjectURL(f.url));
		next = null;
	}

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
				void comesOn().then((yes) => {
					if (!yes || screensaver.shown || !mayShow()) return;
					screensaver.shown = true;
					void advance();
				});
			}
			if (!screensaver.shown && (current || next)) clear();
		}, 5_000);
		const slides = setInterval(() => {
			if (screensaver.shown) void advance();
		}, EACH_MS);
		return () => {
			clearInterval(timer);
			clearInterval(slides);
			clear();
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
			{#key current.key}
				<img
					src={current.url}
					alt=""
					class="tv-drift absolute inset-0 h-full w-full object-cover"
					style:animation-duration="{EACH_MS + 2000}ms"
					transition:fade={{ duration: 1500 }}
				/>
			{/key}
		{/if}
		<span class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/30"></span>
		<div class="absolute inset-x-16 bottom-14 flex items-end justify-between gap-12">
			<p class="min-w-0 truncate text-3xl font-semibold text-white/80">{current?.caption ?? ''}</p>
			<div class="shrink-0 text-right">
				<p class="text-8xl font-light text-white tabular-nums">{time}</p>
				<p class="mt-2 text-2xl text-white/70 first-letter:uppercase">{date}</p>
			</div>
		</div>
	</div>
{/if}
