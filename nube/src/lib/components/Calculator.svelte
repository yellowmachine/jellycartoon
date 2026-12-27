<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { amountAt, cleanLabel, entryText, toInput, type Key } from '#lib/calc.ts';
	import { calculator as calc } from '#lib/calculator.svelte.ts';
	import { euros } from 'comun/expenses.ts';

	/**
	 * Dinero's calculator (calc.ts), as grupo-amigos': a button at the top right switches it on. On,
	 * touching an amount of the page takes it to the stack (without following the link it is in),
	 * with where it comes from; touching an amount's field offers to paste the stack's last one.
	 * Below, the stack and a keypad of its own (on a phone, without the system's).
	 */
	let { user }: { user: string } = $props();

	onMount(() => {
		calc.load(user);
		calc.mounted = true;
		return () => (calc.mounted = false);
	});

	let list = $state<HTMLElement>();
	/** The amount just taken, by the finger, a moment. */
	let bubble = $state<{ x: number; y: number; text: string; id: number } | null>(null);

	/** An amount's field: `inputmode="decimal"`, but kilos, grams or a bill's kWh (`data-no-money`). */
	const moneyInput = (el: EventTarget | null) =>
		el instanceof HTMLInputElement &&
		el.inputMode === 'decimal' &&
		!el.disabled &&
		el.dataset.noMoney === undefined
			? el
			: null;

	/** The text and the position under the finger (in Safari, by its old name). */
	function caretAt(x: number, y: number): { node: Text; offset: number } | null {
		const doc = document as Document & {
			caretPositionFromPoint?: (
				x: number,
				y: number
			) => { offsetNode: Node; offset: number } | null;
			caretRangeFromPoint?: (x: number, y: number) => Range | null;
		};
		const pos = doc.caretPositionFromPoint?.(x, y);
		if (pos)
			return pos.offsetNode instanceof Text ? { node: pos.offsetNode, offset: pos.offset } : null;
		const range = doc.caretRangeFromPoint?.(x, y);
		return range?.startContainer instanceof Text
			? { node: range.startContainer, offset: range.startOffset }
			: null;
	}

	/** Where it comes from: what `data-calc` says, its card's title or its row's text. */
	function originOf(el: Element): string {
		const marked = el.closest<HTMLElement>('[data-calc]');
		if (marked?.dataset.calc) return marked.dataset.calc;
		for (let a: Element | null = el; a && a.tagName !== 'MAIN'; a = a.parentElement) {
			const heading = a.querySelector(':scope > :is(h1, h2, h3, h4, legend, dt, label)');
			const fromHeading = heading && cleanLabel(heading.textContent ?? '');
			if (fromHeading) return fromHeading;
			const own = cleanLabel(a.textContent ?? '');
			if (own) return own;
		}
		return 'Importe';
	}

	/** The amount touched, if one was (inside its box, not just near). */
	function amountUnder(e: MouseEvent) {
		const caret = caretAt(e.clientX, e.clientY);
		if (!caret || !caret.node.parentElement?.closest('main')) return null;
		const found = amountAt(caret.node.data, caret.offset);
		if (!found) return null;
		const range = document.createRange();
		range.setStart(caret.node, found.start);
		range.setEnd(caret.node, found.end);
		const SLACK = 6;
		const inside = [...range.getClientRects()].some(
			(r) =>
				e.clientX >= r.left - SLACK &&
				e.clientX <= r.right + SLACK &&
				e.clientY >= r.top - SLACK &&
				e.clientY <= r.bottom + SLACK
		);
		return inside ? { cents: found.cents, label: originOf(caret.node.parentElement), range } : null;
	}

	/**
	 * Pasting in a field, asking first: it may have been touched by accident, or to type. By the
	 * field (under it, or over it if the panel leaves no room), «Pegar» or «Escribir».
	 */
	const OFFER_W = 288;
	const OFFER_H = 110;
	let offer = $state<{
		input: HTMLInputElement;
		left: number;
		top?: number;
		bottom?: number;
	} | null>(null);

	function ask(input: HTMLInputElement) {
		offer = { input, left: 0 };
		place();
	}

	/** By the field; scrolling the page, it follows it. */
	function place() {
		if (!offer) return;
		const { input } = offer;
		const r = input.getBoundingClientRect();
		const left = Math.max(8, Math.min(r.left, innerWidth - OFFER_W - 8));
		const free = innerHeight - calc.panelHeight - 64;
		offer =
			r.bottom + 6 + OFFER_H <= free
				? { input, left, top: r.bottom + 6 }
				: { input, left, bottom: innerHeight - r.top + 6 };
	}

	function paste() {
		if (!offer || !calc.x) return;
		const { input } = offer;
		offer = null;
		input.value = toInput(calc.x.cents, input.type === 'number');
		// As if typed: `bind:value` and whatever adds up the lines see it.
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.dispatchEvent(new Event('change', { bubbles: true }));
		calc.pasted();
	}

	/** With the system's keyboard, as with the calculator off. */
	function typeByHand() {
		if (!offer) return;
		const { input } = offer;
		offer = null;
		input.focus();
	}

	/**
	 * The highlighter: the amount touched is underlined on the page (a stroke drawn from left to
	 * right) and stays marked while something in the stack comes from it. The mark that stays, with
	 * https://developer.mozilla.org/docs/Web/API/CSS_Custom_Highlight_API: it leaves Svelte's DOM
	 * alone and follows the text on scrolling. On another page the mark is lost (its text is gone),
	 * though the amount stays in the stack.
	 */
	const HIGHLIGHT = 'calc-marker';
	// Not reactive on purpose: painted with CSS.highlights (syncMarks), not by Svelte.
	const marks = new Map<number, Range>();
	/** The strokes being drawn, on the screen (fixed), each with its lines of text. */
	let strokes = $state<
		{ id: number; rects: { left: number; top: number; width: number; height: number }[] }[]
	>([]);
	const DRAW_MS = 380;

	const keptMarks = () =>
		[calc.stack, ...calc.history.map((h) => h.stack)].flat().flatMap((i) => i.marks ?? []);

	function syncMarks() {
		if (typeof CSS === 'undefined' || !('highlights' in CSS)) return;
		const live = new Set(calc.stack.flatMap((i) => i.marks ?? []));
		// What undoing can bring back keeps its mark, though not seen now.
		const kept = new Set(keptMarks());
		for (const [id, range] of marks)
			if (!kept.has(id) || !range.startContainer.isConnected) marks.delete(id);
		const drawing = new Set(strokes.map((s) => s.id));
		const shown = [...marks].filter(([id]) => live.has(id) && !drawing.has(id)).map(([, r]) => r);
		if (calc.on && shown.length) CSS.highlights.set(HIGHLIGHT, new Highlight(...shown));
		else CSS.highlights.delete(HIGHLIGHT);
	}
	$effect(() => {
		void calc.stack;
		void calc.on;
		syncMarks();
	});
	// Leaving Dinero, nothing marked.
	$effect(() => () => {
		if (typeof CSS !== 'undefined' && 'highlights' in CSS) CSS.highlights.delete(HIGHLIGHT);
	});

	function mark(range: Range): number {
		// Above those of a stack kept from before a reload, which have no text any more.
		const id = Math.max(0, ...marks.keys(), ...keptMarks()) + 1;
		marks.set(id, range);
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!reduce) {
			// Where the mark's underline will be (0.32 em thick, right under the digits).
			const em = parseFloat(getComputedStyle(range.startContainer.parentElement!).fontSize);
			const rects = [...range.getClientRects()].map((r) => ({
				left: r.left,
				top: r.bottom - r.height * 0.22 + em * 0.14,
				width: r.width,
				height: em * 0.32
			}));
			strokes = [...strokes, { id, rects }];
			setTimeout(() => {
				strokes = strokes.filter((s) => s.id !== id);
				syncMarks();
			}, DRAW_MS);
		}
		return id;
	}

	const ours = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-calc-ui]');

	// On: before anyone else (capture), so the link or the button does not know.
	$effect(() => {
		if (!calc.on) return;
		/**
		 * A field, without the system's keyboard: read-only while touched (one that already was is left
		 * alone). If the touch does not end in a click (dragged to scroll), back to normal.
		 */
		let locked: HTMLInputElement | null = null;
		const unlock = () => {
			if (locked) locked.readOnly = false;
			locked = null;
		};
		const down = (e: PointerEvent) => {
			unlock();
			const input = moneyInput(e.target);
			// Already typing in it («Escribir»): touching it only moves the cursor.
			if (input && calc.x && !input.readOnly && document.activeElement !== input) {
				input.readOnly = true;
				locked = input;
			}
		};
		const click = (e: MouseEvent) => {
			if (ours(e.target)) return;
			const input = moneyInput(e.target);
			if (input && input === locked && calc.x) {
				e.preventDefault();
				unlock();
				input.blur();
				ask(input);
				return;
			}
			// Touching outside the question closes it, without pasting (and the touch goes on).
			offer = null;
			unlock();
			if (input) return;
			const amount = amountUnder(e);
			if (!amount) return;
			e.preventDefault();
			e.stopPropagation();
			if (calc.effect === 'marker') calc.push(amount.cents, amount.label, mark(amount.range));
			else {
				calc.push(amount.cents, amount.label);
				show(e, `+ ${euros(amount.cents)}`);
			}
		};
		const cancel = () => unlock();
		// The question stays by the field when the page moves.
		const follow = () => place();
		const escape = (e: KeyboardEvent) => {
			if (e.key !== 'Escape' || !offer) return;
			// Only the question: the layout's Escape goes back a page (comun/back.ts).
			e.preventDefault();
			offer = null;
		};
		window.addEventListener('scroll', follow, true);
		window.addEventListener('resize', follow);
		window.addEventListener('keydown', escape, true);
		document.addEventListener('pointerdown', down, true);
		document.addEventListener('click', click, true);
		document.addEventListener('pointercancel', cancel, true);
		return () => {
			unlock();
			offer = null;
			window.removeEventListener('scroll', follow, true);
			window.removeEventListener('resize', follow);
			window.removeEventListener('keydown', escape, true);
			document.removeEventListener('pointerdown', down, true);
			document.removeEventListener('click', click, true);
			document.removeEventListener('pointercancel', cancel, true);
		};
	});

	/** With a real keyboard: the digits, the operations, Enter and Backspace. */
	const PHYSICAL: Record<string, Key> = {
		',': ',',
		'.': ',',
		'+': '+',
		'-': '-',
		'*': '×',
		x: '×',
		'/': '÷',
		'%': '%',
		Enter: 'enter',
		Backspace: 'back'
	};
	$effect(() => {
		if (!calc.on) return;
		const keydown = (e: KeyboardEvent) => {
			const t = e.target as HTMLElement | null;
			if (t?.closest('input, textarea, select, [contenteditable]')) return;
			// Ctrl+Z (⌘Z en el Mac): deshacer, también con el teclado de la calculadora escondido.
			if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
				e.preventDefault();
				calc.undo();
				return;
			}
			if (e.ctrlKey || e.metaKey || e.altKey || !calc.keyboard) return;
			const key = /^\d$/.test(e.key) ? (e.key as Key) : PHYSICAL[e.key];
			if (!key) return;
			// Enter on a button: it presses it, it does not add.
			if (e.key === 'Enter' && t?.closest('button, a')) return;
			e.preventDefault();
			calc.key(key);
		};
		// In capture: the layout's Backspace goes back a page (comun/back.ts).
		window.addEventListener('keydown', keydown, true);
		return () => window.removeEventListener('keydown', keydown, true);
	});

	let bubbleTimer: ReturnType<typeof setTimeout> | undefined;
	function show(e: MouseEvent, text: string) {
		clearTimeout(bubbleTimer);
		bubble = { x: e.clientX, y: e.clientY, text, id: Date.now() };
		bubbleTimer = setTimeout(() => (bubble = null), 1100);
	}

	// What comes in, in sight: the list scrolls to its end.
	$effect(() => {
		void calc.stack.length;
		void tick().then(() => list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' }));
	});

	const KEYS: { key: Key; text: string; label?: string; kind?: 'op' | 'enter' }[] = [
		{ key: '7', text: '7' },
		{ key: '8', text: '8' },
		{ key: '9', text: '9' },
		{ key: '÷', text: '÷', label: 'Dividir', kind: 'op' },
		{ key: 'back', text: '⌫', label: 'Borrar la última cifra', kind: 'op' },
		{ key: '4', text: '4' },
		{ key: '5', text: '5' },
		{ key: '6', text: '6' },
		{ key: '×', text: '×', label: 'Multiplicar', kind: 'op' },
		{ key: '%', text: '%', label: 'Porcentaje', kind: 'op' },
		{ key: '1', text: '1' },
		{ key: '2', text: '2' },
		{ key: '3', text: '3' },
		{ key: '-', text: '−', label: 'Restar', kind: 'op' },
		{ key: 'sign', text: '±', label: 'Cambiar el signo', kind: 'op' },
		{ key: '0', text: '0' },
		{ key: ',', text: ',', label: 'Coma' },
		{ key: 'sum', text: 'Σ', label: 'Sumar todo', kind: 'op' },
		{ key: '+', text: '+', label: 'Sumar', kind: 'op' },
		{ key: 'enter', text: '⏎', label: 'Meter en la pila', kind: 'enter' }
	];

	/** Its own drawings (Lucide's), only used here. */
	const ICONS = {
		calculadora:
			'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM8 6h8M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01',
		rotulador: 'm9 11-6 6v3h9l3-3M22 12l-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4',
		teclado:
			'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8',
		deshacer: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4',
		papelera: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
		cerrar: 'M18 6 6 18M6 6l12 12',
		subir: 'M18 15l-6-6-6 6',
		abajo: 'M6 9l6 6 6-6'
	};
</script>

{#snippet icon(name: keyof typeof ICONS)}
	<svg
		viewBox="0 0 24 24"
		class="size-5"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"><path d={ICONS[name]} /></svg
	>
{/snippet}

<!-- At the top right, beside «Dinero», and under the bar on scrolling (sticky, taking no room). -->
<div class="sticky top-[calc(var(--header-h,0px)+0.5rem)] z-20 flex h-0 justify-end">
	<button
		type="button"
		data-calc-ui
		onclick={() => calc.toggle()}
		aria-pressed={calc.on}
		aria-label="Calculadora"
		title={calc.on ? 'Apagar la calculadora' : 'Encender la calculadora'}
		class={[
			'flex size-11 shrink-0 items-center justify-center rounded-full shadow-md transition-colors',
			calc.on
				? 'bg-amber-500 text-zinc-950'
				: 'border border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800'
		]}
	>
		{@render icon('calculadora')}
	</button>
</div>

{#if calc.on}
	<section
		bind:offsetHeight={calc.panelHeight}
		data-calc-ui
		aria-label="Calculadora"
		class="fixed inset-x-0 bottom-0 z-20 flex max-h-[70dvh] flex-col overflow-y-auto rounded-t-xl border border-b-0 border-zinc-700 bg-zinc-900 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(0_0_0/0.15)] md:inset-x-auto md:right-4 md:bottom-4 md:w-96 md:rounded-xl md:border-b lg:right-[calc(var(--beside,1.5rem)+1rem)]"
	>
		<div class="flex items-center gap-1 border-b border-zinc-800 py-1 pr-1 pl-3">
			<p class="min-w-0 flex-1 truncate text-xs text-zinc-400">
				{calc.stack.length ? 'Toca un campo para pegar' : 'Toca un importe para traerlo'}
			</p>
			<button
				type="button"
				onclick={() => calc.toggleEffect()}
				aria-pressed={calc.effect === 'marker'}
				aria-label="Subrayar con rotulador"
				title={calc.effect === 'marker'
					? 'Lo tocado se subraya con rotulador (tocar: con una burbuja)'
					: 'Lo tocado sale en una burbuja (tocar: con rotulador)'}
				class="flex size-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 aria-pressed:text-amber-400"
			>
				{@render icon('rotulador')}
			</button>
			<button
				type="button"
				onclick={() => calc.toggleKeyboard()}
				aria-pressed={calc.keyboard}
				aria-label="Teclado"
				title={calc.keyboard ? 'Esconder el teclado' : 'Sacar el teclado'}
				class="flex size-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 aria-pressed:text-amber-400"
			>
				{@render icon('teclado')}
			</button>
			<button
				type="button"
				onclick={() => calc.undo()}
				disabled={!calc.history.length}
				aria-label="Deshacer"
				title="Deshacer (Ctrl+Z)"
				class="flex size-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
			>
				{@render icon('deshacer')}
			</button>
			<button
				type="button"
				onclick={() => calc.clear()}
				disabled={!calc.stack.length && !calc.entry}
				aria-label="Vaciar la calculadora"
				title="Vaciar"
				class="flex size-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
			>
				{@render icon('papelera')}
			</button>
			<button
				type="button"
				onclick={() => calc.toggle()}
				aria-label="Apagar la calculadora"
				title="Apagar"
				class="flex size-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
			>
				{@render icon('cerrar')}
			</button>
		</div>

		<ol
			bind:this={list}
			class="min-h-14 flex-1 divide-y divide-zinc-800 overflow-y-auto"
			aria-label="Pila"
		>
			{#each calc.stack as item, i (item.id)}
				<li
					class={[
						'flex items-center gap-1 py-1 pr-1 pl-3 transition-colors duration-700',
						calc.flash === item.id && 'bg-amber-500/20 duration-0'
					]}
				>
					<div class="min-w-0 flex-1">
						<p class="line-clamp-2 text-xs break-words text-zinc-400" title={item.label}>
							{item.label}
						</p>
						<p
							class={[
								'font-semibold tabular-nums',
								item.cents < 0 && 'text-red-400',
								i === calc.stack.length - 1 && 'text-lg'
							]}
						>
							{euros(item.cents)}
						</p>
					</div>
					<button
						type="button"
						onclick={() => calc.move(i, -1)}
						disabled={i === 0}
						aria-label="Subir {item.label}"
						class="flex size-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
					>
						{@render icon('subir')}
					</button>
					<button
						type="button"
						onclick={() => calc.move(i, 1)}
						disabled={i === calc.stack.length - 1}
						aria-label="Bajar {item.label}"
						class="flex size-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
					>
						{@render icon('abajo')}
					</button>
					<button
						type="button"
						onclick={() => calc.remove(i)}
						aria-label="Quitar {item.label}"
						class="flex size-9 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
					>
						{@render icon('papelera')}
					</button>
				</li>
			{/each}
		</ol>

		{#if calc.keyboard}
			<div class="border-t border-zinc-800 p-2">
				<p
					class="mb-2 flex min-h-10 items-center justify-end rounded-lg bg-zinc-950 px-3 text-xl font-semibold tabular-nums"
					aria-live="polite"
				>
					{#if calc.entry}{entryText(calc.entry)}<span class="ml-0.5 animate-pulse text-amber-400">
							|
						</span><span class="ml-1 text-base text-zinc-400">€</span>{:else}<span
							class="text-base font-normal text-zinc-400"
						>
							Escribe un importe
						</span>{/if}
				</p>
				{#if calc.error}<p role="alert" class="mb-2 text-sm text-red-400">{calc.error}</p>{/if}
				<div class="grid grid-cols-5 gap-1.5">
					{#each KEYS as k (k.key)}
						<button
							type="button"
							onclick={() => calc.key(k.key)}
							aria-label={k.label}
							class={[
								'min-h-11 rounded-lg text-lg font-semibold transition-colors active:brightness-90',
								k.kind === 'enter'
									? 'bg-amber-500 text-zinc-950'
									: k.kind === 'op'
										? 'bg-zinc-800 text-amber-400 hover:bg-zinc-700'
										: 'bg-zinc-950 text-zinc-100 hover:bg-zinc-800'
							]}
						>
							{k.text}
						</button>
					{/each}
				</div>
			</div>
		{:else if calc.error}
			<p role="alert" class="border-t border-zinc-800 px-3 py-2 text-sm text-red-400">
				{calc.error}
			</p>
		{/if}
	</section>
{/if}

{#if offer && calc.x}
	<div
		data-calc-ui
		role="dialog"
		aria-label="Pegar en el campo"
		class="fixed z-40 rounded-xl border border-zinc-700 bg-zinc-900 p-3 shadow-lg"
		style:left="{offer.left}px"
		style:top={offer.top === undefined ? undefined : `${offer.top}px`}
		style:bottom={offer.bottom === undefined ? undefined : `${offer.bottom}px`}
		style:width="min({OFFER_W}px, calc(100vw - 1rem))"
	>
		<p class="truncate text-sm text-zinc-400" title={calc.x.label}>{calc.x.label}</p>
		<div class="mt-2 flex gap-2">
			<button
				type="button"
				class="flex-1 rounded-md bg-amber-500 px-3 py-2 font-semibold whitespace-nowrap text-zinc-950 tabular-nums hover:bg-amber-400"
				onclick={paste}
			>
				Pegar {euros(calc.x.cents)}
			</button>
			<button
				type="button"
				class="rounded-md bg-zinc-800 px-3 py-2 hover:bg-zinc-700"
				onclick={typeByHand}>Escribir</button
			>
		</div>
	</div>
{/if}

{#each strokes as stroke (stroke.id)}
	{#each stroke.rects as r, i (i)}
		<span
			aria-hidden="true"
			class="stroke pointer-events-none fixed z-10 rounded-[2px]"
			style:left="{r.left}px"
			style:top="{r.top}px"
			style:width="{r.width}px"
			style:height="{r.height}px"
			style:animation-delay="{i * 80}ms"
		></span>
	{/each}
{/each}

{#if bubble}
	{#key bubble.id}
		<p
			data-calc-ui
			role="status"
			class="bubble pointer-events-none fixed z-40 -translate-x-1/2 rounded-full bg-amber-500 px-3 py-1 text-sm font-semibold whitespace-nowrap text-zinc-950 shadow-md"
			style:left="{bubble.x}px"
			style:top="{bubble.y - 44}px"
		>
			{bubble.text}
		</p>
	{/key}
{/if}

<style>
	/*
	 * The highlighter: a thick, translucent underline below the digits, the same in the stroke drawn
	 * and in the mark that stays (a CSS highlight only takes colour, background and text-decoration).
	 */
	:global(::highlight(calc-marker)) {
		text-decoration: underline 0.32em color-mix(in srgb, var(--color-amber-500) 55%, transparent);
		text-decoration-skip-ink: none;
	}
	.stroke {
		background-color: color-mix(in srgb, var(--color-amber-500) 55%, transparent);
		transform-origin: left center;
		transform: scaleX(0);
		animation: draw 0.3s cubic-bezier(0.3, 0.6, 0.4, 1) forwards;
	}
	@keyframes draw {
		to {
			transform: scaleX(1);
		}
	}
	.bubble {
		animation: rise 1.1s ease-out forwards;
	}
	@keyframes rise {
		70% {
			opacity: 1;
		}
		to {
			opacity: 0;
			transform: translate(-50%, -16px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bubble {
			animation: none;
		}
	}
</style>
