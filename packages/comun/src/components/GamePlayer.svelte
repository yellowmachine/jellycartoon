<!--
@component
A game being played (#176), over the page: in the TV view with the remote, or in a browser
(`web`, #405) on a phone, a tablet or a computer: with a button for its menu, as there may be
nothing else to open it with, and the screen kept on, as a gamepad does not touch it.
-->
<script lang="ts" module>
	import type { PlayerData, PlayerNavigation } from 'comun/games.ts';

	export interface GamePlayerProps {
		/** The game to play: its ROM, core, controls, shader and the API it saves to. */
		data: PlayerData;
		/** The app's router (`$app/navigation`). */
		nav: PlayerNavigation;
		/** A saved game to open it at (`?partida=`). */
		saveId?: number;
		/** In a browser (#405), not the TV: a menu button, fullscreen, the screen kept on, no shader. */
		web?: boolean;
	}
</script>

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import { SHADERS, shaderName, type Shader } from 'comun/game-shaders.ts';
	import {
		KEY_BUTTONS,
		KEYBOARDS,
		keyLabel,
		keysOr,
		type GameKeys,
		type KeyButton
	} from 'comun/game-keys.ts';
	import { fileToRun } from 'comun/amstrad-disk.ts';
	import { menuGamepads, stickDirections } from 'comun/gamepad.ts';
	import { music } from 'comun/music-player.svelte.ts';

	let { data, nav, saveId = 0, web = false }: GamePlayerProps = $props();
	/** The house's, or Seilide's own games' (#564). */
	const api = $derived(data.api ?? '/api/juegos');
	let frame = $state<HTMLIFrameElement>();
	let menuBox = $state<HTMLElement>();

	// The game's sound, not the music or the radio over it.
	onMount(() => music.stop());

	/** Playing with a gamepad nothing touches the screen: it stays on while the page shows. */
	onMount(() => {
		if (!web || !('wakeLock' in navigator)) return;
		let lock: WakeLockSentinel | null = null;
		const keep = () => {
			if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
			navigator.wakeLock.request('screen').then(
				(got) => (lock = got),
				() => {} // The battery saver says no: nothing else to do.
			);
		};
		keep();
		document.addEventListener('visibilitychange', keep);
		return () => {
			document.removeEventListener('visibilitychange', keep);
			void lock?.release();
			if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
		};
	});

	/** Over the whole page, the menu too; not there on an iPhone, whose Safari has no such thing. */
	let canFullscreen = $state(false);
	onMount(() => {
		canFullscreen = web && document.fullscreenEnabled;
	});
	function fullscreen() {
		if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
		else void document.documentElement.requestFullscreen().catch(() => {});
	}

	/**
	 * Opened from one of the saved games on the game's page (`?partida=`): that moment, once the
	 * emulator has started.
	 */
	onMount(() => {
		if (!saveId) return;
		let tries = 0;
		const timer = setInterval(() => {
			const running = emulator();
			// In a browser it starts when touched, which may take a while.
			if (!running && (web || ++tries < 120)) return;
			clearInterval(timer);
			// After the person's cartridge: the game restarts with it.
			if (running) void player()!.cartridgeReady!.then(() => loadSave(running, saveId));
		}, 250);
		return () => clearInterval(timer);
	});

	/** A saved game into the emulator: its state, gzipped on the server as it was saved. */
	async function loadState(running: Emulator, saveId: number) {
		const res = await fetch(`${api}/partida/${saveId}/estado`);
		if (!res.ok || !res.body) throw new Error(await res.text());
		const state = res.body.pipeThrough(new DecompressionStream('gzip'));
		running.gameManager.loadState(new Uint8Array(await new Response(state).arrayBuffer()));
	}

	async function loadSave(running: Emulator, saveId: number) {
		try {
			await loadState(running, saveId);
			running.displayMessage('Partida cargada', 3000);
		} catch {
			running.displayMessage('No se pudo cargar la partida', 3000);
		}
	}

	/** The house's main gamepad as the game starts: another chosen meanwhile, for the next one. */
	// svelte-ignore state_referenced_locally
	const mainGamepad = data.gamepad;

	/**
	 * EmulatorJS in a page of its own (static/juegos/emulador.html), in a frame: leaving the game
	 * removes the frame, and the emulator and its sound go with it.
	 */
	const src = $derived(
		`/juegos/emulador.html?${new URLSearchParams({
			core: data.core,
			rom: data.rom,
			title: data.title,
			backdrop: data.backdrop,
			cartridge: data.cartridge,
			controls: JSON.stringify(data.controls),
			// The house's are for the TV: on a phone they can make the game slow.
			shader: web ? 'disabled' : (data.shader.own ?? data.shader.inherited),
			...(web ? { vista: 'web' } : {}),
			...(mainGamepad ? { gamepad: mainGamepad } : {}),
			// Those it starts with: changed in the menu, they go to the player without reloading it.
			...(data.keys ? { keys: JSON.stringify(keysOr(data.keys.own)) } : {}),
			...(data.bios ? { bios: data.bios } : {})
		})}`
	);

	/** Its own API, as far as it is used here (its src/emulator.js and src/GameManager.js). */
	type Emulator = {
		started: boolean;
		paused: boolean;
		pause(): void;
		play(): void;
		displayMessage(text: string, ms: number): void;
		changeSettingOption(option: 'shader', value: Shader): void;
		gameManager: {
			saveSaveFiles(): void;
			getState(): Uint8Array;
			loadState(state: Uint8Array): void;
			restart(): void;
			FS: { syncfs(populate: boolean, done: (err: unknown) => void): void };
		};
	};
	type Player = {
		EJS_emulator?: Emulator;
		picture?: (emulator: Emulator) => Promise<Blob>;
		record?: (
			seconds: number,
			signal: AbortSignal
		) => Promise<{ video: Blob; aspect: number } | null>;
		cartridgeReady?: Promise<void>;
		saveCartridge?: () => Promise<void>;
		setKeys?: (keys: GameKeys) => void;
		/** An Amstrad disk's list of files (emulador.html). */
		disk?: () => Uint8Array;
		runFile?: (place: number) => Promise<void>;
	};
	const player = () => frame?.contentWindow as Player | null | undefined;
	const emulator = () => (player()?.EJS_emulator?.started ? player()!.EJS_emulator! : null);

	/**
	 * A few seconds of the game as its video (#817), on its card and its page: once by itself, after
	 * playing a while, if it has none of someone playing it; and when asked for in the menu. Not by
	 * itself on a phone or a tablet, where recording can make the game slow.
	 */
	const CLIP_AFTER = 120;
	const CLIP_SECONDS = 10;
	let playedFor = 0;
	let recording: AbortController | null = null;
	let canRecord = false;
	onMount(() => {
		canRecord =
			Boolean(data.clip) &&
			'MediaRecorder' in window &&
			(!web || matchMedia('(pointer: fine)').matches);
		return () => recording?.abort();
	});
	async function recordClip(asked = false) {
		const running = emulator();
		if (!running || !data.clip || recording) return;
		const mine = (recording = new AbortController());
		if (asked) running.displayMessage(`Grabando ${CLIP_SECONDS} segundos…`, 2000);
		let said = '';
		try {
			const made = await player()!.record!(CLIP_SECONDS, mine.signal);
			if (!made) {
				// The menu was opened, or the game left: by itself, another day.
				said = 'Vídeo sin terminar';
				return;
			}
			const res = await fetch(`${data.clip.url}?aspecto=${made.aspect}`, {
				method: 'POST',
				headers: { 'content-type': 'application/octet-stream' },
				body: made.video
			});
			if (!res.ok) throw new Error(await res.text());
			said = 'Vídeo guardado';
		} catch {
			said = 'No se pudo guardar el vídeo';
		} finally {
			recording = null;
			if (asked) emulator()?.displayMessage(said, 3000);
		}
	}
	function askForClip() {
		close();
		// Once the menu has gone and the game goes on.
		setTimeout(() => void recordClip(true), 300);
	}

	/**
	 * How long it is played (#176): a session from the emulator starting, and the seconds really
	 * played (not paused, nor in the menu, nor with the screen hidden), told every half minute and
	 * when leaving. Without «Guardar historial», no session and nothing told.
	 */
	let sessionId: number | null = null;
	let unreported = 0;
	function report(leaving = false) {
		if (!sessionId || !unreported) return;
		const url = `${api}/sesiones/${sessionId}`;
		const body = JSON.stringify({ seconds: unreported });
		unreported = 0;
		// Leaving, the page may be gone before a fetch ends: the browser sends a beacon all the same.
		if (leaving) navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
		else
			void fetch(url, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body
			}).catch(() => {});
	}
	onMount(() => {
		let started = false;
		let ticks = 0;
		const timer = setInterval(async () => {
			const running = emulator();
			if (!running) return;
			if (!started) {
				started = true;
				const res = await fetch(`${api}/sesiones`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ gameId: data.gameId })
				}).catch(() => null);
				sessionId = res?.ok ? (await res.json()).id : null;
				return;
			}
			if (!running.paused && !menu && document.visibilityState === 'visible') {
				unreported++;
				if (++playedFor === CLIP_AFTER && canRecord && !data.clip!.played) void recordClip();
			}
			if (++ticks % 30 === 0) report();
		}, 1000);
		const leave = () => report(true);
		addEventListener('pagehide', leave);
		return () => {
			clearInterval(timer);
			removeEventListener('pagehide', leave);
			report(true);
		};
	});

	/**
	 * The game's own save (the cartridge's) into the browser and to the server before the frame
	 * goes. EmulatorJS writes it every minute and when its page closes, but removing a frame does
	 * not close it that way: what was played since would be lost.
	 */
	let saved = false;
	// svelte-ignore state_referenced_locally
	nav.beforeNavigate((leaving) => {
		const running = emulator();
		// Closing the tab or the browser does close its page: EmulatorJS saves by itself.
		if (saved || leaving.type === 'leave' || !running) return;
		leaving.cancel();
		saved = true;
		// Back cancelled: SvelteKit puts the history where it was with a step of its own, which has
		// to end before taking ours.
		const restored =
			leaving.type === 'popstate'
				? new Promise((done) =>
						addEventListener('popstate', () => setTimeout(done), { once: true })
					)
				: null;
		const sent = player()?.saveCartridge?.();
		const flushed = new Promise((done) => {
			const synced = new Promise((ok) => running.gameManager.FS.syncfs(false, ok));
			void Promise.all([synced, sent]).then(done);
			// Never stuck in the game, saved or not.
			setTimeout(done, 3000);
		});
		void Promise.all([restored, flushed]).then(() => {
			// The same step again: Back goes back in the history rather than forward to the list.
			if (leaving.type === 'popstate') history.go(leaving.delta);
			else if (leaving.to) void nav.goto(leaving.to.url);
		});
	});

	/**
	 * The game's own menu (#176), opened with the remote's OK or Select + Start on the gamepad
	 * (emulador.html tells this page): the game paused under it. A step in the history, as the
	 * snake's, so the remote's Back closes it; the saved games, one more. Kept here rather than in
	 * page.state: the TV layout reloads the page's data when the window gets the focus back (from
	 * the frame, here), and that empties page.state.
	 */
	let menu = $state<'menu' | 'partidas' | 'imagen' | 'teclas' | 'tecla' | null>(null);
	/** How many of the menu's steps are in the history: back to the game, past them all. */
	const DEPTH = { menu: 1, partidas: 2, imagen: 2, teclas: 2, tecla: 3 } as const;
	/**
	 * The picture of the moment it was paused at, for «Guardar partida»: taken before pausing, as a
	 * paused emulator draws nothing and the browser has no picture of it to give.
	 */
	let shot: Blob | null = null;
	let opening = false;
	/** The popstate of steps taken here, already acted on. */
	let skipBack = false;
	$effect(() => {
		const open = async () => {
			const running = emulator();
			const picture = player()?.picture;
			if (menu || opening || !running) return;
			opening = true;
			shot = picture
				? await Promise.race([
						picture(running),
						new Promise<null>((done) => setTimeout(() => done(null), 1500))
					]).catch(() => null)
				: null;
			opening = false;
			nav.pushState('', { gameMenu: 'menu' } as never);
			menu = 'menu';
		};
		// Back: one step less. Several at once (history.go) are one popstate: those, done already.
		const back = () => {
			if (skipBack) skipBack = false;
			else if (menu === 'partidas' || menu === 'teclas') menu = 'menu';
			else if (menu === 'tecla') menu = 'teclas';
			else if (menu === 'imagen') {
				preview(shader);
				menu = 'menu';
			} else menu = null;
		};
		addEventListener('juegos:menu', open);
		addEventListener('popstate', back);
		return () => {
			removeEventListener('juegos:menu', open);
			removeEventListener('popstate', back);
		};
	});

	let wasOpen = false;
	$effect(() => {
		const open = Boolean(menu);
		if (open !== wasOpen) {
			wasOpen = open;
			if (open) {
				recording?.abort();
				emulator()?.pause();
			} else {
				message = '';
				emulator()?.play();
				frame?.focus();
			}
		}
		// The one in use, if the menu has one (the shaders'); else the first.
		if (menu)
			void tick().then(() =>
				(
					menuBox?.querySelector<HTMLElement>('[aria-current="true"]') ??
					menuBox?.querySelector<HTMLElement>('button')
				)?.focus()
			);
	});

	/** What the menu says while it does something, or what went wrong. */
	let message = $state('');
	let busy = $state(false);

	/** Back to the game: the menu's steps out of the history, and the menu closed now. */
	function close() {
		const steps = menu ? DEPTH[menu] : 1;
		skipBack = true;
		menu = null;
		history.go(-steps);
	}

	async function save() {
		const running = emulator();
		if (!running || busy) return;
		busy = true;
		message = 'Guardando…';
		try {
			const form = new FormData();
			// Compressed: a Super Nintendo's state is some 800 KB, and a tenth of it in gzip.
			const state = new Blob([running.gameManager.getState() as Uint8Array<ArrayBuffer>]);
			form.append(
				'estado',
				await new Response(state.stream().pipeThrough(new CompressionStream('gzip'))).blob()
			);
			// Without one, it is saved all the same: the list shows the gamepad instead.
			if (shot) form.append('imagen', shot);
			const res = await fetch(`${api}/partidas/${data.gameId}`, {
				method: 'POST',
				body: form
			});
			if (!res.ok) throw new Error(await res.text());
			close();
			running.displayMessage('Partida guardada', 3000);
		} catch {
			message = 'No se pudo guardar la partida';
		} finally {
			busy = false;
		}
	}

	type Save = { id: number; createdAt: string; picture: string | null };
	let saves = $state<Save[] | null>(null);
	/** The one asked to be deleted: a second press deletes it. */
	let deleting = $state<number | null>(null);

	async function showSaves() {
		saves = null;
		deleting = null;
		message = '';
		nav.pushState('', { gameMenu: 'partidas' } as never);
		menu = 'partidas';
		const res = await fetch(`${api}/partidas/${data.gameId}`).catch(() => null);
		saves = res?.ok ? await res.json() : [];
		if (!res?.ok) message = 'No se pudieron leer las partidas';
		await tick();
		menuBox?.querySelector<HTMLElement>('button')?.focus();
	}

	async function load(save: Save) {
		const running = emulator();
		if (!running || busy) return;
		busy = true;
		message = 'Cargando…';
		try {
			await loadState(running, save.id);
			close();
		} catch {
			message = 'No se pudo cargar la partida';
		} finally {
			busy = false;
		}
	}

	async function remove(save: Save) {
		if (deleting !== save.id) {
			deleting = save.id;
			return;
		}
		const res = await fetch(`${api}/partida/${save.id}`, { method: 'DELETE' }).catch(() => null);
		if (!res?.ok) {
			message = 'No se pudo borrar la partida';
			return;
		}
		saves = saves?.filter((s) => s.id !== save.id) ?? null;
		deleting = null;
		await tick();
		menuBox?.querySelector<HTMLElement>('button')?.focus();
	}

	/**
	 * The game's shader for the whole house (#176), as in /juegos/shaders: its own, or null for its
	 * console's. Tried on the game behind as the focus moves, and kept with A.
	 */
	let own = $derived<Shader | null>(data.shader.own);
	const shader = $derived(own ?? data.shader.inherited);
	/** The one on the game now, once changed here. */
	let applied: Shader | undefined;
	let pausing: ReturnType<typeof setTimeout> | undefined;

	/**
	 * One on the game. A paused emulator draws nothing, the new shader included: a moment of the
	 * game to show it, paused again after it.
	 */
	function preview(id: Shader) {
		const running = emulator();
		if (!running || id === (applied ?? shader)) return;
		applied = id;
		running.changeSettingOption('shader', id);
		running.play();
		clearTimeout(pausing);
		pausing = setTimeout(() => {
			if (menu) running.pause();
		}, 300);
	}

	function showShaders() {
		message = '';
		nav.pushState('', { gameMenu: 'imagen' } as never);
		menu = 'imagen';
	}

	async function chooseShader(id: Shader | null) {
		if (busy) return;
		busy = true;
		try {
			const res = await fetch(`${api}/shader/${data.gameId}`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ shader: id })
			});
			if (!res.ok) throw new Error(await res.text());
			own = id;
			skipBack = true;
			menu = 'menu';
			history.back();
		} catch {
			message = 'No se pudo guardar';
		} finally {
			busy = false;
		}
	}

	/**
	 * An old computer's keys on the gamepad (game-keys.ts), for the whole family: its buttons with
	 * the key each one is, and the computer's keys to choose one from. Kept as soon as chosen, and
	 * the game goes on with them.
	 */
	let ownKeys = $derived<GameKeys | null>(data.keys?.own ?? null);
	const keyMap = $derived(keysOr(ownKeys));
	/** The button whose key is being chosen. */
	let choosing = $state<KeyButton | null>(null);

	function showKeys() {
		message = '';
		choosing = null;
		nav.pushState('', { gameMenu: 'teclas' } as never);
		menu = 'teclas';
	}

	function chooseKeyFor(button: KeyButton) {
		message = '';
		choosing = button;
		nav.pushState('', { gameMenu: 'tecla' } as never);
		menu = 'tecla';
	}

	async function saveKeys(keys: GameKeys | null) {
		if (busy) return false;
		busy = true;
		try {
			const res = await fetch(`${api}/teclas/${data.gameId}`, {
				method: 'PUT',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ keys })
			});
			if (!res.ok) throw new Error(await res.text());
			ownKeys = keys;
			player()?.setKeys?.(keysOr(keys));
			return true;
		} catch {
			message = 'No se pudo guardar';
			return false;
		} finally {
			busy = false;
		}
	}

	/** That key for the button being chosen (null: none, the button does what it did), and back. */
	async function chooseKey(code: string | null) {
		if (!choosing) return;
		const next: GameKeys = { ...keyMap };
		if (code) next[choosing] = code;
		else delete next[choosing];
		if (!(await saveKeys(next))) return;
		skipBack = true;
		menu = 'teclas';
		history.back();
	}

	function restart() {
		emulator()?.gameManager.restart();
		close();
	}

	/**
	 * An Amstrad disk with one clear file to run starts by itself (amstrad-disk.ts), also when it
	 * restarts; «Elegir archivo» shows its list instead. Not when opening a saved game: loading it
	 * closes the list.
	 */
	let asked = false;
	let opened = false;
	onMount(() => {
		const list = () => {
			const loading = Boolean(saveId) && !opened;
			opened = true;
			if (asked || loading) {
				asked = false;
				return;
			}
			try {
				const place = fileToRun(player()!.disk!());
				if (place !== null) void player()!.runFile!(place);
			} catch {
				// The list is there, to choose from it.
			}
		};
		addEventListener('juegos:lista', list);
		return () => removeEventListener('juegos:lista', list);
	});
	function chooseFile() {
		asked = true;
		restart();
	}

	/** Out of the game, to its page: past the menu's step and the game's. */
	function exit() {
		skipBack = true;
		history.go(-2);
	}

	const when = (iso: string) =>
		new Date(iso).toLocaleString('es', {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			hour: '2-digit',
			minute: '2-digit'
		});

	/**
	 * The gamepad in the menu, for who opened it with Select + Start: the cross moves between its
	 * buttons, A presses one and B goes back. Only while it is open; the game has it otherwise.
	 * What is held when it starts (A still down from «Cargar partida» when the list comes up) is
	 * not pressed again: it chose the first saved game by itself.
	 */
	$effect(() => {
		if (!menu) return;
		// The left stick is the cross too: a joystick has no other.
		const sticks = new Map<number, ReturnType<typeof stickDirections>>();
		const cross = { up: 12, down: 13, left: 14, right: 15 };
		const buttons = () => {
			const down: boolean[] = [];
			for (const pad of menuGamepads(mainGamepad)) {
				pad.buttons.forEach((b, i) => (down[i] ||= b.pressed));
				if (!sticks.has(pad.index)) sticks.set(pad.index, stickDirections(0.6));
				for (const direction of sticks.get(pad.index)!(pad)) down[cross[direction]] = true;
			}
			return down;
		};
		let pressed = buttons();
		let frameId = requestAnimationFrame(function poll() {
			const now = buttons();
			const down = (i: number) => now[i] && !pressed[i];
			if (down(0)) (document.activeElement as HTMLElement | null)?.click();
			else if (down(1)) history.back();
			else if (down(12) || down(14) || down(13) || down(15)) {
				const buttons = [...(menuBox?.querySelectorAll<HTMLElement>('button') ?? [])];
				const at = buttons.indexOf(document.activeElement as HTMLElement);
				// In a grid (the keys'), up and down a whole row.
				const cols = Number(
					(document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-cols]')
						?.dataset.cols ?? 1
				);
				const row = down(12) || down(13) ? cols : 1;
				const step = (down(12) || down(14) ? -1 : 1) * row;
				buttons[Math.min(Math.max(at + step, 0), buttons.length - 1)]?.focus();
			}
			pressed = now;
			frameId = requestAnimationFrame(poll);
		});
		return () => cancelAnimationFrame(frameId);
	});
