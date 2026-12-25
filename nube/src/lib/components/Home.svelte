<script lang="ts">
	import '@fontsource/comic-neue/400.css';
	import { onMount } from 'svelte';
	import ShortcutRow from './ShortcutRow.svelte';
	import type { Shortcut } from '#lib/shortcuts.ts';
	import { dayName, localDay, localTime, type Occurrence } from 'comun/agenda.ts';
	import type { Alarm } from 'comun/alarms.ts';
	import { doseText, groupDoses, markValue, type Dose } from 'comun/medication.ts';
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import { MAX_ITEM, MAX_NOTE, PAPERS, tiltFor, type FridgeState } from 'comun/fridge.ts';
	import { distanceText } from 'comun/road.ts';
	import type { DayGlance, HourWeather, WeatherGlance } from 'comun/weather.ts';
	import WeatherIcon from '#lib/components/WeatherIcon.svelte';
	import {
		arrivalOf,
		upFirst,
		warningText,
		whenText,
		type LegWeather,
		type PlannedLeg
	} from '#lib/planned-trips.ts';
	import { sectionOn, type SectionChoices } from '#lib/nav.ts';
	import { durationText } from '#lib/trips.ts';
	import { installApp } from '#lib/install-app.svelte.ts';
	import InstallApp from '#lib/components/InstallApp.svelte';
	import { newsShown, newsUnread, type NewsCard } from '#lib/news.ts';
	import CardIcon from '#lib/components/CardIcon.svelte';
	import SectionIcon from 'comun/components/SectionIcon.svelte';
	import { section } from '#lib/styles.ts';
	import { todayLines } from '#lib/today-lines.ts';

	/**
	 * The home page with a session (home.ts): what there is today in the family, at a glance on the
	 * phone. A new family's first steps, until done; the doses still to take (#308), theirs and their
	 * children's, to mark here; today's agenda with the alarms and timers that
	 * ring today, and the fridge's post-its and the list, live: those two only with something in
	 * them. Neither the car nor the «Buzón»: they have their own pages.
	 */
	let {
		name,
		home,
		weather,
		news,
		trip,
		sections,
		mine,
		shortcuts = []
	}: {
		name: string;
		/** Their shortcuts (#691), under the greeting. */
		shortcuts?: Shortcut[];
		/** What the family has out (Ajustes): without a section, nor its card here. */
		sections?: SectionChoices;
		/** And what they took out of their own bar (Ajustes → «Mi barra»). */
		mine?: SectionChoices;
		home: {
			me: string | null;
			doses: Dose[];
			fridge: FridgeState;
			tomorrow: Occurrence[];
			alarms: Alarm[];
			steps: { key: boolean; invited: boolean } | null;
		};
		weather: Promise<(WeatherGlance & { place: string }) | null>;
		/** Their unread news (#428), if they have their reader in Ajustes. */
		news: Promise<NewsCard | null>;
		/** Their next trip (Viajes → Próximos): its next leg, its weather, and the one after. */
		trip: Promise<{
			trip: { id: number; name: string };
			leg: PlannedLeg;
			weather: LegWeather;
			then: PlannedLeg | null;
		} | null>;
		/** A receipt's photo can be read (the family's AI). */
	} = $props();

	// What the others change, here at once (SSE), as in Nevera.
	let fridge = $derived<FridgeState>(home.fridge);
	$effect(() => {
		const events = new EventSource('/api/nevera/events');
		events.onmessage = (e) => (fridge = JSON.parse(e.data));
		return () => events.close();
	});

	// The clock, for the greeting, the timers and what is over.
	let now = $state(new Date());
	onMount(() => {
		const tick = setInterval(() => (now = new Date()), 1000);
		return () => clearInterval(tick);
	});

	const greeting = $derived.by(() => {
		const hour = now.getHours();
		return hour >= 6 && hour < 14
			? 'Buenos días'
			: hour >= 14 && hour < 21
				? 'Buenas tardes'
				: 'Buenas noches';
	});
	const firstName = $derived(name.trim().split(/\s+/)[0] ?? '');
	const today = $derived(localDay(now));
	const dateText = $derived(dayName(today, true));

	const nameOf = (id: string) => fridge.today.people.find((p) => p.id === id)?.name ?? null;
	const lines = $derived(todayLines(fridge.today, home.alarms, now));

	const toBuy = $derived(fridge.list.items.filter((i) => !i.done).length);

	// A post-it, or something to buy, without leaving the page.
	let adding = $state<'note' | 'item' | null>(null);
	let text = $state('');
	let problem = $state<string | null>(null);
	async function add(e: SubmitEvent) {
		e.preventDefault();
		if (!text.trim() || !adding) return;
		problem = null;
		const body =
			adding === 'note' ? { action: 'note', text, until: null } : { action: 'add', text };
		const res = await fetch('/api/nevera', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body)
		}).catch(() => null);
		if (!res?.ok) return void (problem = 'No se pudo guardar. Prueba otra vez.');
		text = '';
		adding = null;
	}

	// The first steps: what the server knows, and what only this device does (installed, notices).
	const STEPS_KEY = 'seilide:primeros-pasos';
	let notices = $state(true);
	let stepsClosed = $state(true);
	onMount(() => {
		try {
			stepsClosed = localStorage.getItem(STEPS_KEY) === 'cerrado';
		} catch {
			stepsClosed = false;
		}
		void (async () => {
			if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
			if (Notification.permission !== 'granted') return void (notices = false);
			const reg = await navigator.serviceWorker.getRegistration();
			notices = Boolean(await reg?.pushManager.getSubscription());
		})();
	});
	function closeSteps() {
		stepsClosed = true;
		try {
			localStorage.setItem(STEPS_KEY, 'cerrado');
		} catch {
			// A private window: closed until it reloads.
		}
	}
	const steps = $derived([
		...(home.steps
			? [
					{
						done: home.steps.key,
						label: 'Pon la clave de IA',
						hint: 'Para la voz, los tickets y las recetas.',
						href: '/ajustes?seccion=conexiones#ia'
					},
					{
						done: home.steps.invited,
						label: 'Invita a tu familia',
						hint: 'Cada uno con su cuenta.',
						href: '/ajustes?seccion=familia#invitaciones'
					}
				]
			: []),
		{
			done: installApp.installed,
			label: 'Instala Seilide en el móvil',
			install: true,
			href: null
		},
		{
			done: notices,
			label: 'Activa los avisos',
			hint: 'Para las alarmas y la agenda, con la app cerrada.',
			href: '/ajustes?seccion=aparato#avisos'
		}
	]);
	const pending = $derived(steps.some((s) => !s.done));

	// A piece of news opened: off the card, and read in their reader, without holding up the link.
	let readNews = $state<string[]>([]);
	function openedNews(id: string) {
		if (readNews.includes(id)) return;
		readNews.push(id);
		void fetch('/api/noticias/leida', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ id }),
			keepalive: true
		}).catch(() => {});
	}
	// The category chosen on the card: kept on this device. null is «Todas».
	const NEWS_GROUP_KEY = 'seilide:noticias-categoria';
	let newsGroup = $state<string | null>(null);
	onMount(() => {
		try {
			// A folder's name; one no longer there shows «Todas».
			newsGroup = localStorage.getItem(NEWS_GROUP_KEY) || null;
		} catch {
			// A private window: «Todas».
		}
	});
	function chooseNewsGroup(id: string | null) {
		newsGroup = id;
		try {
			if (id === null) localStorage.removeItem(NEWS_GROUP_KEY);
			else localStorage.setItem(NEWS_GROUP_KEY, String(id));
		} catch {
			// A private window: until it reloads.
		}
	}
	/** Its time if today, else its day. */
	function newsWhen(at: string) {
		const d = new Date(at);
		return localDay(d) === today
			? localTime(d)
			: d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
	}

	/** «Vie», of a day YYYY-MM-DD. */
	const weekdayShort = (day: string) =>
		upFirst(
			new Date(`${day}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')
		);
	/** One of the next days, said: «Viernes: de 8 a 17 °C, lluvia 60 %». */
	const dayGlanceText = (d: DayGlance, i: number) =>
		`${i === 0 ? 'Hoy' : upFirst(dayName(d.day))}: de ${d.min} a ${d.max} °C${d.rain >= 30 ? `, lluvia ${d.rain} %` : ''}`;

	const tripWeather = (w: HourWeather) =>
		`${w.temperature} °C${w.rain >= 30 ? `, lluvia ${w.rain} %` : ''}${w.wind >= 40 ? `, viento ${w.wind} km/h` : ''}`;
</script>

<header class="mb-6">
	<h1 class="text-2xl font-bold">{greeting}{firstName ? `, ${firstName}` : ''}</h1>
	<p class="text-zinc-400">
		{upFirst(dateText)}
		{#await weather then w}
			{#if w}
				·
				<a href="/tiempo" title={w.place} class="hover:text-white">
					<WeatherIcon code={w.code} class="h-5 w-5 align-[-0.25em]" />
					{w.temperature} °C
					<span class="text-sm"
						>({w.min}–{w.max} °C{w.rain >= 30 ? `, lluvia ${w.rain} %` : ''})</span
					>
				</a>
			{/if}
		{/await}
	</p>
	{#await weather then w}
		{#if w && w.days.length > 1}
			<ol class="mt-3 grid grid-cols-7 gap-1 text-center text-sm" aria-label="Los próximos días">
				{#each w.days as d, i (d.day)}
					<li>
						<a
							href="/tiempo?dia={d.day}"
							class={[
								'flex flex-col items-center gap-1 rounded-lg py-2 hover:bg-zinc-800',
								i === 0 && 'bg-zinc-900'
							]}
							aria-label={dayGlanceText(d, i)}
						>
							<span
								class="text-[11px] tracking-tight whitespace-nowrap text-zinc-400 max-[359px]:text-[10px] sm:text-xs sm:tracking-normal"
								>{i === 0 ? 'Hoy' : weekdayShort(d.day)}, {Number(d.day.slice(8))}</span
							>
							<WeatherIcon code={d.code} class="h-6 w-6" />
							<span class="font-semibold tabular-nums">{d.max}°</span>
							<span class="text-zinc-500 tabular-nums">{d.min}°</span>
							{#if d.rain >= 30}<span class="text-xs text-sky-400 tabular-nums">{d.rain} %</span
								>{/if}
						</a>
					</li>
				{/each}
			</ol>
			<p class="mt-1 text-right text-xs text-zinc-500">
				<a href="/tiempo" class="hover:text-white hover:underline">Por horas</a>
				· Datos de
				<a
					href="https://open-meteo.com/"
					target="_blank"
					rel="noopener"
					class="hover:text-white hover:underline">Open-Meteo</a
				>
			</p>
		{/if}
	{/await}
</header>

<ShortcutRow {shortcuts} />

{#if pending && !stepsClosed}
	<section class="{section} border-amber-500/40">
		<div class="mb-3 flex items-start justify-between gap-3">
			<h2 class="font-semibold">Primeros pasos</h2>
			<button onclick={closeSteps} class="text-sm text-zinc-400 hover:text-white">Ocultar</button>
		</div>
		<ul class="flex flex-col gap-2">
			{#each steps as s (s.label)}
				<li class="flex items-start gap-2">
					<span aria-hidden="true" class={s.done ? 'text-amber-400' : 'text-zinc-500'}
						>{s.done ? '✓' : '○'}</span
					>
					<div class="min-w-0 flex-1">
						{#if s.done}
							<span class="text-zinc-500 line-through">{s.label}</span>
						{:else if s.href}
							<a href={s.href} class="text-amber-400 hover:underline">{s.label}</a>
						{:else}
							<span>{s.label}</span>
						{/if}
						{#if !s.done && 'install' in s}
							<div class="mt-2"><InstallApp /></div>
						{:else if !s.done && s.hint}
							<p class="text-sm text-zinc-400">{s.hint}</p>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#await trip then next}
	{#if next}
		{@const arrival = arrivalOf(next.leg)}
		<a href="/viajes" class="{section} block border-amber-500/40 hover:border-amber-500/70">
			<h2 class="font-semibold">
				<SectionIcon name="viajes" class="mr-1.5 inline-block h-5 w-5 align-[-0.25em]" />{next.trip
					.name}
				<span class="font-normal text-zinc-400">· {whenText(next.leg.day, today)}</span>
			</h2>
			<p class="text-sm">
				{upFirst(dayName(next.leg.day))}, {next.leg.time} ·
				{next.leg.from} → {next.leg.to}
			</p>
			<p class="mb-2 text-sm text-zinc-400">
				{durationText(next.leg.duration)} · {distanceText(next.leg.distance)} · llega a las {arrival.time}
			</p>
			{#if next.weather.depart || next.weather.arrive}
				<dl class="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
					{#if next.weather.depart}
						<dt class="text-zinc-400">Salida</dt>
						<dd>
							<WeatherIcon code={next.weather.depart.code} class="h-4 w-4 align-[-0.2em]" />
							{tripWeather(next.weather.depart)}
						</dd>
					{/if}
					{#if next.weather.arrive}
						<dt class="text-zinc-400">Llegada</dt>
						<dd>
							<WeatherIcon code={next.weather.arrive.code} class="h-4 w-4 align-[-0.2em]" />
							{tripWeather(next.weather.arrive)}
						</dd>
					{/if}
				</dl>
			{:else}
				<p class="text-sm text-zinc-500">El tiempo, cuando quede menos para salir.</p>
			{/if}
			{#if next.weather.way?.length}
				<ul class="mt-2 flex flex-col gap-0.5 text-sm text-amber-300">
					{#each next.weather.way as w (`${w.hazard}${w.from}`)}<li>⚠ {warningText(w)}</li>{/each}
				</ul>
			{:else if next.weather.way}
				<p class="mt-1 text-sm text-zinc-400">Camino sin avisos de tiempo.</p>
			{/if}
			{#if next.then}
				<p class="mt-2 border-t border-zinc-800 pt-2 text-sm text-zinc-400">
					Después: {dayName(next.then.day)}, {next.then.time} · {next.then.from} → {next.then.to}
				</p>
			{/if}
		</a>
	{/if}
{/await}

{#if home.doses.length}
	<section class={section}>
		<div class="mb-3 flex items-baseline justify-between">
			<h2 class="font-semibold">Tomas de hoy</h2>
			<a href="/agenda/medicacion" class="text-sm text-amber-400 hover:underline">Medicación</a>
		</div>
		<ul class="flex flex-col gap-2">
			{#each groupDoses(home.doses) as g (`${g.time}-${g.personId}`)}
				{@const late = g.time <= localTime(now)}
				<li>
					<form
						method="post"
						action="/agenda/medicacion?/mark"
						use:enhance={() =>
							// Another route's action: `update()` would go there (Kit 3); only this page's data again.
							async ({ result }) => {
								if (result.type === 'success') await refreshAll();
							}}
						class="flex items-center gap-3"
					>
						<input type="hidden" name="day" value={g.day} />
						<input type="hidden" name="time" value={g.time} />
						<span
							class={[
								'w-12 shrink-0 text-sm tabular-nums',
								late ? 'font-semibold text-amber-400' : 'text-zinc-400'
							]}>{g.time}</span
						>
						<span class="min-w-0 flex-1"
							>{g.doses
								.map(doseText)
								.join(' · ')}{#if g.personId !== home.me && nameOf(g.personId)}<span
									class="text-sm text-zinc-500"
								>
									· {nameOf(g.personId)}</span
								>{/if}</span
						>
						<button
							name="mark"
							value={markValue(
								g.doses.map((d) => d.medicationId),
								true
							)}
							title="Marcar como {g.doses.length > 1 ? 'tomadas' : 'tomada'}"
							class="shrink-0 rounded-md bg-amber-500 px-3 py-1 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
							>Tomar</button
						>
					</form>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if sectionOn('/agenda', sections, mine) && (lines.length || home.tomorrow.length)}
	<section class={section}>
		<div class="mb-3 flex items-baseline justify-between">
			<h2 class="font-semibold">Hoy</h2>
			<a href="/agenda" class="text-sm text-amber-400 hover:underline">Agenda</a>
		</div>
		{#if lines.length}
			<ul class="flex flex-col gap-2">
				{#each lines as l (l.key)}
					<li class={['flex gap-3', l.over && 'text-zinc-500']}>
						<span
							class={[
								'w-28 shrink-0 text-sm tabular-nums',
								l.ringing ? 'font-semibold text-amber-400' : 'text-zinc-400'
							]}>{l.time}</span
						>
						<span class="min-w-0 flex-1"
							>{l.title}{#if l.who}<span class="text-sm text-zinc-500"> · {l.who}</span>{/if}</span
						>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-sm text-zinc-400">Nada para hoy.</p>
		{/if}
		{#if home.tomorrow.length}
			<p class="mt-3 border-t border-zinc-800 pt-3 text-sm text-zinc-400">
				Mañana: {home.tomorrow
					.map((o) => (o.startTime ? `${o.startTime} ${o.title}` : o.title))
					.join(' · ')}
			</p>
		{/if}
	</section>
{/if}

{#if sectionOn('/nevera', sections, mine) && (fridge.notes.length || toBuy)}
	<section class={section}>
		<div class="mb-3 flex items-baseline justify-between">
			<h2 class="font-semibold">En la nevera</h2>
			<a href="/nevera" class="text-sm text-amber-400 hover:underline">Nevera</a>
		</div>
		{#if fridge.notes.length}
			<ul class="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
				{#each fridge.notes as note (note.id)}
					{@const paper = PAPERS[note.author?.paper ?? 0]}
					<li
						class="paper hand line-clamp-5 text-lg leading-snug break-words"
						style="--bg: {paper.bg}; --ink: {paper.ink}; transform: rotate({tiltFor(note.id)}deg)"
					>
						{note.text}
					</li>
				{/each}
			</ul>
		{/if}
		<a href="/nevera" class="text-sm hover:underline"
			><CardIcon name="compra" class="mr-1 inline-block h-4 w-4 align-[-0.2em]" />{toBuy
				? `Compra: ${toBuy} ${toBuy === 1 ? 'cosa' : 'cosas'}`
				: 'La compra está vacía'} →</a
		>
		{#if adding}
			<form onsubmit={add} class="mt-3 flex gap-2">
				<!-- svelte-ignore a11y_autofocus -->
				<input
					bind:value={text}
					autofocus
					maxlength={adding === 'note' ? MAX_NOTE : MAX_ITEM}
					placeholder={adding === 'note' ? 'Recoger el paquete…' : 'Leche…'}
					aria-label={adding === 'note' ? 'Texto del post-it' : 'Qué comprar'}
					class="min-w-0 flex-1 rounded-md border-zinc-700 bg-zinc-900 py-1 text-sm"
				/>
				<button class="rounded-md bg-amber-500 px-3 py-1 text-sm font-semibold text-zinc-950"
					>{adding === 'note' ? 'Pegar' : 'Añadir'}</button
				>
				<button
					type="button"
					onclick={() => ((adding = null), (text = ''))}
					class="text-sm text-zinc-400 hover:text-white">Cancelar</button
				>
			</form>
		{:else}
			<div class="mt-3 flex gap-4 text-sm">
				<button onclick={() => (adding = 'note')} class="text-amber-400 hover:underline"
					>+ Post-it</button
				>
				<button onclick={() => (adding = 'item')} class="text-amber-400 hover:underline"
					>+ A la compra</button
				>
			</div>
		{/if}
		{#if problem}
			<p class="mt-2 text-sm text-red-400">{problem}</p>
		{/if}
	</section>
{/if}

{#await news then card}
	{#if card}
		{@const group = card.groups.some((g) => g.id === newsGroup) ? newsGroup : null}
		{@const items = newsShown(card, group, readNews)}
		<section class={section}>
			<div class="mb-3 flex items-baseline justify-between">
				<h2 class="font-semibold">
					<CardIcon name="noticias" class="mr-1.5 inline-block h-5 w-5 align-[-0.25em]" />Noticias
				</h2>
				<a
					href={card.url}
					target="_blank"
					rel="noopener"
					class="text-sm text-amber-400 hover:underline">Abrir el lector</a
				>
			</div>
			{#if card.problem === 'key'}
				<p class="text-sm text-zinc-400">
					Tu lector de noticias no te deja entrar.
					<a href="/ajustes?seccion=mi#noticias" class="text-amber-400 hover:underline"
						>Conéctalo otra vez en Ajustes</a
					>
				</p>
			{:else if card.problem === 'down'}
				<p class="text-sm text-zinc-400">Tu lector de noticias no contesta ahora.</p>
			{:else}
				{#if card.groups.length > 1}
					<div
						class="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1"
						role="group"
						aria-label="Categorías"
					>
						{#each [null, ...card.groups] as g (g?.id ?? 0)}
							{@const on = (g?.id ?? null) === group}
							{@const count = g && newsUnread(card, g, readNews)}
							<button
								type="button"
								aria-pressed={on}
								onclick={() => chooseNewsGroup(g?.id ?? null)}
								class="shrink-0 rounded-full px-3 py-1 text-sm whitespace-nowrap {on
									? 'bg-amber-400 font-medium text-zinc-900'
									: 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}"
								>{g ? g.title : 'Todas'}{#if count}<span
										class="ml-1.5 {on ? 'text-zinc-700' : 'text-zinc-500'}">{count}</span
									>{/if}</button
							>
						{/each}
					</div>
				{/if}
				{#if items.length}
					<ul class="flex flex-col gap-3">
						{#each items as item (item.id)}
							<li>
								<a
									href={item.url}
									target="_blank"
									rel="noopener noreferrer"
									onclick={() => openedNews(item.id)}
									onauxclick={(e) => e.button === 1 && openedNews(item.id)}
									class="hover:underline">{item.title}</a
								>
								<p class="text-sm text-zinc-500">
									{[item.source, item.at && newsWhen(item.at)].filter(Boolean).join(' · ')}
								</p>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-zinc-400">Nada sin leer.</p>
				{/if}
			{/if}
		</section>
	{/if}
{/await}

<style>
	.paper {
		background: var(--bg);
		color: var(--ink);
		padding: 0.75rem;
		min-height: 5.5rem;
		box-shadow:
			0 10px 16px -8px #0009,
			0 2px 3px #0004;
		border-radius: 2px;
	}
	.hand {
		font-family: 'Comic Neue', cursive;
	}
</style>
