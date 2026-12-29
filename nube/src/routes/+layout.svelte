<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { version } from '$app/env';
	import { afterNavigate, beforeNavigate, goto, pushState } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { pendingReceipt } from '#lib/pending-receipt.svelte.ts';
	import { passSharedFile } from '#lib/shared-file.ts';
	import { installApp } from '#lib/install-app.svelte.ts';
	import AlarmBanner from 'comun/components/AlarmBanner.svelte';
	import KidRequests from '#lib/components/KidRequests.svelte';
	import AiStoppedBanner from '#lib/components/AiStoppedBanner.svelte';
	import EarthquakeBanner from '#lib/components/EarthquakeBanner.svelte';
	import WeatherWarningBanner from '#lib/components/WeatherWarningBanner.svelte';
	import SiteNav, { type UserLink } from 'comun/components/SiteNav.svelte';
	import MusicBar from 'comun/components/MusicBar.svelte';
	import AiSpendLine from 'comun/components/AiSpendLine.svelte';
	import VoiceBubble from '#lib/components/VoiceBubble.svelte';
	import VistaScreen from '#lib/components/VistaScreen.svelte';
	import TimerBar from '#lib/components/TimerBar.svelte';
	import WalkBar from '#lib/components/WalkBar.svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import Caracol from '#lib/components/Caracol.svelte';
	import Espera from '#lib/components/Espera.svelte';
	import CallButton from '#lib/components/CallButton.svelte';
	import ChatPanel from '#lib/components/ChatPanel.svelte';
	import ChatSheet from '#lib/components/ChatSheet.svelte';
	import { chatPanel } from '#lib/chat-panel.svelte.ts';
	import { calculator } from '#lib/calculator.svelte.ts';
	import { aiReady } from '#lib/ai-state.ts';
	import { inVista, videoPlaying, vista } from '#lib/vista.svelte.ts';
	import { shouldGoBack, shouldUpdateVista } from '#lib/vista-idle.ts';
	import { appUpdate } from '#lib/app-update.svelte.ts';
	import { updatesOnNavigation } from '#lib/app-update.ts';
	import { music } from 'comun/music-player.svelte.ts';
	import { walkRecorder } from '#lib/walk-recorder.svelte.ts';
	import { recipe } from '#lib/recipe.svelte.ts';
	import { wakeWord } from '#lib/wake-word.svelte.ts';
	import { micMode } from '#lib/mic-mode.svelte.ts';
	import { voice } from '#lib/voice-client.svelte.ts';
	import { timers } from '#lib/timers.svelte.ts';
	import { navLinks, sectionOfPath } from '#lib/nav.ts';
	import PinButton from '#lib/components/PinButton.svelte';
	import ShortcutBar from '#lib/components/ShortcutBar.svelte';
	import { DEFAULT_THEME, themeColor, themeCss, themeIsLight } from 'comun/themes.ts';
	import { backKey, goBack } from 'comun/back.ts';
	import ShareBar from '#lib/components/ShareBar.svelte';
	import MensajePendiente from '#lib/components/MensajePendiente.svelte';
	import { messagesVoice } from '#lib/mensajes/voice-messages.svelte.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	/**
	 * The snail while going to another page takes a while (/musica from outside, through the
	 * house): SvelteKit's `navigating` (https://svelte.dev/docs/kit/$app-state#navigating), shown
	 * only after a moment, so a quick change does not flash it.
	 */
	const SLOW_MS = 400;
	/** Before it, a thin bar at the top: a wait under the snail's (a phone's) is told too. */
	const WAIT_MS = 150;
	let slow = $state(false);
	let waiting = $state(false);
	$effect(() => {
		if (!navigating.to) {
			slow = false;
			waiting = false;
			return;
		}
		const timers = [
			setTimeout(() => (waiting = true), WAIT_MS),
			setTimeout(() => (slow = true), SLOW_MS)
		];
		return () => timers.forEach(clearTimeout);
	});

	/** jellycartoon's bar (#253): the cloud's sections (nav.ts). */
	const nav = $derived(
		navLinks(
			data.user?.serviceAdmin,
			data.family?.reach ?? data.hasHouse,
			data.family?.kid ?? false,
			data.guardian,
			data.family?.prayer ?? false,
			data.family?.sections,
			data.family?.mine
		)
	);
	/** The user's initial, for their round badge (accents and all: «Á» for «Álvaro»). */
	const initial = $derived([...(data.user?.name.trim() ?? '')][0]?.toLocaleUpperCase('es') ?? '?');
	let headerHeight = $state(0);
	/** The voice is the grown-ups' (#303), and with it the Vista (#525, was the kitchen's, #60). */
	const voiceOn = $derived(Boolean(data.user && data.family && !data.family.kid));
	/** Speaking to it, only with the family's AI (lib/ai-state.ts): without, it would only fail. */
	const micOn = $derived(voiceOn && aiReady(data.ai));
	// Mensajes (#551): whether this device has them on, for the voice (its keys stay here).
	$effect(() => {
		if (voiceOn && data.user) void messagesVoice.init(data.user.id);
	});
	/** The Vista's screen (#525): on, in its own page or a section it shows on its right. */
	const vistaShown = $derived(voiceOn && vista.on && inVista(page.url.pathname));
	// As it was left on this device; a «pantalla de casa» starts in it.
	$effect(() => {
		if (voiceOn) vista.load();
	});
	// A «pantalla de casa» (#525) left elsewhere untouched goes back to the Vista by itself.
	$effect(() => {
		if (!voiceOn || !vista.homeScreen) return;
		const check = setInterval(() => {
			if (inVista(location.pathname) && vista.on) return;
			const goBack = shouldGoBack({
				idleMs: Date.now() - vista.touchedAt,
				videoPlaying: videoPlaying(),
				voiceBusy: voice.phase !== 'idle' || voice.speaking,
				ringing: timers.ringing.length > 0
			});
			if (goBack) void vista.enter();
		}, 5000);
		return () => clearInterval(check);
	});
	/**
	 * A new version of the app (#579), never asked. In the Vista, once it has been untouched and
	 * quiet a while (vista-idle.ts), loaded again on its home (or the recipe being cooked).
	 */
	onMount(() => void appUpdate.watch());
	$effect(() => {
		if (!vistaShown) return;
		const check = setInterval(() => {
			if (!appUpdate.pending || !appUpdate.mayTry) return;
			const quiet = shouldUpdateVista({
				idleMs: Date.now() - vista.touchedAt,
				videoPlaying: videoPlaying(),
				voiceBusy: voice.phase !== 'idle' || voice.speaking,
				ringing: timers.ringing.length > 0,
				musicPlaying: music.playing
			});
			if (quiet)
				void appUpdate.take(new URL(recipe.current ? '/cocina' : '/vista', location.href).href);
		}, 30_000);
		return () => clearInterval(check);
	});
	// Their colours; but with a light theme, the road mode and the games stay dark: at night in the
	// car a white screen dazzles (its own day mode, aside).
	const theme = $derived(
		themeIsLight(data.theme) && /^\/(carretera|juegos)(\/|$)/.test(page.url.pathname)
			? DEFAULT_THEME
			: data.theme
	);

	// Anywhere else, on the next page (app-update.ts): a whole load to it, instead of the app's own
	// change of page, as SvelteKit documents (https://svelte.dev/docs/kit/configuration#version).
	beforeNavigate(({ from, to, willUnload, cancel }) => {
		if (willUnload || !to?.url || to.url.origin !== location.origin) return;
		if (!appUpdate.pending || !appUpdate.mayTry) return;
		const now = updatesOnNavigation({
			from: from?.url.pathname ?? '/',
			to: to.url.pathname,
			vistaShown,
			inVista,
			busy:
				appUpdate.unsaved ||
				music.playing ||
				walkRecorder.recording ||
				voice.phase !== 'idle' ||
				voice.speaking ||
				timers.ringing.length > 0
		});
		if (!now) return;
		cancel();
		void appUpdate.take(to.url.href);
	});
	// Locked (#532): Android's back on the Vista's home or recipe would close the installed app.
	// One more entry there, put back each time back takes it.
	$effect(() => {
		if (vista.kiosk && ['/vista', '/cocina'].includes(page.url.pathname) && !page.state.vistaGuard)
			pushState('', { vistaGuard: true });
	});
	// The family's word, kept on the device for when there is no connection.
	$effect(() => {
		if (data.family) wakeWord.setFamilyWord(data.family.wakeWord);
	});
	// The wake word in the Vista (#60): while it is on and it is turned on there, on any
	// page. Carretera has its own (its page says when).
	$effect(() => {
		if (page.url.pathname === '/carretera') return;
		wakeWord.want(Boolean(micOn && vista.on && wakeWord.on.cocina));
	});
	/**
	 * «Botón de llamar siempre a mano» (#330), if theirs is on: not where a call already is, nor over
	 * a game or a video, which take the whole screen.
	 */
	const callButtonShown = $derived(
		Boolean(data.callButton && data.family) &&
			!/^\/(llamadas?|watch|juegos\/)/.test(page.url.pathname)
	);
	/**
	 * Installed, the app has no browser buttons («standalone» in the manifest), and an iPhone no back
	 * gesture either: its own arrow in the bar, but on the home page.
	 */
	/**
	 * «Preguntar» beside any page (#504), on a wide screen: for whoever has it in their bar (not the
	 * children, nor with the section off). Not on its own page, which is the same chat.
	 */
	const chatOn = $derived(nav.menuLinks.some((l) => l.href === '/preguntar'));
	const chatShown = $derived(chatOn && chatPanel.open && page.url.pathname !== '/preguntar');
	/** Wide enough for the chat beside the page (Tailwind's lg). */
	const wide = new MediaQuery('(min-width: 1024px)', false);
	/**
	 * Narrower, the chat in a sheet over the page, with its own history entry (SvelteKit's shallow
	 * routing): back closes it. Kept once opened, hidden, so an answer on its way arrives.
	 */
	const sheetAble = $derived(chatOn && !wide.current && page.url.pathname !== '/preguntar');
	const sheetShown = $derived(sheetAble && Boolean(page.state.chatSheet));
	let sheetUsed = $state(false);
	$effect(() => {
		if (sheetShown) sheetUsed = true;
	});
	let sheetClosing = false;
	$effect(() => {
		if (!sheetShown) sheetClosing = false;
	});
	/** Once: a drag down ends in a click too, and a second back would leave the page. */
	function closeSheet() {
		if (sheetClosing || !page.state.chatSheet) return;
		sheetClosing = true;
		history.back();
	}
	/** The bar's sections without «Preguntar»: its button at the start is it (#470). */
	const barLinks = $derived(nav.links.filter((l) => l.href !== '/preguntar' || !chatOn));
	/**
	 * The badge's menu, with the Vista (#525) for the grown-ups, after «Leer un QR»: the house's
	 * screen, not one of the bar's buttons. From the tap, in full screen on a tablet.
	 */
	const userLinks = $derived.by((): UserLink[] => {
		if (!voiceOn) return nav.userLinks;
		const links = [...nav.userLinks];
		const at = links.findIndex((l) => l.href === '/qr') + 1;
		links.splice(at, 0, {
			href: '/vista',
			label: 'Vista',
			icon: 'vista',
			onclick: (e) => {
				e.preventDefault();
				void vista.enter(true);
			}
		});
		return links;
	});

	const installed = new MediaQuery('(display-mode: standalone)', false);
	const backShown = $derived(installed.current && page.url.pathname !== '/');

	// A device that keeps routes' maps (#164), music (#350) and games: what it was ordered from any
	// other, done now. The maps first: they say whether the device was forgotten. The games after
	// the music, in the same 2 GB.
	// The browser's offer to install comes once, early: kept for any page (InstallApp).
	onMount(() => installApp.watch());

	onMount(() => {
		if (!data.user) return;
		void (async () => {
			const { routeMaps } = await import('comun/route-maps.svelte.ts');
			const { offlineMusic } = await import('#lib/offline-music.svelte.ts');
			const { offlineGames } = await import('#lib/offline-games.svelte.ts');
			// What it already keeps sounds from its disk from the start.
			await offlineMusic.open().catch(() => {});
			await offlineGames.whenOpen().catch(() => {});
			await routeMaps.sync();
			offlineMusic.reserved = offlineGames.bytes;
			await offlineMusic.sync();
			await offlineGames.sync();
		})();
		// The pages that open with no network (offline-pages.ts), for this version.
		void import('#lib/offline-pages.ts').then((p) => p.keepOfflinePages(version)).catch(() => {});
		// Emergencias' numbers, there with no network even if it was never opened (#794).
		const userId = data.user.id;
		if (data.family)
			void import('#lib/emergency-kept.ts').then((e) => e.freshNumbers(userId)).catch(() => {});
	});

	/**
	 * The header's microphone (#253), as jellycartoon's: held a moment, it listens, and let go, what
	 * was said is sent; a tap opens Hablar (/voz). With taps (Ajustes), the other way round: a tap
	 * starts or sends, and held this long Hablar opens.
	 */
	const HOLD_MS = 250;
	const OPEN_MS = 600;
	/** Pressed, and not yet long enough to listen: a tap so far. */
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	/** Listening: let go, and what was said is sent. */
	let holding = false;

	/** A tap does not wake the microphone (nor ask for its permission): only holding it does. */
	function pressMic() {
		clearTimeout(holdTimer);
		if (micMode.tap) {
			holdTimer = setTimeout(() => {
				holdTimer = undefined;
				void goto('/voz');
			}, OPEN_MS);
			return;
		}
		holdTimer = setTimeout(() => {
			holdTimer = undefined;
			holding = true;
			void voice.start();
		}, HOLD_MS);
	}

	function releaseMic(cancelled: boolean) {
		if (micMode.tap) {
			// Held: Hablar opened. A tap: it starts, or sends.
			if (holdTimer === undefined) return;
			clearTimeout(holdTimer);
			holdTimer = undefined;
			if (!cancelled) voice.toggle();
			return;
		}
		if (holdTimer !== undefined) {
			clearTimeout(holdTimer);
			holdTimer = undefined;
			if (!cancelled) void goto('/voz');
			return;
		}
		if (!holding) return;
		holding = false;
		voice.stop();
	}

	/**
	 * Ctrl+Shift+Space, held: the same as holding the microphone, from any page (in a text box too:
	 * it types nothing). Ctrl+Space switches the keyboard's language on Linux and macOS, and
	 * Alt+Space opens the window's menu on Windows and KDE.
	 */
	const isVoiceKey = (e: KeyboardEvent) => e.code === 'Space' && e.ctrlKey && e.shiftKey;
	let keyHolding = false;

	function voiceKeyDown(e: KeyboardEvent) {
		if (!micOn || !isVoiceKey(e)) return;
		e.preventDefault();
		if (e.repeat || keyHolding) return;
		// With taps (Ajustes): once to start, once more to send.
		if (micMode.tap) return void voice.toggle();
		keyHolding = true;
		void voice.start();
	}

	/** Letting go of any of the three sends what was said; so does leaving the window. */
	function voiceKeyUp(e?: KeyboardEvent) {
		if (!keyHolding) return;
		if (e && e.code !== 'Space' && e.key !== 'Control' && e.key !== 'Shift') return;
		keyHolding = false;
		voice.stop();
	}

	// Which section they went to, for /admin's «Qué usa» (section-visits-scope.ts): after a real
	// navigation, not a link's preload; the same section, said again only after half an hour.
	const told = new Map<string, number>();
	afterNavigate(({ to }) => {
		const section = to?.url && sectionOfPath(to.url.pathname);
		if (!data.user || !section) return;
		const now = Date.now();
		if (now - (told.get(section.path) ?? -Infinity) < 30 * 60_000) return;
		told.set(section.path, now);
		void fetch('/api/visita', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ path: to!.url.pathname }),
			keepalive: true
		}).catch(() => {});
	});

	// A notice touched (Web Push, the service worker): its page, here, without loading again.
	onMount(() => {
		if (!('serviceWorker' in navigator)) return;
		const went = (e: MessageEvent) => {
			const to = e.data?.goto;
			if (typeof to !== 'string' || !to.startsWith('/') || to.startsWith('//')) return;
			void goto(to);
			// The service worker waits for this: without it, it takes the page there itself.
			e.ports[0]?.postMessage('ok');
		};
		navigator.serviceWorker.addEventListener('message', went);
		return () => navigator.serviceWorker.removeEventListener('message', went);
	});
