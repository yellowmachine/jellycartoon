<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import ConIa from '#lib/components/ConIa.svelte';
	import { aiReady } from '#lib/ai-state.ts';
	import BarsBlock from '#lib/components/BarsBlock.svelte';
	import { tick, untrack, type Snippet } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import Caracol from '#lib/components/Caracol.svelte';
	import ChatRecipeCard from '#lib/components/ChatRecipeCard.svelte';
	import EncargosCard from '#lib/components/EncargosCard.svelte';
	import CambioEncargoCard from '#lib/components/CambioEncargoCard.svelte';
	import ViajeCard from '#lib/components/ViajeCard.svelte';
	import PausaEnchufeCard from '#lib/components/PausaEnchufeCard.svelte';
	import DeseoCard from '#lib/components/DeseoCard.svelte';
	import SaltarHorarioCard from '#lib/components/SaltarHorarioCard.svelte';
	import OrdenCard from '#lib/components/OrdenCard.svelte';
	import FuenteCard from '#lib/components/FuenteCard.svelte';
	import PizcaCode from '#lib/components/PizcaCode.svelte';
	import ShoppingCard from '#lib/components/ShoppingCard.svelte';
	import { firstRead, MAX_CHAT_QUESTION, modelLabel, type ChatMessage } from '#lib/chat.ts';

	/**
	 * «Preguntar» (#470): a chat with the family's AI, each person their own. Its answers bring cards
	 * (things to buy, a recipe) that do something only when tapped. Its page and the side panel
	 * beside any page (#504) show this same chat: every form goes to /preguntar's actions, and what
	 * they answer updates it here, so the page around it stays where it is. `path`, in the panel: the
	 * page it is beside, for the AI to know which section the question is about; and where a page the
	 * AI opens shows, by itself, in the main part (#504 phase 3; «Atrás» goes back). `over`, in the
	 * phone's sheet, which covers that page: nothing opens by itself, the card takes there, and for the
	 * page already under it, `over` closes the sheet.
	 */
	let {
		messages: initial,
		toBuy: initialToBuy,
		path = null,
		compact = false,
		over,
		heading,
		models
	}: {
		messages: ChatMessage[];
		toBuy: string[];
		path?: string | null;
		/** The panel: smaller, and its examples shorter. */
		compact?: boolean;
		/** The phone's sheet, over the page: closes it. */
		over?: () => void;
		/** Before «Empezar de nuevo»: the page's title, or the panel's buttons. */
		heading?: Snippet;
		/** Who answers, said small under the box: «Haiku 5.5 · sube a Sonnet 5.5 si hace falta». */
		models?: { start: string; up: string | null };
	} = $props();

	// Its own copies, changed by what the actions answer.
	let messages = $derived(initial);
	let toBuy = $derived(initialToBuy);

	let question = $state('');
	/** What was just sent, shown while the AI answers. */
	let pending = $state<string | null>(null);
	/** What it is doing while it answers (chat-progress.ts). */
	let doing = $state<string | null>(null);
	/** The question being answered, by its id: to stop it («Parar»). */
	let asking = $state<string | null>(null);
	let stopping = $state(false);

	/**
	 * Each step in more detail, a moment (#711): a small card that goes after `NOTE_MS`, at most
	 * `NOTES` at once. Steps of the same (ProtonDB, ProtonDB…) are one card that grows.
	 */
	const NOTE_MS = 2_000;
	const NOTES = 3;
	let notes = $state<{ id: number; what: string; text: string }[]>([]);
	let noteId = 0;
	const noteTimers = new Map<number, ReturnType<typeof setTimeout>>();
	const forget = (id: number) => {
		clearTimeout(noteTimers.get(id));
		noteTimers.delete(id);
		notes = notes.filter((n) => n.id !== id);
	};
	const keep = (id: number) => {
		clearTimeout(noteTimers.get(id));
		noteTimers.set(
			id,
			setTimeout(() => forget(id), NOTE_MS)
		);
	};
	function note(what: string, text: string) {
		const lastNote = notes.at(-1);
		if (lastNote?.what === what) {
			const grown = lastNote.text.includes(text) ? lastNote.text : `${lastNote.text} · ${text}`;
			// The latest, if it grows too long.
			lastNote.text = grown.length > 160 ? `…${grown.slice(-158)}` : grown;
			keep(lastNote.id);
			return;
		}
		const id = ++noteId;
		notes.push({ id, what, text });
		keep(id);
		while (notes.length > NOTES) forget(notes[0]!.id);
	}
	function clearNotes() {
		for (const t of noteTimers.values()) clearTimeout(t);
		noteTimers.clear();
		notes = [];
	}

	/** «Parar»: the server stops what it was doing; the question stays, marked «cancelada». */
	async function stop() {
		if (!asking || stopping) return;
		stopping = true;
		doing = 'Parando…';
		await fetch(`/api/preguntar/progreso?id=${asking}`, { method: 'POST' }).catch(() => {});
	}
	let problem = $state<string | null>(null);
	let confirmClear = $state(false);
	let bottom: HTMLElement | undefined = $state();
	let input: HTMLTextAreaElement | undefined = $state();

	/**
	 * Asked for them, as if written (#711): once a source is added from its card, the question it
	 * was for goes on by itself, said in the chat. Not while another is being answered.
	 */
	async function goOn(text: string, deeper = false) {
		if (pending || !input?.form) return;
		question = text;
		more = deeper;
		await tick();
		input.form.requestSubmit();
	}
	/** «Pensar más»: the next question goes with the more able model. */
	let more = $state(false);

	const toBottom = async () => {
		await tick();
		bottom?.scrollIntoView({ block: 'end' });
	};

	/** The question just answered, by its id: shown with its answer once it comes. */
	let answered: number | null = null;
	let header: HTMLElement | undefined = $state();

	/**
	 * The answer come: the question and its answer, as the forms (show-form.ts). Both fit: down to
	 * the end, as while it thought. Too long: the question at the top, under the header (the
	 * page's, or the panel's own), and the answer read downwards from there.
	 */
	async function showAnswer(questionId: number) {
		await toBottom();
		const asked = root?.querySelector<HTMLElement>(`[data-mensaje="${questionId}"]`);
		if (!asked) return;
		const above = compact
			? (header?.offsetHeight ?? 0)
			: parseFloat(getComputedStyle(asked).getPropertyValue('--header-h')) || 0;
		const limit = compact ? (header?.getBoundingClientRect().bottom ?? 0) : above;
		if (asked.getBoundingClientRect().top >= limit) return;
		asked.style.scrollMarginTop = `${above + 8}px`;
		asked.scrollIntoView({ block: 'start' });
	}

	// On opening, and each question sent: down to the end. Its answer come: showAnswer.
	$effect(() => {
		const waiting = pending;
		untrack(() => {
			if (!waiting && answered !== null) {
				const id = answered;
				answered = null;
				void showAnswer(id);
			} else void toBottom();
		});
	});
	let root: HTMLElement | undefined = $state();

	/**
	 * What the AI no longer reads (over 2 hours, or before its last 20): dimmed above a line. The
	 * clock moves it every minute, and each question sent.
	 */
	let now = $state(Date.now());
	$effect(() => {
		const id = setInterval(() => (now = Date.now()), 60_000);
		return () => clearInterval(id);
	});
	const cut = $derived(firstRead(messages, now));

	const time = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
	/** What an answer cost, small: «0,0042 $» (cents are too coarse for one answer). */
	const dollars = (n: number) =>
		`${n.toLocaleString('es-ES', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} $`;

	const EXAMPLES = [
		'Quiero empezar con repostería: tengo horno y una bandeja de cristal. ¿Qué compro?',
		'¿Qué ceno hoy con lo que suele haber en casa?',
		'Hazme la receta de unas lentejas para cuatro'
	];

	/** A card changed by its action: its message, with that card as it is now. */
	function setCard(
		messageId: number,
		index: number,
		change: (card: ChatMessage['cards'][number]) => ChatMessage['cards'][number]
	) {
		messages = messages.map((m) =>
			m.id === messageId ? { ...m, cards: m.cards.map((c, i) => (i === index ? change(c) : c)) } : m
		);
	}
