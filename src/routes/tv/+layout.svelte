<script lang="ts">
	import '@fontsource-variable/inter';
	import { onMount } from 'svelte';
	import {
		afterNavigate,
		beforeNavigate,
		goto,
		invalidateAll,
		onNavigate,
		pushState
	} from '$app/navigation';
	import { page } from '$app/state';
	import MusicBar from 'comun/components/MusicBar.svelte';
	import TvDebug from '#lib/components/TvDebug.svelte';
	import TvSalonFailed from '#lib/components/TvSalonFailed.svelte';
	import TvSnake from '#lib/components/TvSnake.svelte';
	import TvVoice from '#lib/components/TvVoice.svelte';
	import TvScreensaver from '#lib/components/TvScreensaver.svelte';
	import { screensaver } from '#lib/screensaver.svelte.ts';
	import { music } from 'comun/music-player.svelte.ts';
	import { CODE } from '#lib/snake.ts';
	import { stillThere } from '#lib/still-there.svelte.ts';
	import { watchSalon } from '#lib/salon.svelte.ts';
	import { videoHere } from '#lib/video-here.svelte.ts';
	import { tvShortcutWindow } from '#lib/tv-shortcut.svelte.ts';
	import { voice } from '#lib/voice-client.svelte.ts';
	import { FAST_AFTER_MS, jumpRows, moveFocus, watchGamepad, type Press } from '#lib/tv-gamepad.ts';

	let { children } = $props();
	let main = $state<HTMLElement>();
	const salon = watchSalon();

	/**
	 * The remote's keys that Chromium does not get as they are, remapped by udev (the docs'
	 * «Mando del salón»): F7 its Home, F8 its Play/Pause, F9 its microphone. Its OK is Enter and its
	 * Back the browser's, which need nothing here.
	 */
	/** The last digits typed on the remote's number pad, which does nothing else here. */
	let digits = '';
	/** When the arrow held now was pressed. */
	let arrowSince = 0;

	function remoteKey(e: KeyboardEvent) {
		// Someone with the remote: for «¿Sigues ahí?» and /infantil's «Última interacción».
		stillThere.someoneThere();
		// 6 1 1 0, the Nokia that made the snake famous: the hidden game, as a step in the history so
		// the remote's Back closes it.
		if (/^\d$/.test(e.key)) {
			digits = (digits + e.key).slice(-CODE.length);
			if (digits === CODE && !page.state.snake) {
				digits = '';
				pushState('', { snake: true });
			}
			return;
		}
		// The arrows are Chromium's, but up or down held for long in a long list.
		if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			if (!e.repeat) arrowSince = e.timeStamp;
			else if (
				!page.state.snake &&
				!e.defaultPrevented &&
				e.timeStamp - arrowSince >= FAST_AFTER_MS &&
				jumpRows(e.key === 'ArrowUp' ? 'up' : 'down')
			)
				e.preventDefault();
			return;
		}
		if (e.key === 'F7') {
			e.preventDefault();
			void goto('/tv');
		} else if (e.key === 'F8') {
			e.preventDefault();
			// What is on: the living room's mpv first, then what sounds in this browser.
			const mpv = salon.state;
			if (mpv?.active) void salon.send({ action: 'pause', value: !mpv.paused });
			else if (music.radio || music.podcast || music.current) music.toggle();
			else videoHere.toggle();
		} else if (e.key === 'F9' && page.data.voice) {
			e.preventDefault();
			// The remote sends its microphone key pressed and let go at once: a tap to start, another
			// to send, whatever this device's setting is.
			if (!e.repeat) voice.toggle();
		}
	}

	/**
	 * The gamepad as the remote (#176), but in a game, where the emulator has it: the cross moves,
	 * A is OK, B is Back, Start is Home and Select the microphone. The snake plays with keys: there
	 * it is the keyboard's arrows, Enter and Escape.
	 */
	$effect(() => {
		if (page.route.id?.endsWith('/jugar')) return;
		return watchGamepad(gamepadPress);
	});

	const SNAKE_KEYS: Partial<Record<Press, string>> = {
		up: 'ArrowUp',
		down: 'ArrowDown',
		left: 'ArrowLeft',
		right: 'ArrowRight',
		ok: 'Enter',
		back: 'Escape'
	};

	function gamepadPress(what: Press, heldMs: number) {
		stillThere.someoneThere();
		// The press that takes the screensaver away does nothing else.
		if (screensaver.touch()) return;
		if (page.state.snake) {
			const key = SNAKE_KEYS[what];
			if (key) dispatchEvent(new KeyboardEvent('keydown', { key }));
		} else if (what === 'ok') (document.activeElement as HTMLElement | null)?.click();
		else if (what === 'back') history.back();
		else if (what === 'home') void goto('/tv');
		else if (what === 'mic') {
			if (page.data.voice) voice.toggle();
		} else {
			const fast = heldMs >= FAST_AFTER_MS && (what === 'up' || what === 'down');
			if (!fast || !jumpRows(what)) moveFocus(what);
		}
	}

	/**
	 * What gets the focus, in the middle of the screen. Chromium's spatial navigation only moves to
	 * what is in view: with the next row below the screen, an arrow press scrolled the page and
	 * only the next one moved the focus. What is marked as the page's top (`data-tv-top`) shows it
	 * whole instead; what stays on the screen (`data-tv-fixed`) moves nothing.
	 */
	function centerFocus(e: FocusEvent) {
		if (!(e.target instanceof HTMLElement) || !main?.contains(e.target)) return;
		if (e.target.closest('[data-tv-fixed]')) return;
		if (e.target.closest('[data-tv-top]')) scrollTo({ top: 0 });
		else e.target.scrollIntoView({ block: 'center' });
	}

	/** What the remote moves between, but what is playing, in the header: it is reached going up. */
	const FOCUSABLE = ':is(a, button):not(header *)';
	const pageKey = (url: URL) => url.pathname + url.search;

	/**
	 * Back to the card it came from, as a TV does: which one had the focus on each page, by its
	 * place among the page's, for the remote's Back.
	 */
	const lastFocused = new Map<string, number>();
	beforeNavigate(({ from }) => {
		if (!from || !main) return;
		const i = [...main.querySelectorAll(FOCUSABLE)].indexOf(document.activeElement as Element);
		if (i >= 0) lastFocused.set(pageKey(from.url), i);
	});

	// The remote needs something with the focus to start from: going back, the card it left; else
	// the one the page marks, or the first.
	afterNavigate(({ type, to }) => {
		if (!main) return;
		const all = main.querySelectorAll<HTMLElement>(FOCUSABLE);
		const back = type === 'popstate' && to ? lastFocused.get(pageKey(to.url)) : undefined;
		(
			(back !== undefined ? all[back] : undefined) ??
			main.querySelector<HTMLElement>('[data-focus]') ??
			all[0]
		)?.focus();
	});

	/**
	 * From one page of the TV view to another, the old one fading into the new instead of a jump
	 * (the View Transitions API; layout.css has how). Not with reduced motion, nor out of /tv.
	 */
	onNavigate((navigation) => {
		if (!document.startViewTransition || !navigation.to?.url.pathname.startsWith('/tv')) return;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});

	// A shortcut's window (#327) open before a reload of the TV view: its time goes on counting.
	onMount(() => tvShortcutWindow.recover());
</script>

<!-- Back from mpv (the window gets the focus again): what was watched moved on. -->
<svelte:window onfocus={() => invalidateAll()} onkeydown={remoteKey} />
<svelte:document onfocusin={centerFocus} />

<!-- `tv`: its typeface and its focus (layout.css), also for what comes over the page. -->
<div class="tv">
	<main bind:this={main} class="min-h-screen px-12 py-10 text-2xl">
		{@render children()}
	</main>

	{#if page.data.salon}
		<TvSalonFailed />
	{/if}

	{#if page.data.voice}
		<TvVoice {salon} />
	{/if}

	<TvDebug />

	<TvScreensaver {salon} />

	{#if page.state.snake}
		<TvSnake />
	{/if}

	<!-- The music sounds through its <audio>; its bar is for the whole app, not for the TV. -->
	<div class="hidden"><MusicBar /></div>
</div>