</script>

<svelte:window
	onkeydown={(e) => {
		voiceKeyDown(e);
		// Escape or Backspace go back, as at home (a PC); not in the road mode nor the Vista's
		// home and recipe, which have their own way out.
		if (!['/carretera', '/vista', '/cocina'].includes(page.url.pathname)) backKey(e);
	}}
	onkeyup={voiceKeyUp}
	onblur={() => voiceKeyUp()}
/>

<svelte:head>
	<title>Seilide</title>
	<!-- From static/, not inlined: some browsers show no icon for a data: URL (the snail, the same file). -->
	<link rel="icon" href="/icon.svg" type="image/svg+xml" />
	<link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png" />
	<meta name="theme-color" content={themeColor(theme)} />
	<!-- Their colours (Ajustes), as at home: values only from the themes' table. -->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- a <style> made from the themes' own table, never from what was typed. -->
	{@html themeCss(theme)}
</svelte:head>

<!-- A new version (app-update.svelte.ts): its code fetched and the whole page loaded, a while. -->
{#if appUpdate.taking}
	<Espera>Cargando la versión nueva…</Espera>
{:else if waiting}
	<div
		class="pointer-events-none fixed inset-x-0 top-0 z-50 h-1 overflow-hidden"
		aria-hidden="true"
	>
		<div class="h-full w-1/3 animate-[cargando_1s_ease-in-out_infinite] bg-emerald-500"></div>
	</div>
{/if}
{#if slow}
	<div
		class="pointer-events-none fixed inset-0 z-50 grid place-items-center"
		role="status"
		aria-label="Cargando"
	>
		<div class="rounded-2xl bg-zinc-900/90 p-5 shadow-lg ring-1 ring-zinc-700">
			<Caracol class="w-20 text-emerald-500" />
		</div>
	</div>
{/if}

<!-- The road mode is the whole screen, without the site around it, as at home; and a shared
trip's link (#81), for whoever has it, and a shared walk's (#434), with its own bar. -->
{#if page.url.pathname === '/carretera' || page.url.pathname.startsWith('/s/') || page.url.pathname.startsWith('/p/')}
	{@render children()}
{:else if vistaShown}
	<VistaScreen>{@render children()}</VistaScreen>
{:else}
	<!-- With the chat's panel, the whole page (its bar too) leaves it the room on the right. -->
	<div style:--header-h="{headerHeight}px" class={[chatShown && 'lg:pr-96 lg:[--beside:24rem]']}>
		{#if data.user}
			<SiteNav
				bind:headerHeight
				brandOnPhone={!backShown}
				brand={{
					href: '/',
					title: data.family ? `Seilide · ${data.family.name}` : 'Seilide',
					image: favicon
				}}
				links={barLinks}
				menuLinks={nav.menuLinks}
				user={{
					name: data.user.name,
					badge: 'bg-amber-500 text-sm font-semibold text-zinc-950 hover:bg-amber-400',
					mark: initial
				}}
				{userLinks}
			>
				{#snippet start()}
					{#if backShown}
						<button
							type="button"
							title="Atrás"
							aria-label="Atrás"
							class="-mr-4 -ml-2 shrink-0 rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
							onclick={() => goBack(() => void goto('/'))}
						>
							<svg viewBox="0 0 24 24" class="h-6 w-6" aria-hidden="true">
								<path
									d="M15 5l-7 7 7 7"
									fill="none"
									stroke="currentColor"
									stroke-width="2.5"
									stroke-linecap="round"
									stroke-linejoin="round"
								/>
							</svg>
						</button>
					{/if}
				{/snippet}
				{#snippet leading()}
					<!-- Not for a child (#303): the voice is the grown-ups'. -->
					{#if !data.family?.kid}
						<!-- Close together, as one group of tools: the bar's gap is for the sections. -->
						<div class="-ml-3 flex shrink-0 items-center gap-1">
							{#if micOn}
								<a
									href="/voz"
									title={micMode.tap
										? 'Toca para hablar y otra vez para enviar (o Ctrl+Mayús+Espacio) · Mantén pulsado para abrir Hablar'
										: 'Mantén pulsado para hablar (o Ctrl+Mayús+Espacio) · Pulsa para abrir Hablar'}
									aria-label="Hablar"
									aria-current={page.url.pathname === '/voz' ? 'page' : undefined}
									draggable="false"
									style="-webkit-touch-callout: none"
									class={[
										'shrink-0 touch-none rounded-md p-1 select-none hover:bg-zinc-800 hover:text-white',
										voice.phase === 'listening'
											? 'bg-red-500 text-claro hover:bg-red-500'
											: page.url.pathname === '/voz'
												? 'text-amber-400'
												: 'text-zinc-400'
									]}
									onpointerdown={(e) => {
										if (e.button !== 0) return;
										e.currentTarget.setPointerCapture(e.pointerId);
										pressMic();
									}}
									onpointerup={() => releaseMic(false)}
									onpointercancel={() => releaseMic(true)}
									onclick={(e) => {
										// The pointer's own handlers go or talk; only the keyboard (Enter) follows the link.
										if (e.detail !== 0) e.preventDefault();
									}}
									oncontextmenu={(e) => e.preventDefault()}
								>
									<svg viewBox="0 0 24 24" class="h-6 w-6" fill="currentColor" aria-hidden="true">
										<rect x="9" y="2.5" width="6" height="12" rx="3" />
										<path
											d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"
											fill="none"
											stroke="currentColor"
											stroke-width="2"
											stroke-linecap="round"
										/>
									</svg>
								</a>
							{/if}
							<!-- «Preguntar» (#470), once and here at the start, not also among the sections: on a
							     wide screen, beside the page (#504); on a phone or a tablet, over it; on its own page,
							     its page. -->
							{#if chatOn}
								<a
									href="/preguntar"
									title={sheetAble || page.url.pathname === '/preguntar'
										? 'Preguntar'
										: chatShown
											? 'Cerrar Preguntar'
											: 'Preguntar, al lado de esta página'}
									aria-label="Preguntar"
									aria-current={page.url.pathname === '/preguntar' ? 'page' : undefined}
									class={[
										'shrink-0 rounded-md p-1 hover:bg-zinc-800 hover:text-white',
										(chatShown && wide.current) || page.url.pathname === '/preguntar'
											? 'text-amber-400'
											: 'text-zinc-400'
									]}
									onclick={(e) => {
										if (page.url.pathname === '/preguntar') return;
										// Ctrl, the wheel's button…: the browser's, its page in another tab.
										if (e.ctrlKey || e.metaKey || e.shiftKey) return;
										e.preventDefault();
										if (wide.current) chatPanel.toggle();
										else if (!page.state.chatSheet)
											void pushState('', { ...page.state, chatSheet: true });
									}}
								>
									<SectionIcon name="preguntar" class="h-6 w-6" />
								</a>
							{/if}
							<!-- A receipt's photo for Gastos (#194), at once: on phones and tablets, with their camera; a
					     PC has the button in Gastos. The photo is read there. As at home. -->
							{#if aiReady(data.ai)}
								<label
									title="Foto de un ticket, para Gastos"
									aria-label="Foto de un ticket"
									class="hidden shrink-0 cursor-pointer rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white pointer-coarse:block"
								>
									<SectionIcon name="foto" class="h-6 w-6" />
									<input
										type="file"
										accept="image/*"
										capture="environment"
										class="hidden"
										onchange={(e) => {
											const photo = e.currentTarget.files?.[0];
											e.currentTarget.value = '';
											if (!photo) return;
											// Already in Gastos: read there at once.
											if (page.url.pathname === '/gastos')
												return void (pendingReceipt.photo = photo);
											// On its way, kept in the cache, as a file shared to the app: after a new
											// version, Kit opens Gastos with a whole page load, and what is in memory
											// is lost (the photo did nothing until taken again).
											void passSharedFile(photo, photo.name || 'ticket.jpg').then((kept) => {
												if (!kept) pendingReceipt.photo = photo;
												void goto(kept ? '/gastos?compartido=archivo' : '/gastos');
											});
										}}
									/>
								</label>
							{/if}
						</div>
					{/if}
					<!-- 📌 (#691): this page on their home page; children too, for their own. -->
					<PinButton />
				{/snippet}
				{#snippet below()}
					<!-- Their shortcuts (#691), if they want them on every page (Ajustes → Para mí). -->
					{#if data.shortcutBar}
						<ShortcutBar shortcuts={data.shortcuts} />
					{/if}
					<div class="mx-auto flex max-w-6xl flex-col gap-1 px-4 has-[>div]:pb-2">
						<!-- What the header's microphone heard and answered; Hablar shows it big itself. -->
						{#if page.url.pathname !== '/voz'}
							<VoiceBubble />
						{/if}
						<!-- The kitchen's timers (#60), counting down; the one that ended, big. -->
						{#if voiceOn}
							<TimerBar />
						{/if}
						<!-- A walk going on (#410), the grown-ups'. -->
						{#if voiceOn && data.user}
							<WalkBar userId={data.user.id} />
						{/if}
						<!-- The trip shared from here (#550), outside the road mode. -->
						<ShareBar />
						<!-- A voice message recorded, waiting for its «sí» (#551). -->
						<MensajePendiente />
						<!-- The radio and the podcasts (#253), going on from page to page, as at home. -->
						<MusicBar />
						<!-- The AI's spending (#193), if they asked for it in Ajustes, as at home. -->
						{#if data.spendLine}
							<AiSpendLine />
						{/if}
					</div>
				{/snippet}
			</SiteNav>
			<!-- The family's AI stopped (ai-block.ts), to who runs it: «Ya he recargado». -->
			{#if data.aiBlocked}
				<AiStoppedBanner why={data.aiBlocked.why} />
			{/if}
			<!-- AEMET's orange and red warnings where the family lives (#780). -->
			{#if data.family}
				<WeatherWarningBanner />
				<!-- An earthquake near it, in the last hours (#795). -->
				<EarthquakeBanner />
			{/if}
			<!-- An alarm ringing in the house (#241), with «Parar»: wherever it sounds. -->
			{#if data.family}
				<AlarmBanner upcoming />
			{/if}
			<!-- A child asking to enter on the family's device (#303), to its adults. -->
			<!-- Not on the page that answers one by its QR: the same request twice. -->
			{#if data.guardian && !page.url.pathname.startsWith('/peques/')}
				<KidRequests />
			{/if}
		{/if}

		<!-- Room under the page for the call button (#330): its end is never hidden behind it. -->
		<main class={['mx-auto max-w-6xl px-4 py-6', callButtonShown && 'pb-36']}>
			<!-- Without a family, only an invitation's page: the way into one. -->
			{#if data.user && !data.family && !page.url.pathname.startsWith('/invitacion/')}
				<p class="rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
					Tu cuenta no está en ninguna familia. Pide a quien administra la tuya que te invite, y
					abre el enlace del correo.
				</p>
			{:else}
				{@render children()}
			{/if}
		</main>
	</div>

	{#if chatShown}
		<ChatPanel />
	{:else if chatOn && page.url.pathname !== '/preguntar'}
		<!-- Closed, a tab on the right edge opens it (as the bar's button), where it fits. -->
		<button
			title="Preguntar, al lado de esta página"
			aria-label="Abrir Preguntar al lado"
			class="fixed top-1/2 right-0 z-20 hidden -translate-y-1/2 items-center gap-1 rounded-l-lg border border-r-0 border-zinc-700 bg-zinc-900 px-1.5 py-3 text-xs text-zinc-400 shadow-lg [writing-mode:vertical-rl] hover:bg-zinc-800 hover:text-white lg:flex"
			onclick={() => chatPanel.toggle()}
		>
			<SectionIcon name="preguntar" class="h-5 w-5" />
			Preguntar
		</button>
	{/if}

	{#if sheetAble && (sheetShown || sheetUsed)}
		<ChatSheet shown={sheetShown} onclose={closeSheet} />
	{/if}

	<!-- Not over Dinero's calculator: it is on its keypad's corner. -->
	{#if callButtonShown && data.callButton && !sheetShown && !calculator.open}
		<CallButton favorites={data.callButton.favorites} beside={chatShown} />
	{/if}
{/if}
