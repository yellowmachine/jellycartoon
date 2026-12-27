<script lang="ts">
	import { onDestroy } from 'svelte';
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import { aiReady } from '#lib/ai-state.ts';
	import ConIa from '#lib/components/ConIa.svelte';
	import {
		EXPENSE_CATEGORIES,
		euros,
		lineKey,
		monthOf,
		ownTagOf,
		type Expense
	} from 'comun/expenses.ts';
	import ExpenseTabs from '#lib/components/ExpenseTabs.svelte';
	import {
		measureText,
		perText,
		pricePer,
		cleanKind,
		kindPrices,
		type Base,
		type PricedLine
	} from '#lib/measures.ts';
	import type { PageProps } from './$types';

	/**
	 * Gastos → Búsqueda: by words, dates, amounts, a category and an own tag (#459); each one, corrected in its
	 * month. By a tag, or the amounts «Por línea», what counts is only the lines found (`data.hits`).
	 * Those lines, or else those with the words, with their price by litre or kilo and by shop, to
	 * compare (each product's measure, read by the AI or written here).
	 */
	let { data }: PageProps = $props();

	let open = $state<number | null>(null);

	// The filters as written, before «Buscar», for «Descargar hoja».
	let q = $derived(data.text);
	let from = $derived(data.from ?? '');
	let to = $derived(data.to ?? '');
	let tagId = $derived(data.tag ? String(data.tag.id) : '');
	let category = $derived(data.category ?? '');
	/** In euros, as the number boxes bind them; empty (null), no bound. */
	const inEuros = (cents: number | null) => (cents === null ? null : cents / 100);
	let min = $derived<number | null>(inEuros(data.min));
	let max = $derived<number | null>(inEuros(data.max));
	let byLine = $derived(data.byLine);
	/** The same search as a spreadsheet: every one, and with no filter, the whole history. */
	const sheet = $derived(
		`/gastos/busqueda/hoja?${new URLSearchParams(
			Object.entries({
				q: q.trim(),
				desde: from,
				hasta: to,
				categoria: category,
				minimo: String(min ?? ''),
				maximo: String(max ?? ''),
				porlinea: byLine ? '1' : '',
				etiqueta: tagId
			}).filter(([, v]) => v)
		)}`
	);
	const total = $derived(data.expenses.reduce((sum, e) => sum + e.total, 0));
	/** Each expense's lines that count (of the tag, in the range by line), by its id. */
	const tagged = $derived(
		new Map(data.expenses.map((e) => [e.id, (data.hits?.[e.id] ?? []).map((i) => e.lines[i]!)]))
	);
	const hit = (e: Expense, i: number) => data.hits?.[e.id]?.includes(i) ?? false;
	const taggedLines = $derived([...tagged.values()].flat());
	const taggedTotal = $derived(taggedLines.reduce((sum, l) => sum + l.amount, 0));

	/** The lines priced by litre or kilo, if their product has a measure. */
	const isPriced = (e: Expense, i: number) => data.priced[e.id]?.includes(i) ?? false;
	const priceOf = (line: Expense['lines'][number]) =>
		pricePer(line, data.measures[lineKey(line.text)]);
	/** What a line is, for comparing like with like: its kind, or (none yet) the product itself. */
	const kindOf = (line: Expense['lines'][number]) => {
		const key = lineKey(line.text);
		return data.measures[key]?.kind ?? cleanKind(key) ?? key;
	};
	const pricedLines = $derived(
		data.expenses.flatMap((e) =>
			(data.priced[e.id] ?? []).flatMap((i): PricedLine[] => {
				const line = e.lines[i]!;
				const p = priceOf(line);
				return p
					? [{ kind: kindOf(line), store: e.store, date: e.date, amount: line.amount, ...p }]
					: [];
			})
		)
	);
	const pricedCount = $derived(Object.values(data.priced).flat().length);
	const byKind = $derived(kindPrices(pricedLines));
	const BASES: Record<Base, string> = { l: 'por litro', kg: 'por kilo' };
	const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

	// While the AI reads the measures, the page asked again now and then.
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		clearTimeout(timer);
		if (data.measuring) timer = setTimeout(() => refreshAll(), 5_000);
	});
	onDestroy(() => clearTimeout(timer));

	// The form's action keeps the search (`?q=…&/measure`): with only `?/measure`, the page
	// would come back empty.
	/** The product whose measure is being written (its lineKey), and why saving it failed. */
	let editing = $state<string | null>(null);
	let problem = $state<string | null>(null);
	const saved =
		() =>
		async ({
			result,
			update
		}: {
			result: { type: string; data?: Record<string, unknown> };
			update: (o?: { reset?: boolean }) => Promise<void>;
		}) => {
			if (result.type === 'failure') problem = String(result.data?.message ?? 'No se pudo guardar');
			else if (result.type === 'success') {
				problem = null;
				editing = null;
			}
			await update({ reset: false });
		};

	const dayText = (day: string) =>
		new Date(`${day}T12:00:00Z`).toLocaleDateString('es-ES', {
			day: 'numeric',
			month: 'short',
			year: 'numeric',
			timeZone: 'UTC'
		});

	const SOURCES: Record<Expense['source'], string> = {
		ticket: '📷',
		factura: '📄',
		voz: '🎙',
		mano: '✍',
		fijo: '🔁',
		banco: '💳'
	};

	const field =
		'rounded-md border-zinc-700 bg-zinc-950 py-1.5 text-sm focus:border-amber-500 focus:ring-amber-500';
	const button = 'rounded-md px-3 py-1.5 text-sm';