</script>

<svelte:head>
	<title>{data.title} · JellyCartoon</title>
</svelte:head>

<!-- The whole screen, over the page; Back (the remote's too) goes back to the game's page. -->
<iframe
	bind:this={frame}
	{src}
	title={data.title}
	allow="fullscreen; gamepad; autoplay"
	class="fixed inset-0 z-50 h-full w-full border-0 bg-black"
	data-focus
></iframe>

{#if web && !menu}
	<!-- With fingers, nothing else opens the menu. At the top, away from the on-screen buttons. -->
	<div
		class="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 z-[55] flex -translate-x-1/2 gap-2"
	>
		<button
			class="rounded-full bg-black/60 px-3 py-1 text-sm text-claro hover:bg-black/80"
			onclick={() => dispatchEvent(new Event('juegos:menu'))}>Menú</button
		>
		{#if canFullscreen}
			<button
				class="rounded-full bg-black/60 px-3 py-1 text-sm text-claro hover:bg-black/80"
				onclick={fullscreen}>Pantalla completa</button
			>
		{/if}
	</div>
{/if}

{#if menu}
	<div
		bind:this={menuBox}
		class={[
			'tema-oscuro fixed inset-0 z-[60] flex items-center overflow-y-auto p-12',
			web && 'web-menu',
			// The shaders at one side, the game to be seen as it is.
			menu === 'imagen' ? 'justify-end' : 'justify-center bg-zinc-950/80 backdrop-blur-sm'
		]}
	>
		{#if menu === 'menu'}
			<div class="w-full max-w-xl">
				<h2 class="mb-2 text-5xl font-bold">{data.title}</h2>
				<p class="mb-8 text-xl text-zinc-400">En pausa · Atrás para seguir jugando</p>
				<div class="flex flex-col gap-3">
					{#each [{ label: 'Continuar', run: close }, { label: 'Guardar partida', run: save }, { label: 'Cargar partida', run: showSaves }, ...(web ? [] : [{ label: `Imagen: ${shaderName(shader)}`, run: showShaders }]), ...(data.keys ? [{ label: 'Teclas del mando', run: showKeys }] : []), ...(data.clip ? [{ label: 'Grabar vídeo para la tarjeta', run: askForClip }] : []), { label: 'Reiniciar', run: restart }, ...(data.core === 'crocods' ? [{ label: 'Elegir archivo', run: chooseFile }] : []), { label: 'Salir', run: exit }] as option (option.run)}
						<button
							class="rounded-2xl border-2 border-white/10 bg-zinc-900 px-8 py-4 text-left text-3xl font-semibold transition duration-150 focus-visible:scale-105 focus-visible:border-lime-300 focus-visible:bg-zinc-800 disabled:opacity-50"
							disabled={busy}
							onclick={option.run}>{option.label}</button
						>
					{/each}
				</div>
				{#if message}
					<p class="mt-6 text-2xl text-zinc-300">{message}</p>
				{/if}
			</div>
		{:else if menu === 'imagen'}
			<div class="flex max-h-full w-full max-w-md flex-col rounded-3xl bg-zinc-950/90 p-6">
				<h2 class="mb-1 text-4xl font-bold">Imagen</h2>
				<p class="mb-4 text-lg text-zinc-400">Para toda la casa · Atrás para dejarla como estaba</p>
				{#if message}
					<p class="mb-4 text-xl text-zinc-300">{message}</p>
				{/if}
				<div class="flex flex-col gap-2 overflow-y-auto p-1">
					{#each [{ id: null, name: `Como su consola (${shaderName(data.shader.inherited)})`, description: '' }, ...SHADERS] as s (s.id)}
						<button
							class="rounded-xl border-2 border-white/10 bg-zinc-900 px-5 py-2 text-left transition duration-150 focus-visible:scale-105 focus-visible:border-lime-300 focus-visible:bg-zinc-800 disabled:opacity-50"
							aria-current={s.id === own}
							disabled={busy}
							onfocus={() => preview(s.id ?? data.shader.inherited)}
							onclick={() => chooseShader(s.id)}
						>
							<span class="block text-2xl font-semibold"
								>{s.name}{#if s.id === own}<span class="text-lime-300"> ✓</span>{/if}</span
							>
							{#if s.description}
								<span class="block text-lg text-zinc-400">{s.description}</span>
							{/if}
						</button>
					{/each}
				</div>
			</div>
		{:else if menu === 'teclas' && data.keys}
			{@const keyboard = data.keys.keyboard}
			<div class="flex max-h-full w-full max-w-xl flex-col">
				<h2 class="mb-2 text-5xl font-bold">Teclas del mando</h2>
				<p class="mb-6 text-xl text-zinc-400">
					Para este juego, para toda la familia · Atrás para volver al menú
				</p>
				<p class="mb-6 text-xl text-zinc-400">
					Con un teclado no hay que elegir nada: cada tecla es la suya, también con el mando
					conectado.
				</p>
				{#if message}
					<p class="mb-4 text-2xl text-zinc-300">{message}</p>
				{/if}
				<div class="flex flex-col gap-2 overflow-y-auto p-1">
					{#each KEY_BUTTONS as b (b.id)}
						<button
							class="flex justify-between rounded-xl border-2 border-white/10 bg-zinc-900 px-6 py-2 text-left text-2xl transition duration-150 focus-visible:scale-105 focus-visible:border-lime-300 focus-visible:bg-zinc-800 disabled:opacity-50"
							aria-current={b.id === choosing}
							disabled={busy}
							onclick={() => chooseKeyFor(b.id)}
						>
							<span class="font-semibold">{b.label}</span>
							<span class={keyMap[b.id] ? 'text-lime-300' : 'text-zinc-500'}
								>{keyMap[b.id] ? keyLabel(keyboard, keyMap[b.id]!) : 'Como el mando'}</span
							>
						</button>
					{/each}
					<button
						class="mt-2 rounded-xl border-2 border-white/10 bg-zinc-900 px-6 py-2 text-left text-2xl transition duration-150 focus-visible:scale-105 focus-visible:border-lime-300 focus-visible:bg-zinc-800 disabled:opacity-50"
						disabled={busy || !ownKeys}
						onclick={() => saveKeys(null)}>Las de siempre: Q A O P y espacio</button
					>
				</div>
			</div>
		{:else if menu === 'tecla' && data.keys && choosing}
			{@const keyboard = data.keys.keyboard}
			{@const button = KEY_BUTTONS.find((b) => b.id === choosing)}
			<div class="flex max-h-full w-full max-w-5xl flex-col">
				<h2 class="mb-2 text-5xl font-bold">{button?.label}</h2>
				<p class="mb-6 text-xl text-zinc-400">Qué tecla es · Atrás para dejarla como estaba</p>
				{#if message}
					<p class="mb-4 text-2xl text-zinc-300">{message}</p>
				{/if}
				<div class="grid grid-cols-10 gap-2 overflow-y-auto p-1" data-cols="10">
					{#each KEYBOARDS[keyboard] as k (k.code)}
						<button
							class={[
								'rounded-lg border-2 border-white/10 bg-zinc-900 px-2 py-3 text-2xl font-semibold transition duration-150 focus-visible:scale-110 focus-visible:border-lime-300 focus-visible:bg-zinc-800 disabled:opacity-50',
								k.label.length > 2 && 'text-base'
							]}
							aria-current={keyMap[choosing] === k.code}
							disabled={busy}
							onclick={() => chooseKey(k.code)}>{k.label}</button
						>
					{/each}
				</div>
				<button
					class="mt-4 self-start rounded-xl border-2 border-white/10 bg-zinc-900 px-6 py-2 text-2xl transition duration-150 focus-visible:scale-105 focus-visible:border-lime-300 focus-visible:bg-zinc-800 disabled:opacity-50"
					aria-current={!keyMap[choosing]}
					disabled={busy}
					onclick={() => chooseKey(null)}>Ninguna: lo que haga el mando</button
				>
			</div>
		{:else}
			<div class="flex max-h-full w-full max-w-6xl flex-col">
				<h2 class="mb-2 text-5xl font-bold">Partidas guardadas</h2>
				<p class="mb-8 text-xl text-zinc-400">Atrás para volver al menú</p>
				{#if message}
					<p class="mb-6 text-2xl text-zinc-300">{message}</p>
				{/if}
				{#if saves === null}
					<p class="text-2xl text-zinc-400">Buscando…</p>
				{:else if !saves.length}
					<p class="text-2xl text-zinc-400">Todavía no hay partidas guardadas de este juego.</p>
				{:else}
					<div class="grid grid-cols-3 gap-6 overflow-y-auto p-2">
						{#each saves as s (s.id)}
							<div class="flex flex-col gap-2">
								<button
									class="block rounded-xl border-2 border-white/10 bg-zinc-900 p-2 text-left transition duration-150 focus-visible:scale-105 focus-visible:border-lime-300"
									disabled={busy}
									onclick={() => load(s)}
								>
									{#if s.picture}
										<img
											src={s.picture}
											alt=""
											class="pixelated aspect-[4/3] w-full rounded-lg bg-zinc-800 object-cover"
										/>
									{:else}
										<span
											class="flex aspect-[4/3] w-full items-center justify-center rounded-lg bg-zinc-800 text-zinc-600"
											><SectionIcon name="juegos" class="h-1/3 w-1/3" /></span
										>
									{/if}
									<span class="mt-2 block text-xl first-letter:uppercase">{when(s.createdAt)}</span>
								</button>
								<button
									class={[
										'rounded-lg px-4 py-1 text-lg transition duration-150 focus-visible:scale-105',
										deleting === s.id ? 'bg-red-900 text-red-100' : 'text-zinc-500'
									]}
									onclick={() => remove(s)}
									>{deleting === s.id ? 'Pulsa otra vez para borrarla' : 'Borrar'}</button
								>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	.pixelated {
		image-rendering: pixelated;
	}
	/* Its sizes are for a TV across the room. */
	.web-menu {
		zoom: 0.7;
	}
	@media (max-width: 767px), (max-height: 500px) {
		.web-menu {
			zoom: 0.5;
		}
	}
</style>
