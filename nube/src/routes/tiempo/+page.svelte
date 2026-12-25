<script lang="ts">
	import GuideLink from '#lib/components/GuideLink.svelte';
	import { dayName } from 'comun/agenda.ts';
	import WeatherIcon from '#lib/components/WeatherIcon.svelte';
	import { upFirst } from '#lib/planned-trips.ts';
	import { page } from '$app/state';
	import { field, secondary } from '#lib/styles.ts';
	import type { PageProps } from './$types';

	/**
	 * El tiempo: now, the 7 days (each a link, as on the home page) and the chosen one hour by hour;
	 * today from this hour on (the server's `now`, Spain's time).
	 */
	let { data }: PageProps = $props();

	const week = $derived(data.week);
	const shown = $derived(week?.days.find((d) => d.day === data.day) ?? null);
	const isToday = $derived(Boolean(week && shown && shown.day === week.days[0]?.day));
	const hours = $derived((shown?.hours ?? []).filter((h) => h.at.slice(0, 13) >= data.now));

	const weekdayShort = (day: string) =>
		upFirst(
			new Date(`${day}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')
		);
	const decimal = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
	/** Snow or sleet in the hours shown: only then its column. */
	const snowing = $derived(hours.some((h) => h.frozen));
	/**
	 * A frost: the air at 2 m below 0 °C (a strong one, below −4 °C). Open-Meteo has no frost of its
	 * own; on the ground it may freeze a little above 0 °C on a clear night.
	 */
	const frostSaid = (min: number) => (min < -4 ? 'Helada fuerte' : min <= 0 ? 'Helada' : null);
	/**
	 * Snow blue, sleet pink, as weather radars tell them. Snow's, The Weather Channel's moderate snow
	 * (RainViewer's colour table, #7fbfff); sleet has no standard colour, only «pink»: a soft one
	 * readable on the dark background.
	 */
	const frozenColor = (f: 'nieve' | 'aguanieve' | null) =>
		f === 'aguanieve' ? 'text-[#f9a8d4]' : f === 'nieve' ? 'text-[#7fbfff]' : '';
	const frozenSaid = (f: 'nieve' | 'aguanieve' | null, cm: number) =>
		`${f === 'aguanieve' ? 'Aguanieve' : 'Nieve'}${cm > 0 ? ` ${decimal(cm)} cm` : ''}`;

	/** A day of the place shown: the place stays in the address. */
	const dayLink = (day: string) => {
		const params = new URLSearchParams(page.url.search);
		params.set('dia', day);
		return `?${params}`;
	};
	/** Somewhere else, chosen: its point and name. */
	const placeLink = (p: { name: string; lat: number; lon: number }) =>
		`?${new URLSearchParams({ lugar: `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, nombre: p.name })}`;
	const chip = (on: boolean) =>
		`rounded-full px-3 py-1 text-sm ${on ? 'bg-amber-500 font-medium text-zinc-950' : 'bg-zinc-800 hover:bg-zinc-700'}`;
	const shownName = $derived(data.away ? page.url.searchParams.get('nombre') : null);

	/**
	 * Their places, the most looked at first (the server's order), but the one shown before them:
	 * folded to one line, it is never among the hidden. A tap counts (not the preloading on hover).
	 */
	const places = $derived(
		[...data.saved].sort((a, b) => Number(b.name === shownName) - Number(a.name === shownName))
	);
	/** One line of places; «Ver más» opens the rest, only if they do not fit. */
	let open = $state(false);
	let chips = $state<HTMLElement>();
	let hidden = $state(0);
	$effect(() => {
		const nav = chips;
		// Measured again when the places change (another one shown first), not only on resizing.
		if (!nav || !places.length) return;
		// Chips below the first line's, hidden by its height: how many.
		const count = () => {
			const top = (nav.firstElementChild as HTMLElement | null)?.offsetTop ?? 0;
			hidden = [...nav.children].filter((c) => (c as HTMLElement).offsetTop > top).length;
		};
		const watch = new ResizeObserver(count);
		watch.observe(nav);
		count();
		return () => watch.disconnect();
	});
</script>

<svelte:head>
	<title>El tiempo · Seilide</title>
</svelte:head>

<h1 class="text-2xl font-bold">
	El tiempo<GuideLink page="tiempo" label="el tiempo" />
</h1>

<!-- Somewhere else, for a trip: searched, or one of their places kept in Viajes; «Casa» back. -->
<div class="mt-3 flex flex-col gap-2">
	<form method="get" class="flex gap-2" role="search">
		<input
			name="sitio"
			value={page.url.searchParams.get('sitio') ?? ''}
			placeholder="Otro sitio: Granada, Sierra Nevada…"
			aria-label="El tiempo en otro sitio"
			class="{field} min-w-0 flex-1"
		/>
		<button class={secondary}>Ver</button>
	</form>
	{#if data.saved.length || data.away}
		<div class="flex items-start gap-2">
			<nav
				bind:this={chips}
				class="flex min-w-0 flex-1 flex-wrap gap-2 {open ? '' : 'max-h-7 overflow-hidden'}"
				aria-label="Sitios"
			>
				<a href="/tiempo" class={chip(!data.away)}>🏠 Casa</a>
				{#each places as p (p.id)}
					<a
						href={placeLink(p)}
						class={chip(data.away && shownName === p.name)}
						onclick={() => navigator.sendBeacon(`/api/tiempo/sitio?id=${p.id}`)}>{p.name}</a
					>
				{/each}
			</nav>
			{#if hidden || open}
				<button
					type="button"
					class="shrink-0 py-1 text-sm whitespace-nowrap text-amber-400 hover:underline"
					aria-expanded={open}
					onclick={() => (open = !open)}>{open ? 'Ver menos' : `Ver más (${hidden})`}</button
				>
			{/if}
		</div>
	{/if}
	{#if data.notFound}
		<p class="text-sm text-red-400">No se encuentra ningún sitio con ese nombre.</p>
	{/if}
	{#if data.others.length}
		<p class="text-sm text-zinc-400">
			¿No es ese? También:
			{#each data.others as p, i (i)}{i ? ' · ' : ' '}<a
					href={placeLink(p)}
					class="text-amber-400 hover:underline">{p.name}</a
				>{/each}
		</p>
	{/if}
</div>

{#if !data.place}
	<p class="mt-3 text-zinc-400">
		Para ver la previsión, di dónde vivís en
		<a href="/ajustes?seccion=familia#donde-vivis" class="text-amber-400 hover:underline"
			>Ajustes → Familia → Dónde vivís</a
		>.
	</p>
{:else if !week || !shown}
	<p class="mt-1 text-zinc-400">{data.place}</p>
	<p class="mt-3 text-zinc-400">
		Ahora no llega la previsión de Open-Meteo. Prueba otra vez en un rato.
	</p>
{:else}
	<p class="mt-1 text-zinc-400">{data.place}</p>

	<section class="mt-4 flex items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
		<WeatherIcon code={week.code} label={week.sky} class="h-12 w-12 text-amber-300" />
		<div>
			<p class="text-4xl font-semibold tabular-nums">{week.temperature} °C</p>
			<p class="text-zinc-400">
				Ahora, {week.sky}{week.feels !== week.temperature ? ` · sensación ${week.feels} °C` : ''}
			</p>
		</div>
	</section>

	<nav class="mt-4 grid grid-cols-7 gap-1 text-center text-sm" aria-label="Los 7 días">
		{#each week.days as d, i (d.day)}
			<a
				href={dayLink(d.day)}
				data-sveltekit-replacestate
				data-sveltekit-noscroll
				aria-current={d.day === shown.day ? 'page' : undefined}
				class={[
					'flex flex-col items-center gap-1 rounded-lg py-2 hover:bg-zinc-800',
					d.day === shown.day && 'bg-zinc-800 ring-1 ring-amber-500/60'
				]}
			>
				<span
					class="text-[11px] tracking-tight whitespace-nowrap text-zinc-400 max-[359px]:text-[10px] sm:text-xs sm:tracking-normal"
					>{i === 0 ? 'Hoy' : weekdayShort(d.day)}, {Number(d.day.slice(8))}</span
				>
				<WeatherIcon code={d.code} class="h-6 w-6 {frozenColor(d.frozen)}" />
				<span class="font-semibold tabular-nums">{d.max}°</span>
				<span class={['tabular-nums', d.min <= 0 ? 'text-cyan-300' : 'text-zinc-500']}
					>{d.min}°</span
				>
				{#if d.frozen}<span class="text-xs tabular-nums {frozenColor(d.frozen)}"
						>❄ {d.snow > 0 ? decimal(d.snow) : ''}</span
					>{:else if d.rain >= 30}<span class="text-xs text-sky-400 tabular-nums">{d.rain} %</span
					>{/if}
			</a>
		{/each}
	</nav>

	<section class="mt-4 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
		<h2 class="font-semibold">
			{isToday ? 'Hoy' : upFirst(dayName(shown.day, true))}
		</h2>
		<p class="mt-1 text-zinc-300">
			{upFirst(shown.sky)}, de {shown.min} a {shown.max} °C
		</p>
		<ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-400">
			<li>
				Lluvia {shown.rain} %{shown.mm ? ` (${decimal(shown.mm)} mm)` : ''}
			</li>
			{#if frostSaid(shown.min)}<li class="text-cyan-300">
					🧊 {frostSaid(shown.min)} ({shown.min} °C)
				</li>{/if}
			{#if shown.frozen}<li class={frozenColor(shown.frozen)}>
					❄ {frozenSaid(shown.frozen, shown.snow)}
				</li>{/if}
			<li>Viento hasta {shown.wind} km/h</li>
			<li>Sale el sol {shown.sunrise} · se pone {shown.sunset}</li>
		</ul>

		{#if hours.length}
			<table class="mt-4 w-full text-sm tabular-nums">
				<thead class="text-xs text-zinc-500">
					<tr>
						<th class="py-1 text-left font-normal">Hora</th>
						<th class="py-1 font-normal"><span class="sr-only">Cielo</span></th>
						<th class="py-1 text-right font-normal">Temp.</th>
						<th class="py-1 text-right font-normal">Lluvia</th>
						{#if snowing}<th class="py-1 text-right font-normal">Nieve</th>{/if}
						<th class="py-1 text-right font-normal">Viento</th>
					</tr>
				</thead>
				<tbody>
					{#each hours as h (h.at)}
						<tr class="border-t border-zinc-800">
							<td class="py-1.5 text-zinc-400">{h.at.slice(11, 16)}</td>
							<td class="py-1.5">
								<WeatherIcon
									code={h.code}
									label={h.frozen === 'aguanieve' ? 'aguanieve' : h.sky}
									class="mx-auto h-5 w-5 {frozenColor(h.frozen)}"
								/>
							</td>
							<td class={['py-1.5 text-right font-semibold', h.temperature <= 0 && 'text-cyan-300']}
								>{h.temperature} °C</td
							>
							<td class={['py-1.5 text-right', h.rain >= 30 ? 'text-sky-400' : 'text-zinc-500']}
								>{h.rain} %</td
							>
							{#if snowing}
								<td
									class={['py-1.5 text-right', h.frozen ? frozenColor(h.frozen) : 'text-zinc-500']}
									title={h.frozen === 'aguanieve' ? 'Aguanieve' : undefined}
									>{h.frozen
										? h.frozen === 'aguanieve' && !h.snow
											? 'aguanieve'
											: `${decimal(h.snow)} cm`
										: '—'}</td
								>
							{/if}
							<td class={['py-1.5 text-right', h.wind >= 40 ? 'text-amber-400' : 'text-zinc-500']}
								>{h.wind} km/h</td
							>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>
{/if}

<p class="mt-4 text-xs text-zinc-500">
	Previsión de <a
		href="https://open-meteo.com/"
		target="_blank"
		rel="noopener"
		class="hover:text-white hover:underline">Open-Meteo</a
	>
	{#if data.away}
		para {data.place}.
	{:else}
		para el sitio de
		<a href="/ajustes?seccion=familia#donde-vivis" class="hover:text-white hover:underline"
			>Dónde vivís</a
		>.
	{/if}
</p>
