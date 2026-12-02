<script lang="ts">
	import GuideLink from '#lib/components/GuideLink.svelte';
	import { dayName } from 'comun/agenda.ts';
	import WeatherIcon from '#lib/components/WeatherIcon.svelte';
	import { upFirst } from '#lib/planned-trips.ts';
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
</script>

<svelte:head>
	<title>El tiempo · Seilide</title>
</svelte:head>

<h1 class="text-2xl font-bold">
	El tiempo<GuideLink page="tiempo" label="el tiempo" />
</h1>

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
				href="?dia={d.day}"
				data-sveltekit-replacestate
				data-sveltekit-noscroll
				aria-current={d.day === shown.day ? 'page' : undefined}
				class={[
					'flex flex-col items-center gap-1 rounded-lg py-2 hover:bg-zinc-800',
					d.day === shown.day && 'bg-zinc-800 ring-1 ring-amber-500/60'
				]}
			>
				<span class="text-xs text-zinc-400">{i === 0 ? 'Hoy' : weekdayShort(d.day)}</span>
				<WeatherIcon code={d.code} class="h-6 w-6" />
				<span class="font-semibold tabular-nums">{d.max}°</span>
				<span class="text-zinc-500 tabular-nums">{d.min}°</span>
				{#if d.rain >= 30}<span class="text-xs text-sky-400 tabular-nums">{d.rain} %</span>{/if}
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
						<th class="py-1 text-right font-normal">Viento</th>
					</tr>
				</thead>
				<tbody>
					{#each hours as h (h.at)}
						<tr class="border-t border-zinc-800">
							<td class="py-1.5 text-zinc-400">{h.at.slice(11, 16)}</td>
							<td class="py-1.5">
								<WeatherIcon code={h.code} label={h.sky} class="mx-auto h-5 w-5" />
							</td>
							<td class="py-1.5 text-right font-semibold">{h.temperature} °C</td>
							<td class={['py-1.5 text-right', h.rain >= 30 ? 'text-sky-400' : 'text-zinc-500']}
								>{h.rain} %</td
							>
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
	para el sitio de
	<a href="/ajustes?seccion=familia#donde-vivis" class="hover:text-white hover:underline"
		>Dónde vivís</a
	>.
</p>