</script>

<svelte:head>
	<title>Búsqueda · Dinero · Seilide</title>
</svelte:head>

{#snippet measureForm(line: Expense['lines'][number])}
	{@const m = data.measures[lineKey(line.text)]}
	<form
		method="post"
		action="{page.url.search ? `${page.url.search}&` : '?'}/measure"
		class="mt-1 mb-2 flex flex-wrap items-end gap-3 rounded-md bg-zinc-950 p-2 text-sm"
		use:enhance={saved}
	>
		<input type="hidden" name="text" value={line.text} />
		<label class="flex items-center gap-2 self-center">
			<input type="checkbox" name="byWeight" checked={m?.byWeight ?? false} />
			Al peso (la cantidad son kg)
		</label>
		<label class="flex flex-col gap-1">
			<span class="text-xs text-zinc-400">Qué es</span>
			<input
				class="{field} w-36"
				name="kind"
				maxlength="40"
				placeholder="cerveza, arroz…"
				value={m?.kind ?? ''}
			/>
		</label>
		<label class="flex flex-col gap-1">
			<span class="text-xs text-zinc-400">Unidades en cada una</span>
			<input class="{field} w-20" name="units" inputmode="numeric" value={m?.units ?? 1} />
		</label>
		<label class="flex flex-col gap-1">
			<span class="text-xs text-zinc-400">Tamaño de cada unidad</span>
			<input
				class="{field} w-24"
				name="size"
				inputmode="decimal"
				data-no-money
				placeholder="Sin medida"
				value={m?.size ?? ''}
			/>
		</label>
		<select name="unit" class={field} value={m?.unit ?? 'ml'} aria-label="Medida">
			<option value="ml">ml</option>
			<option value="g">g</option>
		</select>
		<button class="{button} bg-amber-600 font-semibold text-zinc-950 hover:bg-amber-500"
			>Guardar</button
		>
		<button
			type="button"
			class="{button} bg-zinc-800 hover:bg-zinc-700"
			onclick={() => (editing = null)}>Cancelar</button
		>
		{#if problem}<span class="w-full text-red-300">{problem}</span>{/if}
		<span class="w-full text-xs text-zinc-500"
			>Un pack de 6 latas de 33 cl: 6 unidades de 330 ml. Para este producto en todos los tickets.</span
		>
	</form>
{/snippet}

<div class="mx-auto max-w-3xl">
	<h1 class="mb-3 text-2xl font-bold">Dinero</h1>
	<ExpenseTabs current="busqueda" />

	<form method="get" class="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
		<label class="col-span-2 flex flex-col gap-1 text-xs text-zinc-400">
			Texto
			<input
				type="search"
				name="q"
				bind:value={q}
				placeholder="Tienda o algo comprado: «tuio», «leche»…"
				class={field}
			/>
		</label>
		<label class="flex flex-col gap-1 text-xs text-zinc-400">
			Desde
			<input type="date" name="desde" bind:value={from} class={field} />
		</label>
		<label class="flex flex-col gap-1 text-xs text-zinc-400">
			Hasta
			<input type="date" name="hasta" bind:value={to} class={field} />
		</label>
		<label class="flex flex-col gap-1 text-xs text-zinc-400">
			Mínimo €
			<input
				type="number"
				name="minimo"
				bind:value={min}
				min="0"
				step="0.01"
				inputmode="decimal"
				placeholder="0"
				class={field}
			/>
		</label>
		<label class="flex flex-col gap-1 text-xs text-zinc-400">
			Máximo €
			<input
				type="number"
				name="maximo"
				bind:value={max}
				min="0"
				step="0.01"
				inputmode="decimal"
				placeholder="Sin límite"
				class={field}
			/>
		</label>
		<label class="col-span-2 flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-1">
			Categoría
			<select name="categoria" bind:value={category} class={field}>
				<option value="">Todas</option>
				{#each EXPENSE_CATEGORIES as c (c)}
					<option value={c}>{c}</option>
				{/each}
			</select>
		</label>
		{#if data.own.tags.length}
			<label class="col-span-2 flex flex-col gap-1 text-xs text-zinc-400 sm:col-span-1">
				Etiqueta propia
				<select name="etiqueta" bind:value={tagId} class={field}>
					<option value="">Todas</option>
					{#each data.own.tags as tag (tag.id)}
						<option value={String(tag.id)}>{tag.name}</option>
					{/each}
				</select>
			</label>
		{/if}
		<button
			class="{button} col-span-2 self-end bg-amber-600 font-semibold text-zinc-950 hover:bg-amber-500 sm:col-span-1"
			>Buscar</button
		>
		<div class="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-full">
			<label
				class="flex items-center gap-2 text-sm text-zinc-300"
				title="Mínimo y máximo, el precio de una línea del ticket en vez del total"
			>
				<input
					type="checkbox"
					name="porlinea"
					value="1"
					bind:checked={byLine}
					class="rounded border-zinc-700 bg-zinc-950 text-amber-600 focus:ring-amber-500"
				/>
				Importe por línea del ticket
			</label>
			<!-- Straight to the file, without drawing a whole year here first. -->
			<a
				href={sheet}
				download
				data-sveltekit-reload
				class="{button} text-center text-zinc-300 ring-1 ring-zinc-700 hover:bg-zinc-800"
				title="Hoja de cálculo (.ods) con todo lo que encuentren estos filtros; sin ninguno, todo"
				>⬇ Descargar hoja</a
			>
		</div>
	</form>

	{#if data.asked}
		<p class="mb-2 text-sm text-zinc-400">
			{#if data.hits && data.expenses.length}
				{#if data.tag}<span class="rounded bg-amber-900/60 px-1.5 text-amber-200"
						>{data.tag.name}</span
					>:{/if}
				<span class="font-semibold text-white tabular-nums">{euros(taggedTotal)}</span>
				en {taggedLines.length}
				{taggedLines.length === 1 ? 'línea' : 'líneas'} de {data.expenses.length}
				{data.expenses.length === 1 ? 'gasto' : 'gastos'}
				{#if data.limit !== null && data.expenses.length === data.limit}
					· solo los {data.limit} más recientes: afina la búsqueda para ver los demás{/if}
			{:else if data.expenses.length}
				{data.expenses.length}
				{data.expenses.length === 1 ? 'gasto' : 'gastos'}:
				<span class="font-semibold text-white tabular-nums">{euros(total)}</span>
				{#if data.limit !== null && data.expenses.length === data.limit}
					· solo los {data.limit} más recientes: afina la búsqueda para ver los demás{/if}
			{:else}
				Ningún gasto con eso.
			{/if}
		</p>

		{#if pricedCount}
			<section class="mb-4 rounded-md bg-zinc-900 p-3 text-sm">
				{#each byKind as { kind, base, shops: rows } (`${kind}-${base}`)}
					<h2 class="mb-1 font-semibold text-zinc-200">
						{capital(kind)}
						<span class="font-normal text-zinc-400">· {BASES[base]}, por tienda</span>
					</h2>
					<table class="mb-3 w-full table-fixed text-left tabular-nums">
						<thead class="text-xs text-zinc-500">
							<tr>
								<th class="w-2/5 font-normal">Tienda</th>
								<th class="text-right font-normal">Media</th>
								<th class="hidden text-right font-normal sm:table-cell">Más barato</th>
								<th class="text-right font-normal">La última</th>
							</tr>
						</thead>
						<tbody>
							{#each rows as r (r.store)}
								<tr>
									<td class="truncate pr-2"
										>{r.store}
										<span class="text-xs text-zinc-500"
											>· {r.count} {r.count === 1 ? 'vez' : 'veces'}</span
										></td
									>
									<td class="text-right font-semibold whitespace-nowrap text-white"
										>{perText({ cents: r.average, base: r.base })}</td
									>
									<td class="hidden text-right whitespace-nowrap sm:table-cell"
										>{perText({ cents: r.cheapest, base: r.base })}</td
									>
									<td class="text-right whitespace-nowrap"
										>{perText({ cents: r.last, base: r.base })}
										<span class="hidden text-xs text-zinc-500 sm:inline"
											>· {dayText(r.lastDate)}</span
										></td
									>
								</tr>
							{/each}
						</tbody>
					</table>
				{/each}
				{#if data.measuring}
					<p class="text-zinc-400">Leyendo cuánto mide cada producto…</p>
				{:else if !aiReady(page.data.ai) && pricedCount > pricedLines.length}
					<ConIa para="leer cuánto mide cada producto" />
				{:else if data.measureProblem}
					<p class="text-red-300">No se han podido leer las medidas: {data.measureProblem}</p>
				{/if}
				{#if pricedCount > pricedLines.length && !data.measuring}
					<p class="text-zinc-400">
						{pricedCount - pricedLines.length}
						{pricedCount - pricedLines.length === 1 ? 'línea' : 'líneas'} sin medida (el ticket no dice
						cuánto mide): abre su gasto y pónsela con ✎.
					</p>
				{/if}
				<p class="mt-1 text-xs text-zinc-500">
					Precio por litro o por kilo de {data.hits
						? 'las líneas encontradas'
						: 'las líneas con «' + data.text + '»'}, cada tipo de producto aparte (lo dice la IA; se
					corrige con ✎). La media cuenta lo que mide cada compra: un pack grande pesa más que una
					lata.
				</p>
			</section>
		{/if}

		<ul class="mb-10 divide-y divide-zinc-800">
			{#each data.expenses as e (e.id)}
				<li data-calc="{e.store} · {dayText(e.date)}">
					<button
						class="flex w-full items-center gap-3 py-2 text-left hover:bg-zinc-900"
						aria-expanded={open === e.id}
						onclick={() => (open = open === e.id ? null : e.id)}
					>
						<span class="w-24 shrink-0 text-sm text-zinc-400">{dayText(e.date)}</span>
						<span class="min-w-0 flex-1">
							<span class="block truncate">{e.store}</span>
							<span class="block truncate text-xs text-zinc-500"
								>{SOURCES[e.source]}
								{e.category}{e.by ? ` · ${e.by}` : ''}{e.lines.length
									? ` · ${e.lines.length} líneas`
									: ''}</span
							>
						</span>
						{#if data.hits}
							{@const lines = tagged.get(e.id) ?? []}
							<span class="flex shrink-0 flex-col items-end">
								<span class="text-amber-200 tabular-nums"
									>{euros(lines.reduce((sum, l) => sum + l.amount, 0))}</span
								>
								<span class="text-xs text-zinc-500 tabular-nums">de {euros(e.total)}</span>
							</span>
						{:else}
							<span class="shrink-0 tabular-nums">{euros(e.total)}</span>
						{/if}
					</button>
					{#if open === e.id}
						<div class="mb-3 rounded-md bg-zinc-900 p-3 text-sm">
							{#if e.lines.length}
								<ul class="mb-2">
									{#each e.lines as line, i (i)}
										{@const own = ownTagOf(data.own, line.text)}
										<li data-calc={line.text}>
											<div class="flex justify-between gap-3">
												<span
													class="min-w-0 truncate {hit(e, i) ? 'text-amber-200' : 'text-zinc-300'}"
													>{line.text}
													{#if own}<span
															class="rounded bg-amber-900/60 px-1.5 text-xs text-amber-200"
															>{own.name}</span
														>{/if}
													<span class="text-xs text-zinc-500">· {line.tag}</span></span
												>
												<span class="shrink-0 tabular-nums">{euros(line.amount)}</span>
											</div>
											{#if isPriced(e, i)}
												{@const key = lineKey(line.text)}
												{@const m = data.measures[key]}
												{@const p = priceOf(line)}
												<div class="flex justify-between gap-3 text-xs text-zinc-500">
													<span>
														{#if m}
															{m.kind ? `${m.kind} · ` : ''}{measureText(m) ??
																'sin medida'}{line.quantity && line.quantity !== 1
																? ` · cantidad ${String(line.quantity).replace('.', ',')}`
																: ''}{m.byHand ? ' · a mano' : ''}
														{:else}
															midiendo…
														{/if}
														<button
															type="button"
															class="ml-1 text-zinc-400 hover:text-amber-300"
															title="Escribir cuánto mide"
															aria-label="Escribir cuánto mide"
															onclick={() => {
																problem = null;
																editing = editing === key ? null : key;
															}}>✎</button
														>
													</span>
													{#if p}<span class="text-amber-200 tabular-nums">{perText(p)}</span>{/if}
												</div>
												{#if editing === key}{@render measureForm(line)}{/if}
											{/if}
										</li>
									{/each}
								</ul>
							{/if}
							<div class="flex flex-wrap gap-2">
								{#if e.hasReceipt}
									<a
										href="/gastos/ticket/{e.id}"
										target="_blank"
										class="{button} bg-zinc-800 hover:bg-zinc-700"
										>{e.bill ? 'Ver factura' : 'Ver ticket'}</a
									>
								{/if}
								<!-- Corrected or deleted where it is, in its month. -->
								<a
									href="/gastos?mes={monthOf(e.date)}&gasto={e.id}"
									class="{button} bg-zinc-800 hover:bg-zinc-700">Ver en su mes</a
								>
							</div>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="text-sm text-zinc-400">
			Busca por lo que pone en la tienda o en las líneas del ticket, entre dos fechas, entre dos
			importes (ambos incluidos; del ticket entero o de una línea){#if data.own.tags.length}, por
				una etiqueta propia{/if}, o todo a la vez.
		</p>
	{/if}
</div>
