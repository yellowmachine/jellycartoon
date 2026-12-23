<script lang="ts">
	import { showForm } from '#lib/show-form.ts';
	import { onMount, tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import { dayName, WEEKDAYS } from 'comun/agenda.ts';
	import {
		daysText,
		groupDoses,
		markValue,
		MAX_DOSE,
		MAX_NAME,
		MAX_TIMES,
		timesText,
		type Dose,
		type Medication
	} from 'comun/medication.ts';
	import AgendaTabs from '#lib/components/AgendaTabs.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Marked from a notice while the page was in the background: seen on coming back.
	onMount(() => {
		const back = () => {
			if (document.visibilityState === 'visible') void refreshAll();
		};
		document.addEventListener('visibilitychange', back);
		return () => document.removeEventListener('visibilitychange', back);
	});

	/**
	 * Come from a dose's notice (its own or a rule's, medication.ts): that dose marked as it opens,
	 * done here and not by the load, so that neither a prefetch nor the history mark anything; then
	 * taken out of the address, with «Deshacer» for a notice touched only to look.
	 */
	let fromNotice = $state<{
		day: string;
		time: string;
		/** Those marked here: «Deshacer» unmarks only these. */
		ids: number[];
		/** Why not, or that it already was. */
		said: string | null;
	} | null>(null);

	// On the page already (the notice's link only changes its address): each time the address has one.
	$effect(() => {
		const q = page.url.searchParams;
		const day = q.get('dia');
		const time = q.get('hora');
		const ids = q.getAll('id').map(Number).filter(Number.isInteger);
		if (!day || !time || !ids.length) return;
		void markFromNotice(day, time, ids);
	});

	async function markFromNotice(day: string, time: string, ids: number[]) {
		// Out of the address first: coming back, reloading or this effect again do not mark it again.
		const rest = new URLSearchParams(page.url.search);
		for (const k of ['dia', 'hora', 'id']) rest.delete(k);
		await goto(`${page.url.pathname}?${rest}`, { replace: true, reset: false });
		// Today's already marked (by hand, by voice, from another phone): left as they are.
		const known = data.doses.filter(
			(d) => day === data.today && d.time === time && ids.includes(d.medicationId)
		);
		const todo = ids.filter((id) => !known.some((d) => d.medicationId === id && d.takenAt));
		let said: string | null = null;
		if (!todo.length) said = 'Ya estaba marcada.';
		else {
			const query = new URLSearchParams({ dia: day, hora: time });
			for (const id of todo) query.append('id', String(id));
			const res = await fetch(`/api/medicacion/tomada?${query}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{}'
			}).catch(() => null);
			if (!res?.ok)
				said =
					res?.status === 404 ? 'Esa toma ya no está.' : 'No se pudo marcar: prueba con «Tomar».';
		}
		fromNotice = { day, time, ids: said ? [] : todo, said };
		if (!said) await refreshAll();
	}

	const person = (id: string) => data.people.find((p) => p.id === id);

	// ——— Adding one, or changing it ———

	interface Editing {
		id: number | null;
		personId: string;
		name: string;
		dose: string;
		/** Its times, each with how much; '', as `dose`. */
		slots: { time: string; dose: string }[];
		days: number[];
		startDay: string;
		ends: boolean;
		endDay: string;
	}

	let editing = $state<Editing | null>(null);
	let problem = $state<string | null>(null);
	let saving = $state(false);
	let deleting = $state(false);
	let editor = $state<HTMLElement>();

	async function open(e: Editing) {
		editing = e;
		problem = null;
		deleting = false;
		await tick();
		// A new one filled from the top; one changed, its «Guardar» seen (show-form.ts).
		showForm(editor, e.id === null ? 'start' : 'end', 'smooth');
	}

	function fresh() {
		void open({
			id: null,
			personId: data.person ?? data.me ?? data.people[0]?.id ?? '',
			name: '',
			dose: '',
			slots: [{ time: '08:00', dose: '' }],
			days: [],
			startDay: data.today,
			ends: false,
			endDay: data.today
		});
	}

	function change(m: Medication) {
		void open({
			id: m.id,
			personId: m.personId,
			name: m.name,
			dose: m.dose ?? '',
			slots: m.times.map((time, i) => ({ time, dose: m.doses[i] ?? '' })),
			days: [...m.days],
			startDay: m.startDay,
			ends: Boolean(m.endDay),
			endDay: m.endDay ?? data.today
		});
	}

	/** As the server takes it. */
	const asInput = $derived.by(() => {
		const e = editing;
		if (!e) return null;
		return {
			personId: e.personId,
			name: e.name,
			dose: e.dose,
			times: e.slots.map((s) => s.time),
			doses: e.slots.map((s) => s.dose),
			days: e.days,
			startDay: e.startDay,
			endDay: e.ends ? e.endDay : null
		};
	});

	function toggle<T>(list: T[], value: T) {
		const at = list.indexOf(value);
		if (at >= 0) list.splice(at, 1);
		else list.push(value);
	}

	/** Those with something kept from before their consent was asked. */
	const unasked = $derived(
		data.people.filter(
			(p) => !data.consented.includes(p.id) && data.meds.some((m) => m.personId === p.id)
		)
	);

	const href = (id: string | null) => (id ? `?persona=${id}` : '?');

	const field =
		'rounded-md border-zinc-700 bg-zinc-950 py-1.5 text-sm focus:border-amber-500 focus:ring-amber-500';
	const button = 'rounded-md px-3 py-1.5 text-sm disabled:opacity-40';
	const chip = (on: boolean) =>
		[
			'rounded-full border px-3 py-1 text-sm',
			on ? 'border-amber-500 text-amber-300' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'
		].join(' ');
</script>

{#snippet badge(id: string, size = 'h-6 w-6 text-sm')}
	{@const p = person(id)}
	{#if p}
		<span
			title={p.name}
			class="flex shrink-0 items-center justify-center rounded-full {size} {p.color ??
				'bg-zinc-600'}">{p.emoji ?? p.name.slice(0, 1)}</span
		>
	{/if}
{/snippet}

{#snippet consentText(id: string)}
	{id === data.me
		? 'Quiero guardar en Seilide lo que tomo'
		: `Quiero guardar en Seilide lo que toma ${person(id)?.name ?? ''}, y está de acuerdo o puedo decidirlo por esa persona`}
{/snippet}

{#snippet consentNote()}
	Son datos de salud: sirven para avisar de las tomas, y los ven los adultos de la familia. Si usáis
	la IA, le pueden llegar, por ejemplo al hablar de ellos. Se borran con «Quitar», cuando quieras.
	<a href="/privacidad" class="text-amber-400 hover:underline">Privacidad</a>
{/snippet}

<svelte:head>
	<title>Medicación · Agenda · Seilide</title>
</svelte:head>

<div class="mx-auto max-w-3xl">
	<h1 class="mb-3 text-2xl font-bold">Agenda</h1>
	<AgendaTabs current="medicacion" />
	<p class="mb-4 text-sm text-zinc-400">
		Las tomas de cada uno. A su hora llega un aviso al móvil con «Tomar»: el tuyo a tu móvil, el de
		un peque a los de sus adultos.
	</p>

	<div class="mb-4 flex flex-wrap gap-2">
		<a href={href(null)} class={chip(data.person === null)}>Todos</a>
		{#each data.people as p (p.id)}
			<a href={href(p.id)} class="{chip(data.person === p.id)} flex items-center gap-1.5">
				{@render badge(p.id, 'h-5 w-5 text-xs')}
				{p.name}
			</a>
		{/each}
	</div>

	{#if fromNotice}
		{@const n = fromNotice}
		<div
			role="status"
			class="mb-4 flex items-center gap-3 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
		>
			{#if n.said}
				<span class="flex-1 text-zinc-300">{n.said}</span>
			{:else}
				<span class="flex-1 text-emerald-400"
					>✓ Marcada la de las {n.time}{n.day !== data.today ? ` del ${dayName(n.day)}` : ''}</span
				>
				<form
					method="post"
					action="?/mark"
					use:enhance={() =>
						async ({ result, update }) => {
							await update();
							if (result.type === 'success') fromNotice = null;
						}}
				>
					<input type="hidden" name="day" value={n.day} />
					<input type="hidden" name="time" value={n.time} />
					<button
						name="mark"
						value={markValue(n.ids, false)}
						class="{button} text-zinc-300 hover:bg-zinc-800">Deshacer</button
					>
				</form>
			{/if}
			<button
				class="text-zinc-500 hover:text-zinc-300"
				aria-label="Cerrar"
				onclick={() => (fromNotice = null)}>✕</button
			>
		</div>
	{/if}

	{#if unasked.length}
		<section class="mb-6 rounded-md border border-amber-500/40 bg-amber-500/10 p-4">
			<h2 class="mb-1 font-semibold">Falta tu permiso para guardar esto</h2>
			<p class="mb-3 text-sm text-zinc-400">{@render consentNote()}</p>
			<ul class="space-y-3">
				{#each unasked as p (p.id)}
					<li>
						<form method="post" action="?/consent" use:enhance class="flex items-center gap-3">
							<input type="hidden" name="person" value={p.id} />
							<span class="min-w-0 flex-1 text-sm">{@render consentText(p.id)}</span>
							<button
								class="{button} shrink-0 bg-amber-500 font-semibold text-zinc-950 hover:bg-amber-400"
								>Sí</button
							>
						</form>
					</li>
				{/each}
			</ul>
			<p class="mt-3 text-sm text-zinc-400">
				Mientras tanto, los avisos siguen llegando. Si no, quítala abajo, en «Lo que toma».
			</p>
		</section>
	{/if}

	<h2 class="mb-2 font-semibold text-amber-400 first-letter:uppercase">
		Hoy, {dayName(data.today)}
	</h2>
	<ul class="mb-8 divide-y divide-zinc-800">
		{#each groupDoses(data.doses) as g (`${g.time}-${g.personId}`)}
			{@const pending = g.doses.filter((d) => !d.takenAt)}
			{@const last = g.doses.reduce<Dose | null>(
				(a, d) => (d.takenAt && (!a || d.takenAt > a.takenAt!) ? d : a),
				null
			)}
			<li>
				<form method="post" action="?/mark" use:enhance class="flex items-center gap-3 py-2">
					<input type="hidden" name="day" value={g.day} />
					<input type="hidden" name="time" value={g.time} />
					<span class="w-12 shrink-0 text-sm text-zinc-400 tabular-nums">{g.time}</span>
					{@render badge(g.personId)}
					<!-- Each one, to mark (or unmark) it alone. -->
					<span class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1">
						{#each g.doses as d, i (d.medicationId)}
							{#if i > 0}<span class="text-zinc-600">·</span>{/if}
							<button
								name="mark"
								value={markValue([d.medicationId], !d.takenAt)}
								class={[
									'rounded px-1 text-left hover:bg-zinc-800',
									d.takenAt && pending.length && 'text-zinc-500'
								]}
								title={d.takenAt ? 'Tocar para desmarcarla' : 'Tocar para marcar solo esta'}
								>{d.takenAt && pending.length ? '✓ ' : ''}{d.name}{#if d.dose}<span
										class="text-sm text-zinc-500"
									>
										{d.dose}</span
									>{/if}</button
							>
						{/each}
					</span>
					{#if pending.length}
						<button
							name="mark"
							value={markValue(
								pending.map((d) => d.medicationId),
								true
							)}
							class="{button} shrink-0 bg-amber-500 font-semibold text-zinc-950 hover:bg-amber-400"
							title="Marcar como {pending.length > 1 ? 'tomadas' : 'tomada'}">Tomar</button
						>
					{:else}
						<button
							name="mark"
							value={markValue(
								g.doses.map((d) => d.medicationId),
								false
							)}
							class="{button} shrink-0 text-emerald-400 hover:bg-zinc-800"
							title="Tocar para desmarcarlas"
							>✓ {last?.takenAt}{last?.takenBy ? ` · ${last.takenBy}` : ''}</button
						>
					{/if}
				</form>
			</li>
		{:else}
			<li class="py-2 text-sm text-zinc-600">Nada que tomar hoy.</li>
		{/each}
	</ul>

	<button
		class="mb-6 rounded-md bg-amber-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-amber-400"
		onclick={fresh}>+ Añadir</button
	>

	{#if editing}
		{@const e = editing}
		<section
			bind:this={editor}
			class="mb-8 scroll-mt-20 rounded-lg border border-zinc-700 bg-zinc-900 p-4"
		>
			<h2 class="mb-3 font-semibold">{e.id ? 'Cambiar' : 'Añadir'}</h2>
			<div class="flex flex-col gap-4">
				<div>
					<p class="mb-1 text-xs text-zinc-400">Para quién</p>
					<div class="flex flex-wrap gap-2">
						{#each data.people as p (p.id)}
							<button
								type="button"
								class="{chip(e.personId === p.id)} flex items-center gap-1.5"
								aria-pressed={e.personId === p.id}
								onclick={() => (e.personId = p.id)}
							>
								{@render badge(p.id, 'h-5 w-5 text-xs')}
								{p.name}
							</button>
						{/each}
					</div>
				</div>

				<div class="flex flex-wrap gap-3">
					<label class="flex min-w-0 flex-1 flex-col gap-1 text-xs text-zinc-400">
						Qué
						<!-- svelte-ignore a11y_autofocus -->
						<input
							bind:value={e.name}
							maxlength={MAX_NAME}
							class={field}
							placeholder="Sintrom, Dalsy, Omeprazol…"
							autofocus={!e.id}
						/>
					</label>
					<label class="flex min-w-0 flex-1 flex-col gap-1 text-xs text-zinc-400">
						Cuánto (si hace falta)
						<input
							bind:value={e.dose}
							maxlength={MAX_DOSE}
							class={field}
							placeholder="½ pastilla, 5 ml…"
						/>
					</label>
				</div>

				<div>
					<p class="mb-1 text-xs text-zinc-400">A las</p>
					<div class="flex flex-col items-start gap-2">
						{#each e.slots as slot (slot)}
							<span class="flex w-full items-center gap-2">
								<input type="time" bind:value={slot.time} required class="{field} shrink-0" />
								{#if e.slots.length > 1 || slot.dose}
									<input
										bind:value={slot.dose}
										maxlength={MAX_DOSE}
										class="{field} max-w-48 min-w-0 flex-1"
										aria-label="Cuánto a esta hora"
										placeholder={e.dose.trim() || 'Cuánto a esta hora'}
									/>
								{/if}
								{#if e.slots.length > 1}
									<button
										type="button"
										class="rounded px-2 text-zinc-500 hover:bg-zinc-800 hover:text-white"
										aria-label="Quitar esta hora"
										onclick={() => e.slots.splice(e.slots.indexOf(slot), 1)}>✕</button
									>
								{/if}
							</span>
						{/each}
						{#if e.slots.length < MAX_TIMES}
							<button
								type="button"
								class={chip(false)}
								onclick={() => e.slots.push({ time: '', dose: '' })}>+ Otra hora</button
							>
						{/if}
					</div>
				</div>

				<div>
					<p class="mb-1 text-xs text-zinc-400">Qué días</p>
					<div class="flex flex-wrap gap-1">
						<button
							type="button"
							class="{chip(e.days.length === 0)} mr-2"
							onclick={() => (e.days = [])}>Todos</button
						>
						{#each WEEKDAYS as w, i (w)}
							<button
								type="button"
								class="{chip(e.days.includes(i))} w-9 px-0"
								aria-pressed={e.days.includes(i)}
								onclick={() => toggle(e.days, i)}>{w}</button
							>
						{/each}
					</div>
				</div>

				<div class="flex flex-wrap items-end gap-3">
					<label class="flex flex-col gap-1 text-xs text-zinc-400">
						Desde
						<input type="date" bind:value={e.startDay} class={field} />
					</label>
					<label class="flex items-center gap-2 pb-2 text-sm">
						<input type="checkbox" bind:checked={e.ends} class="rounded" /> Acaba
					</label>
					{#if e.ends}
						<label class="flex flex-col gap-1 text-xs text-zinc-400">
							Hasta el día
							<input type="date" bind:value={e.endDay} min={e.startDay} class={field} />
						</label>
					{/if}
				</div>

				<form
					method="post"
					action="?/save"
					class="flex flex-wrap items-center gap-2"
					use:enhance={({ cancel }) => {
						if (!e.name.trim()) {
							problem = 'Falta qué es';
							return cancel();
						}
						saving = true;
						return async ({ result, update }) => {
							saving = false;
							if (result.type === 'success') editing = null;
							else if (result.type === 'failure')
								problem = String(result.data?.message ?? 'No se pudo guardar');
							await update({ reset: false });
						};
					}}
				>
					{#if e.id}<input type="hidden" name="id" value={e.id} />{/if}
					<input type="hidden" name="medication" value={JSON.stringify(asInput)} />
					{#if !data.consented.includes(e.personId)}
						<!-- Another person's, asked anew. -->
						{#key e.personId}
							<label class="mb-2 flex w-full items-start gap-2 text-sm">
								<input
									type="checkbox"
									name="consent"
									required
									class="mt-0.5 rounded border-zinc-700 bg-zinc-950 text-amber-500"
								/>
								<span>
									{@render consentText(e.personId)}
									<span class="block text-xs text-zinc-500">{@render consentNote()}</span>
								</span>
							</label>
						{/key}
					{/if}
					<button
						class="{button} bg-amber-500 font-semibold text-zinc-950 hover:bg-amber-400"
						disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button
					>
					<button type="button" class="{button} hover:bg-zinc-800" onclick={() => (editing = null)}
						>Cancelar</button
					>
					{#if problem}<span class="text-sm text-red-400">{problem}</span>{/if}
				</form>

				{#if e.id}
					<div class="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
						{#if deleting}
							<form
								method="post"
								action="?/delete"
								class="flex items-center gap-2"
								use:enhance={() =>
									async ({ update }) => {
										editing = null;
										await update();
									}}
							>
								<input type="hidden" name="id" value={e.id} />
								<span class="text-sm">¿Quitarlo? Se pierde su historial de tomas.</span>
								<button class="{button} bg-red-700 text-claro hover:bg-red-600">Sí</button>
								<button
									type="button"
									class="{button} hover:bg-zinc-800"
									onclick={() => (deleting = false)}>No</button
								>
							</form>
						{:else}
							<button
								class="{button} text-zinc-400 hover:bg-zinc-800"
								onclick={() => (deleting = true)}>Quitar</button
							>
						{/if}
					</div>
				{/if}
			</div>
		</section>
	{/if}

	<h2 class="mb-2 font-semibold">Lo que toma{data.person ? '' : ' cada uno'}</h2>
	<ul class="mb-10 divide-y divide-zinc-800">
		{#each data.meds as m (m.id)}
			<li>
				<button
					type="button"
					class="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-zinc-800"
					onclick={() => change(m)}
				>
					{@render badge(m.personId)}
					<span class="min-w-0 flex-1">
						<span class="block truncate"
							>{m.name}{m.dose && m.times.some((_, i) => !m.doses[i]) ? ` · ${m.dose}` : ''}</span
						>
						<span class="block truncate text-xs text-zinc-500">
							{timesText(m)} · {daysText(m.days)}{m.endDay
								? ` · hasta el ${dayName(m.endDay)}`
								: ''}{m.startDay > data.today ? ` · desde el ${dayName(m.startDay)}` : ''}
						</span>
					</span>
				</button>
			</li>
		{:else}
			<li class="py-2 text-sm text-zinc-600">Nada apuntado.</li>
		{/each}
	</ul>
</div>