</script>

<!-- In the panel, as tall as it: its title at the top and the box to write in at its foot, as in any chat. -->
<div bind:this={root} class={['flex flex-col', compact && 'flex-1']}>
	<header
		bind:this={header}
		class={[
			'flex flex-wrap items-center gap-2',
			heading ? 'justify-between' : 'justify-end',
			// In the panel, always at the top: the conversation scrolls under it.
			compact ? 'sticky top-0 z-10 mb-2 bg-zinc-950 pt-4 pb-2' : heading ? 'mb-4' : 'mb-2'
		]}
	>
		{@render heading?.()}
		{#if messages.length}
			{#if confirmClear}
				<form
					method="post"
					action="/preguntar?/clear"
					class="flex items-center gap-2"
					use:enhance={() => {
						confirmClear = false;
						return ({ result }) => {
							if (result.type === 'success') messages = [];
						};
					}}
				>
					<span class="text-sm text-zinc-400">¿Borrar toda la conversación?</span>
					<button class="rounded-md bg-red-600 px-3 py-1 text-sm text-claro hover:bg-red-500"
						>Borrar</button
					>
					<button
						type="button"
						class="rounded-md px-3 py-1 text-sm text-zinc-400 hover:bg-zinc-800"
						onclick={() => (confirmClear = false)}>No</button
					>
				</form>
			{:else}
				<button
					class="rounded-md px-3 py-1 text-sm text-zinc-500 hover:bg-zinc-800 hover:text-white"
					onclick={() => (confirmClear = true)}>Empezar de nuevo</button
				>
			{/if}
		{/if}
	</header>

	{#if !aiReady(page.data.ai)}
		<ConIa para="preguntar" />
	{:else}
		{#if !messages.length && !pending}
			<div class="mb-6 text-zinc-400">
				<p class={compact ? 'text-sm' : ''}>
					Pregunta lo que quieras. Si hace falta comprar algo o hay una receta, te la preparo para
					que la añadas a la lista o la guardes con un toque. Lo que hablamos solo lo ves tú y se
					borra a los 30 días; lo que guardes (la lista, las recetas, los informes) se queda.
				</p>
				<div class="mt-4 flex flex-col gap-2">
					{#each EXAMPLES as example (example)}
						<button
							class="rounded-lg border border-zinc-800 px-3 py-2 text-left text-sm text-zinc-300 hover:bg-zinc-900"
							onclick={() => {
								question = example;
								input?.focus();
							}}>{example}</button
						>
					{/each}
				</div>
			</div>
		{/if}

		<ol class={['flex flex-col gap-4', compact && 'text-sm']}>
			{#each messages as m, n (m.id)}
				{#if n === cut && n > 0}
					<li role="separator" class="flex items-center gap-2 text-xs text-zinc-500">
						<span class="h-px flex-1 bg-zinc-800"></span>
						Lo de arriba ya no lo tiene en cuenta la IA
						<span class="h-px flex-1 bg-zinc-800"></span>
					</li>
				{/if}
				<li
					data-mensaje={m.id}
					class={[m.role === 'user' && 'flex justify-end', n < cut && 'opacity-50']}
				>
					{#if m.role === 'user'}
						<div
							class="max-w-[85%] rounded-2xl rounded-br-sm bg-amber-500/15 px-3 py-2 whitespace-pre-line text-zinc-100"
							title={time.format(new Date(m.createdAt))}
						>
							{m.text}
							{#if m.cards.some((c) => c.kind === 'cancelada')}
								<span class="mt-1 block text-xs text-zinc-500">(cancelada)</span>
							{/if}
						</div>
					{:else}
						<div class="min-w-0">
							{#if m.text}<p class="whitespace-pre-line text-zinc-200">{m.text}</p>{/if}
							{#each m.cards as card, i (i)}
								{#if card.kind === 'compra'}
									<ShoppingCard
										items={card.items}
										added={card.added}
										{toBuy}
										action="/preguntar?/add"
										refresh={false}
										onadded={(data) => {
											const added = Array.isArray(data?.added) ? data.added.map(String) : [];
											setCard(m.id, i, (c) =>
												c.kind === 'compra'
													? { ...c, added: [...new Set([...(c.added ?? []), ...added])] }
													: c
											);
											toBuy = [...new Set([...toBuy, ...added])];
											// The page beside it read again, without moving: the shopping list shows them.
											void refreshAll();
										}}
									>
										<input type="hidden" name="message" value={m.id} />
										<input type="hidden" name="card" value={i} />
									</ShoppingCard>
								{:else if card.kind === 'pagina'}
									<a
										href={card.href}
										onclick={(e) => {
											if (!over || path !== card.href) return;
											e.preventDefault();
											over();
										}}
										class="mt-2 flex items-center justify-between gap-2 rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 py-2 text-zinc-200 hover:border-amber-500/60 hover:bg-zinc-900"
									>
										<span class="min-w-0 truncate">{card.label}</span>
										<span class="shrink-0 text-sm text-amber-400"
											>{path === card.href && !over ? 'Abierta al lado' : 'Ver →'}</span
										>
									</a>
								{:else if card.kind === 'bloque'}
									<BarsBlock block={card.block} />
								{:else if card.kind === 'informe'}
									<a
										href="/preguntar/informes/{card.id}"
										class="mt-2 flex items-center justify-between gap-2 rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 py-2 text-zinc-200 hover:border-amber-500/60 hover:bg-zinc-900"
									>
										<span class="min-w-0">
											<span class="block truncate">📄 {card.title}</span>
											<span class="block text-xs text-zinc-500">Guardado en Informes</span>
										</span>
										<span class="shrink-0 text-sm text-amber-400">Abrir →</span>
									</a>
								{:else if card.kind === 'encargos'}
									<EncargosCard
										{card}
										message={m.id}
										index={i}
										onsaved={(saved) => setCard(m.id, i, () => saved)}
									/>
								{:else if card.kind === 'cambio-encargo'}
									<CambioEncargoCard
										{card}
										message={m.id}
										index={i}
										ondone={(done) => setCard(m.id, i, () => done)}
									/>
								{:else if card.kind === 'viaje'}
									<ViajeCard
										{card}
										message={m.id}
										index={i}
										ondone={(done) => setCard(m.id, i, () => done)}
									/>
								{:else if card.kind === 'pausa-enchufe'}
									<PausaEnchufeCard
										{card}
										message={m.id}
										index={i}
										ondone={(done) => setCard(m.id, i, () => done)}
									/>
								{:else if card.kind === 'busqueda'}
									<!-- What left Seilide, as it was asked, and where the answer came from. -->
									<div
										class="mt-2 rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 py-2 text-sm text-zinc-300"
									>
										<p class="break-words">🔎 Buscado en internet: «{card.query}»</p>
										{#if card.sources.length}
											<ul class="mt-1 flex flex-col gap-1">
												{#each card.sources as s (s.url)}
													<li class="min-w-0">
														<a
															href={s.url}
															target="_blank"
															rel="noopener noreferrer"
															class="block truncate text-amber-400 hover:underline"
															>{s.title}
															<span class="text-zinc-500">· {new URL(s.url).hostname}</span></a
														>
													</li>
												{/each}
											</ul>
										{:else}
											<p class="mt-1 text-zinc-500">Sin fuentes: tómalo con cautela.</p>
										{/if}
									</div>
								{:else if card.kind === 'deseo'}
									<DeseoCard
										{card}
										message={m.id}
										index={i}
										ondone={(done) => setCard(m.id, i, () => done)}
									/>
								{:else if card.kind === 'saltar-horario'}
									<SaltarHorarioCard
										{card}
										message={m.id}
										index={i}
										ondone={(done) => setCard(m.id, i, () => done)}
									/>
								{:else if card.kind === 'orden'}
									<OrdenCard
										{card}
										message={m.id}
										index={i}
										ondone={(done) => setCard(m.id, i, () => done)}
									/>
								{:else if card.kind === 'consultas'}
									{#if card.items.length || card.cost || card.model || card.web}
										<p class="mt-1 text-xs text-zinc-500">
											{[
												card.items.length ? `Miré: ${card.items.join(' · ')}` : '',
												card.model ? `${card.raised ? 'con ' : ''}${modelLabel(card.model)}` : '',
												card.cost ? dollars(card.cost) : ''
											]
												.filter(Boolean)
												.join(' · ')}
											{#if card.more && m.id === messages.at(-1)?.id && !pending}
												·
												<button
													type="button"
													class="text-amber-400/80 hover:underline"
													title="Lo pregunta otra vez a un modelo más capaz"
													onclick={() => goOn('Piénsalo mejor, con más cuidado.', true)}
													>Pensar más</button
												>
											{/if}
											{#if card.web && m.id === messages.at(-1)?.id && !pending}
												·
												<button
													type="button"
													class="text-amber-400/80 hover:underline"
													title="Lo contestado sale de vuestras fuentes: lo busca también en internet"
													onclick={() =>
														goOn(
															'Búscalo también en internet, por si hay algo más o más reciente.'
														)}>Buscar en la web</button
												>
											{/if}
										</p>
									{/if}
									{#each card.code ?? [] as code, n (n)}<PizcaCode {code} />{/each}
								{:else if card.kind === 'fuente'}
									<FuenteCard
										{card}
										message={m.id}
										index={i}
										ondone={(done) => {
											setCard(m.id, i, () => done);
											void goOn(
												`He añadido «${done.def.label ?? done.def.name}»: sigue con lo que te pedí.`
											);
										}}
									/>
								{:else if card.kind === 'receta'}
									<!-- A plan (`cita`) is only made in Mensajes' panel (#555). -->
									<ChatRecipeCard
										{card}
										message={m.id}
										index={i}
										onsaved={(savedId) =>
											setCard(m.id, i, (c) => (c.kind === 'receta' ? { ...c, savedId } : c))}
									/>
								{/if}
							{/each}
						</div>
					{/if}
				</li>
			{/each}
			{#if messages.length && cut === messages.length}
				<li role="separator" class="flex items-center gap-2 text-xs text-zinc-500">
					<span class="h-px flex-1 bg-zinc-800"></span>
					La IA empieza de cero: lo de arriba es solo para ti
					<span class="h-px flex-1 bg-zinc-800"></span>
				</li>
			{/if}
			{#if pending}
				<li class="flex justify-end">
					<div
						class="max-w-[85%] rounded-2xl rounded-br-sm bg-amber-500/15 px-3 py-2 whitespace-pre-line text-zinc-100"
					>
						{pending}
					</div>
				</li>
				<li class="flex items-center gap-2 text-sm text-zinc-500">
					<Caracol modo="reptar" class="w-10 text-emerald-500" />
					{doing ?? 'Pensando…'}
				</li>
				<!-- Each step a moment, in more detail: the line above says it to a screen reader. -->
				<li aria-hidden="true" class="flex min-h-0 flex-col items-start gap-1 pl-12">
					{#each notes as n (n.id)}
						<div
							in:fly={{ y: 6, duration: 150 }}
							out:fade={{ duration: 250 }}
							class="max-w-full truncate rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-1 text-xs text-zinc-400"
						>
							<span class="font-medium text-zinc-300">{n.what}</span> · {n.text}
						</div>
					{/each}
				</li>
			{/if}
		</ol>

		{#if problem}
			<p class="mt-4 text-sm text-red-400">{problem}</p>
		{/if}

		<form
			method="post"
			action="/preguntar?/ask"
			class={[
				'sticky bottom-0 flex items-end gap-2 bg-zinc-950 py-3',
				compact ? 'mt-auto pt-6' : 'mt-6'
			]}
			use:enhance={({ formData, cancel }) => {
				const said = String(formData.get('question') ?? '').trim();
				if (!said || pending) return cancel();
				pending = said;
				more = false;
				// What it is doing meanwhile (#711), live: «Leyendo Deseos…», «Consultando ProtonDB…».
				const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
				formData.set('progress', id);
				doing = null;
				asking = id;
				stopping = false;
				clearNotes();
				const live = new EventSource(`/api/preguntar/progreso?id=${id}`);
				live.onmessage = (e) => {
					if (stopping) return;
					const got = JSON.parse(e.data) as {
						line: string;
						detail?: { what: string; text: string };
					};
					doing = got.line;
					if (got.detail) note(got.detail.what, got.detail.text);
				};
				problem = null;
				question = '';
				// Not update(): from another page it would take there (Kit 3).
				return async ({ result }) => {
					live.close();
					doing = null;
					pending = null;
					asking = null;
					stopping = false;
					clearNotes();
					now = Date.now();
					if (result.type === 'success' && Array.isArray(result.data?.messages)) {
						const added = result.data.messages as ChatMessage[];
						answered = added.find((m) => m.role === 'user')?.id ?? null;
						// Read again meanwhile (the sheet closed and opened), they may be here already.
						messages = [...messages.filter((m) => !added.some((a) => a.id === m.id)), ...added];
						// In the panel, the page it opened shows beside it (the last, if several).
						const opened = added.flatMap((m) => m.cards).findLast((c) => c.kind === 'pagina');
						if (path && !over && opened?.kind === 'pagina') void goto(opened.href);
						return;
					}
					question = said;
					problem =
						result.type === 'failure' && typeof result.data?.message === 'string'
							? result.data.message
							: 'No se pudo preguntar. Prueba otra vez.';
				};
			}}
		>
			{#if path}<input type="hidden" name="path" value={path} />{/if}
			{#if more}<input type="hidden" name="mas" value="1" />{/if}
			<textarea
				bind:this={input}
				bind:value={question}
				name="question"
				rows="2"
				maxlength={MAX_CHAT_QUESTION}
				placeholder="Escribe tu pregunta…"
				class="min-w-0 flex-1 resize-none rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
				onkeydown={(e) => {
					// Enter sends on a computer; on a phone's keyboard it is a new line.
					if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) {
						e.preventDefault();
						e.currentTarget.form?.requestSubmit();
					}
				}}></textarea>
			{#if pending}
				<button
					type="button"
					onclick={stop}
					disabled={stopping || !asking}
					class="rounded-lg border border-zinc-600 px-4 py-2 font-semibold text-zinc-200 hover:border-red-400 hover:text-red-300 disabled:opacity-40"
					>{stopping ? 'Parando…' : 'Parar'}</button
				>
			{:else}
				<button
					class="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
					disabled={!question.trim()}>Enviar</button
				>
			{/if}
		</form>
		{#if models}
			<!-- Who answers, discreetly: the quick one, and the one it goes up to. -->
			<p class="-mt-2 pb-2 text-xs text-zinc-600">
				{models.start}{models.up ? ` · sube a ${models.up} si hace falta` : ''}
			</p>
		{/if}
	{/if}
	<div bind:this={bottom}></div>
</div>
