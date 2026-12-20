<script lang="ts">
	import { shownForm } from '#lib/show-form.ts';
	import GuideLink from '#lib/components/GuideLink.svelte';
	import AltaAparato from '#lib/components/AltaAparato.svelte';
	import ReglasSatelite from '#lib/components/ReglasSatelite.svelte';
	import EnchufesTabs from '#lib/components/EnchufesTabs.svelte';
	import { signedSwitch, signOrder, trusted, type SatelliteTrust } from '#lib/enchufes/firma.ts';
	import { deserialize, enhance, type SubmitFunction } from '$app/forms';
	import ConfirmForm from 'comun/components/ConfirmForm.svelte';
	import {
		energyText,
		euroText,
		MAX_ON_HOURS,
		MAX_PLUG_NAME,
		PLUG_KINDS,
		POWER_ON,
		powerText,
		TIMER_MINUTES,
		timerLabel,
		type FoundPlugView,
		type PlugKind,
		type PlugView
	} from '#lib/plugs.ts';
	import { field, primary, secondary, section, select } from '#lib/styles.ts';
	import { kwhPriceText } from '#lib/kwh-price.ts';
	import {
		MAX_SCHEDULES,
		scheduleText,
		WEEK,
		type PlugScheduleInput
	} from '#lib/plug-schedules.ts';
	import { page } from '$app/state';
	import { onMount, tick } from 'svelte';
	import { causeText } from '#lib/plug-cause.ts';
	import type { PageProps } from './$types';

	/**
	 * Enchufes (#396): a big button per plug, what it uses now, today and this month, and how to
	 * connect a new one: found and set up by a satellite, or its address pasted into its own page.
	 */
	let { data, form }: PageProps = $props();

	let live = $state<PlugView[] | null>(null);
	const plugs = $derived(live ?? data.plugs);
	$effect(() => {
		const events = new EventSource('/api/enchufes/events');
		events.onmessage = (e) => (live = JSON.parse(e.data));
		return () => events.close();
	});

	/** The satellites this device is given to (#643): it signs its orders for their plugs. */
	let devices = $state<SatelliteTrust[]>([]);
	const loadDevices = () => void trusted().then((d) => (devices = d));
	$effect(loadDevices);
	const canSign = (p: PlugView) =>
		p.relayed && p.satellite !== null && devices.some((d) => d.fp === p.satellite);
	/** Through a satellite that lets nothing unsigned down, and this device cannot sign: not here. */
	const needsDevice = (p: PlugView) => p.relayed && !p.auto && !canSign(p);

	/**
	 * After a schedule or a pause changed (#643): what its satellite needs signed, signed here and
	 * sent, so that it is done now without Seilide doing it alone.
	 */
	type ScheduleTarget = {
		id: string;
		satellite: string;
		deviceId: string;
		params: Record<string, unknown>;
	};
	let signProblem = $state<{ id: string; text: string } | null>(null);
	async function applySigned(target: ScheduleTarget) {
		signProblem = null;
		const order = await signOrder(
			target.satellite,
			target.deviceId,
			'Satelite.Horarios',
			target.params
		);
		if (!order) {
			signProblem = {
				id: target.id,
				text: 'Guardado en Seilide, pero el enchufe no lo tiene: hace falta un aparato dado de alta'
			};
			return;
		}
		const body = new FormData();
		body.set('id', target.id);
		body.set('signed', JSON.stringify(order));
		const res = await fetch('?/applySchedules', {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await res.text());
		if (result.type === 'failure')
			signProblem = { id: target.id, text: String(result.data?.problem ?? 'No se pudo') };
		else if (result.type === 'error') signProblem = { id: target.id, text: 'No se pudo' };
	}
	/** A form whose answer may bring what to sign: signed after it, then the page updated. */
	const thenSign: SubmitFunction =
		() =>
		async ({ result, update }) => {
			if (result.type === 'success' && result.data?.sign)
				await applySigned(result.data.sign as ScheduleTarget);
			await update();
		};

	/**
	 * «Al volver la luz» through a satellite that lets nothing unsigned down (#643): signed here and
	 * sent, as the schedules.
	 */
	type PowerOnTarget = {
		id: string;
		satellite: string;
		deviceId: string;
		params: Record<string, unknown>;
	};
	let powerOnProblem = $state<{ id: string; text: string } | null>(null);
	async function applyPowerOn(target: PowerOnTarget) {
		const order = await signOrder(
			target.satellite,
			target.deviceId,
			'Switch.SetConfig',
			target.params
		);
		if (!order) {
			powerOnProblem = {
				id: target.id,
				text: 'Guardado en Seilide, pero el enchufe no lo tiene: hace falta un aparato dado de alta'
			};
			return;
		}
		const body = new FormData();
		body.set('id', target.id);
		body.set('signed', JSON.stringify(order));
		const res = await fetch('?/applyPowerOn', {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await res.text());
		if (result.type === 'failure')
			powerOnProblem = { id: target.id, text: String(result.data?.problem ?? 'No se pudo') };
		else if (result.type === 'error') powerOnProblem = { id: target.id, text: 'No se pudo' };
	}
	const thenSignPowerOn: SubmitFunction =
		() =>
		async ({ result, update }) => {
			powerOnProblem = null;
			if (result.type === 'success' && result.data?.signPowerOn)
				await applyPowerOn(result.data.signPowerOn as PowerOnTarget);
			await update({ reset: false });
		};
	const powerOnLabel = (v: string | null) =>
		v === null
			? ''
			: v === 'otro'
				? 'otra cosa'
				: POWER_ON[v as keyof typeof POWER_ON].label.toLowerCase();

	/** The one being sent an order, and the one being changed. */
	let busy = $state<string | null>(null);
	let editing = $state<string | null>(null);
	let copied = $state(false);
	/** «Buscar enchufes» (#396): what the satellites found, and the one being set up. */
	type Search = { found: FoundPlugView[]; silent: string[]; satellites: number };
	let found = $state<Search | null>(null);
	let searching = $state(false);
	let adding = $state<string | null>(null);
	/** The plug whose «Añadir horario» is open. */
	let scheduling = $state<string | null>(null);
	/**
	 * From Energía → Simulación (`?horario=<plug>&dias=…&de=…&a=…`): the schedule it proposes, in
	 * that plug's form, to save it here as any other (signed by this device if it has to be).
	 */
	let proposed = $state<PlugScheduleInput | null>(null);
	onMount(async () => {
		const q = page.url.searchParams;
		const id = q.get('horario');
		if (!id) return;
		proposed = {
			days: (q.get('dias') ?? '').split(',').filter(Boolean).map(Number),
			start: q.get('de') ?? '07:00',
			end: q.get('a') ?? '08:00'
		};
		scheduling = id;
		await tick();
		document.getElementById(`enchufe-${id}`)?.scrollIntoView({ block: 'center' });
	});

	const euros = (value: number | null) => (value === null ? null : euroText(value));
	const manualText = $derived(
		data.manual === null ? '' : data.manual.toLocaleString('es-ES', { maximumFractionDigits: 4 })
	);
	const hourFormat = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' });
	const skipFormat = new Intl.DateTimeFormat('es', {
		weekday: 'short',
		hour: '2-digit',
		minute: '2-digit'
	});

	const kinds = Object.entries(PLUG_KINDS) as [PlugKind, { label: string; icon: string }][];

	const seenFormat = new Intl.DateTimeFormat('es', {
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	});

	/** Its timer row (#396): only when it can be switched now. */
	const canTime = (p: PlugView) =>
		p.online && !p.paused && !p.locked && !p.heatUntil && p.output !== null;

	function stateText(p: PlugView) {
		if (p.waiting) return 'Sin conectar todavía';
		if (p.paused) return 'En pausa';
		// Seilide has just started (a new version): each plug comes back by itself, some in minutes.
		if (p.reconnecting) return 'Reconectando tras una actualización…';
		if (p.heatUntil && p.online)
			return `Calentando hasta las ${hourFormat.format(new Date(p.heatUntil))}`;
		if (!p.online)
			return p.lastSeenAt
				? `Sin conexión desde el ${seenFormat.format(new Date(p.lastSeenAt))}`
				: 'Sin conexión';
		const state = p.output ? 'Encendido' : 'Apagado';
		// Its own timer (by voice, «media hora»): when it switches back, here if not in its row below.
		if (p.timerUntil && !canTime(p))
			return `${state} · se ${p.output ? 'apaga' : 'enciende'} a las ${hourFormat.format(new Date(p.timerUntil))}`;
		return state;
	}

	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// Not allowed: it can still be selected by hand.
		}
	}
</script>

<svelte:head>
	<title>Enchufes · Energía · Seilide</title>
</svelte:head>

<h1 class="mb-3 text-2xl font-bold">
	Energía<GuideLink page="energia#enchufes" label="los enchufes" />
</h1>
<EnchufesTabs current="enchufes" />
<p class="mb-6 text-sm text-zinc-400">
	Enciende y apaga los aparatos desde donde estés, y mira cuánto gastan. Funciona con enchufes
	Shelly, sin instalar nada en casa.
</p>

{#if form && 'problem' in form && form.problem}
	<p class="mb-4 rounded-md bg-red-950 px-3 py-2 text-sm text-red-200">{form.problem}</p>
{/if}

{#if form && 'address' in form && form.address}
	{@const a = form.address}
	<section class="{section} border-amber-500/50">
		<h2 class="mb-2 font-semibold">Conecta el enchufe</h2>
		<p class="mb-2 text-sm text-zinc-300">
			Esta es su dirección. Solo se enseña ahora; si la pierdes, pide otra.
		</p>
		<div class="mb-4 flex gap-2">
			<input readonly value={a.url} class="{field} min-w-0 flex-1 font-mono text-xs" />
			<button type="button" class={primary} onclick={() => copy(a.url)}>
				{copied ? '✓ Copiada' : 'Copiar'}
			</button>
		</div>
		<ol class="mb-4 list-decimal space-y-2 pl-5 text-sm text-zinc-300">
			<li>
				Con el móvil en la wifi de casa, abre la página del enchufe: escribe su IP en el navegador
				(la ves en la app del router o en la app Shelly).
			</li>
			<li>
				Entra en <strong>Settings → Outbound WebSocket</strong>, activa <em>Enable</em>, pega la
				dirección en <em>Server</em> y guarda.
			</li>
			<li>
				Te pedirá reiniciarlo: dale a <strong>Reboot</strong>. En unos segundos sale aquí como
				conectado.
			</li>
		</ol>
		<p class="text-sm text-zinc-400">
			Consejo: ponle contraseña en <strong>Settings → Authentication</strong>. Sin ella, cualquiera
			en la wifi de casa puede encenderlo y apagarlo. A Seilide no le afecta.
		</p>
		{#if a.kind === 'termo'}
			<p class="mt-3 rounded-md bg-amber-950/60 px-3 py-2 text-sm text-amber-200">
				Un termo gasta mucho para un enchufe, y puede calentarlo o hacer saltar los automáticos. Lo
				seguro es un relé Shelly instalado por un electricista en el cuadro o junto al termo.
			</p>
		{/if}
	</section>
{/if}

{#if plugs.length}
	<!-- grid-cols-1: without it the only column grows to the widest card and leaves the screen on a phone. -->
	<ul class="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
		{#each plugs as p (p.id)}
			{@const on = p.online && p.output === true}
			<li
				id="enchufe-{p.id}"
				class="rounded-xl border p-4 {on
					? 'border-amber-500/60 bg-amber-500/10'
					: 'border-zinc-800 bg-zinc-900/40'}"
			>
				<div class="flex items-center gap-2">
					<form
						method="post"
						action="?/switch"
						class="min-w-0 flex-1"
						use:enhance={async ({ formData }) => {
							busy = p.id;
							// Through its satellite (#643): signed here, if this device is given to it.
							const signed = await signedSwitch(p, !on);
							if (signed) formData.set('signed', signed);
							return async ({ update }) => {
								await update();
								busy = null;
							};
						}}
					>
						<input type="hidden" name="id" value={p.id} />
						<input type="hidden" name="on" value={String(!on)} />
						<button
							disabled={!p.online || p.paused || p.locked || needsDevice(p) || busy === p.id}
							title={needsDevice(p)
								? 'Su satélite solo obedece a los aparatos dados de alta: da de alta este arriba'
								: undefined}
							class="flex w-full items-center gap-4 rounded-lg text-left disabled:cursor-not-allowed"
							aria-label="{on ? 'Apagar' : 'Encender'} {p.name}"
						>
							<span class="text-4xl {on ? '' : 'opacity-60 grayscale'}" aria-hidden="true"
								>{PLUG_KINDS[p.kind].icon}</span
							>
							<span class="min-w-0 flex-1">
								<span class="block truncate text-lg font-semibold">{p.name}</span>
								<span class="block text-sm {p.online ? 'text-zinc-300' : 'text-zinc-500'}"
									>{stateText(p)}{p.locked ? ' · con candado' : ''}</span
								>
								{#if p.online && !p.paused && !p.heatUntil}
									{@const cause = causeText(p.lastSwitch, p.output)}
									{#if cause}
										<!-- What switched it (plug-cause.ts): a rule, its schedule, by hand… -->
										<span class="mt-0.5 block text-xs text-zinc-400">{cause.text}</span>
										{#if cause.why}
											<span class="block text-xs text-zinc-500">Porque {cause.why}</span>
										{/if}
									{/if}
								{/if}
							</span>
							{#if p.online && !p.paused}
								<span
									class="shrink-0 rounded-full px-4 py-2 text-sm font-semibold {p.locked
										? 'bg-zinc-800 text-zinc-500'
										: on
											? 'bg-amber-500 text-zinc-950'
											: 'bg-zinc-800 text-zinc-200'}"
								>
									{busy === p.id ? '…' : on ? 'Apagar' : 'Encender'}
								</span>
							{/if}
						</button>
					</form>
					{#if !p.waiting}
						<!-- The padlock: against switching it off by a slip (an office computer, measured only). -->
						<form method="post" action="?/lock" use:enhance>
							<input type="hidden" name="id" value={p.id} />
							<input type="hidden" name="locked" value={String(!p.locked)} />
							<button
								class="shrink-0 rounded-full p-2 text-xl {p.locked
									? 'bg-zinc-800'
									: 'opacity-40 grayscale hover:opacity-80'}"
								aria-pressed={p.locked}
								aria-label="{p.locked ? 'Quitar el candado a' : 'Poner candado a'} {p.name}"
								title={p.locked
									? 'Con candado: no se enciende ni se apaga desde aquí ni por voz. Toca para quitarlo.'
									: 'Poner candado, para no encenderlo ni apagarlo sin querer'}
								>{p.locked ? '🔒' : '🔓'}</button
							>
						</form>
					{/if}
				</div>
				{#if p.online && !p.relayed}
					<!-- Straight to Seilide (#643): whoever broke into it could do anything with the plug. -->
					<div class="mt-3 rounded-lg border border-amber-700/50 bg-amber-950/30 p-3 text-sm">
						<p class="text-amber-200">Va directo a Seilide, sin pasar por un satélite de casa.</p>
						{#if data.satellites}
							<form
								method="post"
								action="?/toSatellite"
								use:enhance={() => {
									busy = p.id;
									return async ({ update }) => {
										await update();
										busy = null;
									};
								}}
								class="mt-2"
							>
								<input type="hidden" name="id" value={p.id} />
								<button disabled={busy === p.id} class="text-amber-400 hover:text-amber-300"
									>{busy === p.id ? 'Pasando…' : 'Pasar al satélite'}</button
								>
							</form>
						{:else}
							<p class="mt-1 text-zinc-400">Hace falta un satélite de voz en casa.</p>
						{/if}
						{#if form && 'moveProblem' in form && form.moveProblem === p.id}
							<p class="mt-2 text-red-300">{form.problem}</p>
						{/if}
					</div>
				{/if}
				{#if form && 'moved' in form && form.moved === p.id && !p.relayed}
					<p class="mt-3 text-sm text-emerald-300">
						✓ Hecho: se reinicia y vuelve a conectarse por el satélite en unos segundos.
					</p>
				{/if}
				{#if p.relayed}
					<!-- Whether Seilide may do it alone (#643): kept by its satellite, changed only signed. -->
					<form
						method="post"
						action="?/permit"
						class="mt-3 flex flex-wrap items-center gap-2 text-sm"
						use:enhance={async ({ formData, cancel }) => {
							const order =
								p.satellite && p.deviceId
									? await signOrder(p.satellite, p.deviceId, 'Satelite.Permiso', { auto: !p.auto })
									: null;
							if (!order) return cancel();
							formData.set('signed', JSON.stringify(order));
							busy = p.id;
							return async ({ update }) => {
								await update();
								busy = null;
							};
						}}
					>
						<input type="hidden" name="id" value={p.id} />
						<span class={p.auto ? 'text-zinc-300' : 'text-zinc-400'}
							>{p.auto
								? '🤖 Seilide puede hacerlo solo: horarios, reglas, voz'
								: '🔐 Solo con un aparato dado de alta'}</span
						>
						{#if canSign(p)}
							<button
								disabled={busy === p.id}
								class="rounded-full bg-zinc-800 px-3 py-1 text-zinc-200 hover:bg-zinc-700"
								>{p.auto ? 'Quitárselo' : 'Dejar que lo haga solo'}</button
							>
						{/if}
					</form>
					{#if form && 'permitProblem' in form && form.permitProblem === p.id}
						<p class="mt-2 text-sm text-red-300">{form.problem}</p>
					{/if}
				{/if}
				{#if canTime(p) && !needsDevice(p)}
					<!-- Its timer (#396): the plug's own, so it happens without Seilide. -->
					<form
						method="post"
						action="?/timer"
						use:enhance={async ({ formData }) => {
							busy = p.id;
							// Signed as the server will do it (#643): «Quitar», as it is; a timer, on and back.
							const minutes = Number(formData.get('minutes') ?? 0);
							const signed = minutes
								? await signedSwitch(p, true, minutes * 60)
								: await signedSwitch(p, p.output === true);
							if (signed) formData.set('signed', signed);
							return async ({ update }) => {
								await update();
								busy = null;
							};
						}}
						class="mt-3 flex flex-wrap items-center gap-2 text-sm"
					>
						<input type="hidden" name="id" value={p.id} />
						{#if p.timerUntil}
							<input type="hidden" name="on" value={String(p.output)} />
							<span class="text-zinc-300"
								>⏲️ Se {p.output ? 'apaga' : 'enciende'} a las {hourFormat.format(
									new Date(p.timerUntil)
								)}</span
							>
							<button
								disabled={busy === p.id}
								class="rounded-full bg-zinc-800 px-3 py-1 text-zinc-200 hover:bg-zinc-700"
								>Quitar</button
							>
						{:else}
							<span class="text-zinc-400"
								>⏲️ {p.output ? 'Apagar dentro de' : 'Encender durante'}</span
							>
							{#each TIMER_MINUTES as m (m)}
								<button
									name="minutes"
									value={m}
									disabled={busy === p.id}
									class="rounded-full bg-zinc-800 px-3 py-1 text-zinc-200 hover:bg-zinc-700"
									>{timerLabel(m)}</button
								>
							{/each}
						{/if}
					</form>
				{/if}
				{#if form && 'switchProblem' in form && form.switchProblem === p.id}
					<p class="mt-2 text-sm text-red-300">{form.problem}</p>
				{/if}
				{#if signProblem?.id === p.id}
					<p class="mt-2 text-sm text-red-300">{signProblem.text}</p>
				{/if}

				{#if !p.waiting}
					<dl class="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
						<div>
							<dt class="text-xs text-zinc-500">Ahora</dt>
							<dd>{p.power === null ? '—' : powerText(p.power)}</dd>
						</div>
						<div>
							<dt class="text-xs text-zinc-500">Hoy</dt>
							<dd>{energyText(p.todayWh)}</dd>
							{#if euros(p.todayEuros)}<dd class="text-xs text-zinc-400">
									{euros(p.todayEuros)}
								</dd>{/if}
						</div>
						<div>
							<dt class="text-xs text-zinc-500">Este mes</dt>
							<dd>{energyText(p.monthWh)}</dd>
							{#if euros(p.monthEuros)}<dd class="text-xs text-zinc-400">
									{euros(p.monthEuros)}
								</dd>{/if}
						</div>
					</dl>

					<div class="mt-4 border-t border-zinc-800 pt-3 text-sm">
						{#if p.relayed && !p.auto}
							<p class="mb-2 text-xs text-zinc-500">
								Los horarios y la pausa los firma este aparato al cambiarlos. Lo que Seilide hace
								solo a su hora (acabar el calentón tras la pausa, «que no se encienda esta tarde»),
								las reglas y la voz, solo si le dejas hacerlo solo.
							</p>
						{/if}
						{#if p.schedules.length}
							<ul class="mb-2 space-y-1">
								{#each p.schedules as sch (sch.id)}
									<li class="flex items-center gap-2">
										<span class="min-w-0 flex-1 {p.paused ? 'text-zinc-500 line-through' : ''}"
											>⏰ {scheduleText(sch)}</span
										>
										<form method="post" action="?/unschedule" use:enhance={thenSign}>
											<input type="hidden" name="id" value={p.id} />
											<input type="hidden" name="scheduleId" value={sch.id} />
											<button
												class="px-2 text-zinc-500 hover:text-red-400"
												aria-label="Quitar el horario {scheduleText(sch)}">✕</button
											>
										</form>
									</li>
								{/each}
							</ul>
						{/if}
						{#if p.skipFrom && p.skipUntil}
							<!-- «Que no se encienda solo esta tarde» (#557), by voice or Preguntar. -->
							<div class="mb-2 flex items-center gap-2 text-amber-300">
								<!-- On through it instead (#741): «esta noche de 1:00 a 5:00 en vez de su horario». -->
								<span class="min-w-0 flex-1"
									>{#if p.skipOn}🔁 Encendido de {skipFormat.format(new Date(p.skipFrom))} a {skipFormat.format(
											new Date(p.skipUntil)
										)}, en vez de su horario{:else}⏭ No se enciende solo de {skipFormat.format(
											new Date(p.skipFrom)
										)} a {skipFormat.format(new Date(p.skipUntil))}{/if}</span
								>
								<form method="post" action="?/unskip" use:enhance={thenSign}>
									<input type="hidden" name="id" value={p.id} />
									<button class="px-2 text-zinc-400 hover:text-white">Quitar</button>
								</form>
							</div>
						{/if}
						{#if scheduling === p.id}
							<form
								method="post"
								action="?/schedule"
								use:enhance={() =>
									async ({ result, update }) => {
										if (result.type === 'success') {
											scheduling = null;
											proposed = null;
											if (result.data?.sign) await applySigned(result.data.sign as ScheduleTarget);
										}
										await update();
									}}
								class="space-y-3"
							>
								<input type="hidden" name="id" value={p.id} />
								<fieldset class="flex flex-wrap gap-1">
									<legend class="sr-only">Días</legend>
									{#each WEEK as w (w.day)}
										<label class="cursor-pointer">
											<input
												type="checkbox"
												name="days"
												value={w.day}
												checked={proposed ? proposed.days.includes(w.day) : true}
												class="peer sr-only"
											/>
											<span
												title={w.name}
												class="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800 text-sm peer-checked:bg-amber-500 peer-checked:font-semibold peer-checked:text-zinc-950 peer-focus-visible:ring-2 peer-focus-visible:ring-amber-400"
												>{w.short}</span
											>
										</label>
									{/each}
								</fieldset>
								<div class="flex flex-wrap items-center gap-2">
									<label class="flex items-center gap-2 whitespace-nowrap"
										>Enciende a las
										<input
											type="time"
											name="start"
											required
											value={proposed?.start ?? '07:00'}
											class="{field} w-auto py-1"
										/></label
									>
									<label class="flex items-center gap-2 whitespace-nowrap"
										>y apaga a las
										<input
											type="time"
											name="end"
											required
											value={proposed?.end ?? '08:00'}
											class="{field} w-auto py-1"
										/></label
									>
								</div>
								{#if form && 'scheduleProblem' in form && form.scheduleProblem === p.id}
									<p class="text-red-300">{form.problem}</p>
								{/if}
								<div class="flex gap-2">
									<button class={primary}>Guardar</button>
									<button
										type="button"
										class={secondary}
										onclick={() => {
											scheduling = null;
											proposed = null;
										}}>Cancelar</button
									>
								</div>
							</form>
						{:else if p.schedules.length < MAX_SCHEDULES && !p.locked}
							<button
								class="text-amber-400 hover:text-amber-300"
								onclick={() => {
									scheduling = p.id;
									proposed = null;
								}}>＋ Añadir horario</button
							>
						{/if}

						{#if p.kind === 'termo' && !p.locked}
							<form
								method="post"
								action="?/pause"
								use:enhance={thenSign}
								class="mt-3 flex flex-wrap items-center gap-3"
							>
								<input type="hidden" name="id" value={p.id} />
								<input type="hidden" name="paused" value={String(!p.paused)} />
								<button class={secondary}>{p.paused ? 'Quitar la pausa' : 'Poner en pausa'}</button>
								<span class="text-xs text-zinc-500"
									>{p.paused
										? 'Apagado y sin horarios hasta que la quites.'
										: 'Para el verano o las vacaciones: apagado y sin horarios.'}</span
								>
							</form>
							{#if form && 'pausedId' in form && form.pausedId === p.id && form.heats}
								<p class="mt-2 rounded-md bg-amber-950/60 px-3 py-2 text-amber-200">
									Ha pasado mucho tiempo parado: se calienta 4 horas seguidas contra la legionela, y
									luego vuelven los horarios. Para que sirva, el termostato del termo tiene que
									estar a 60 °C o más.
								</p>
							{/if}
						{/if}
					</div>
				{/if}

				{#if editing === p.id}
					<form
						{@attach shownForm('end')}
						method="post"
						action="?/save"
						use:enhance={() =>
							async ({ update }) => {
								editing = null;
								await update();
							}}
						class="mt-4 space-y-2"
					>
						<input type="hidden" name="id" value={p.id} />
						<input
							name="name"
							value={p.name}
							maxlength={MAX_PLUG_NAME}
							aria-label="Nombre"
							class={field}
						/>
						<select name="kind" value={p.kind} aria-label="Qué hay enchufado" class={select}>
							{#each kinds as [kind, k] (kind)}
								<option value={kind}>{k.icon} {k.label}</option>
							{/each}
						</select>
						<div class="flex flex-wrap gap-2">
							<button class={primary}>Guardar</button>
							<button type="button" class={secondary} onclick={() => (editing = null)}
								>Cancelar</button
							>
						</div>
					</form>
					<form
						method="post"
						action="?/notices"
						use:enhance={() =>
							async ({ update }) =>
								update({ reset: false })}
						class="mt-4 space-y-2 border-t border-zinc-800 pt-3 text-sm"
					>
						<input type="hidden" name="id" value={p.id} />
						<p class="font-medium">Avisos</p>
						<label class="flex items-center gap-2">
							<input type="checkbox" name="done" checked={p.notices.done} class="rounded" />
							Cuando acabe (lavadora, lavavajillas…)
						</label>
						<label class="flex items-center gap-2">
							<input type="checkbox" name="stopped" checked={p.notices.stopped} class="rounded" />
							Si deja de funcionar 3 horas (nevera, congelador)
						</label>
						<label class="flex items-center gap-2">
							<input type="checkbox" name="offline" checked={p.notices.offline} class="rounded" />
							Si se queda sin conexión media hora (luz o wifi)
						</label>
						<label class="flex flex-wrap items-center gap-2">
							<input
								type="checkbox"
								name="longOn"
								checked={p.notices.onHours !== null}
								class="rounded"
							/>
							Si lleva encendido más de
							<input
								type="number"
								name="onHours"
								min="1"
								max={MAX_ON_HOURS}
								value={p.notices.onHours ?? 1}
								aria-label="Horas"
								class="w-16 rounded-md border-zinc-700 bg-zinc-900 py-0.5 text-zinc-100"
							/>
							h
						</label>
						<label class="flex items-center gap-2">
							<input type="checkbox" name="aloud" checked={p.notices.aloud} class="rounded" />
							Decirlo también en casa, por los altavoces
						</label>
						{#if form && 'noticesProblem' in form && form.noticesProblem === p.id}
							<p class="text-red-300">{form.problem}</p>
						{/if}
						<div class="flex items-center gap-3">
							<button class={secondary}>Guardar avisos</button>
							{#if form && 'noticesSaved' in form && form.noticesSaved === p.id}
								<span class="text-emerald-300">✓ Guardado</span>
							{/if}
						</div>
						<p class="text-xs text-zinc-500">
							Llegan al Buzón y al móvil de los adultos de la familia.
						</p>
					</form>
					<form
						method="post"
						action="?/powerOn"
						use:enhance={thenSignPowerOn}
						class="mt-4 space-y-2 border-t border-zinc-800 pt-3 text-sm"
					>
						<input type="hidden" name="id" value={p.id} />
						<label class="flex flex-wrap items-center gap-2">
							<span class="font-medium">Al volver la luz</span>
							<select name="powerOn" value={p.powerOn} class={select}>
								{#each Object.entries(POWER_ON) as [key, option] (key)}
									<option value={key}>{option.label}</option>
								{/each}
							</select>
							<button class={secondary}>Guardar</button>
						</label>
						{#if p.online && p.powerOnNow !== null && p.powerOnNow !== p.powerOn}
							<p class="text-amber-300">
								El enchufe aún tiene «{powerOnLabel(p.powerOnNow)}»: pulsa Guardar para ponérselo.
							</p>
						{/if}
						{#if powerOnProblem?.id === p.id}
							<p class="text-red-300">{powerOnProblem.text}</p>
						{:else if form && 'powerOnProblem' in form && form.powerOnProblem === p.id}
							<p class="text-red-300">{form.problem}</p>
						{:else if form && 'powerOnSaved' in form && form.powerOnSaved === p.id}
							<p class="text-emerald-300">✓ Guardado</p>
						{/if}
						<p class="text-xs text-zinc-500">
							Tras un corte de luz. Se guarda en el propio enchufe: sirve sin internet.
						</p>
					</form>
					{#if p.ip}
						<!-- Who runs the family: the plug's own page, in the home's wifi. -->
						<details class="mt-4 text-sm">
							<summary class="cursor-pointer text-zinc-400">Avanzado</summary>
							<p class="mt-2">
								<a
									href="http://{p.ip}/"
									target="_blank"
									rel="noopener noreferrer"
									class="text-amber-400 hover:underline">Abrir el enchufe ({p.ip}) ↗</a
								>
							</p>
							<p class="mt-1 text-xs text-zinc-500">
								Su propia página, la del Shelly: solo desde la wifi de casa. Ahí se puede cambiar
								todo, también desconectarlo de Seilide: mejor no tocar si no sabes qué es.
							</p>
						</details>
					{/if}
					<div class="mt-4 flex flex-wrap items-center gap-4 border-t border-zinc-800 pt-3">
						<ConfirmForm
							action="?/renew"
							fields={{ id: p.id, kind: p.kind }}
							label="Nueva dirección"
							question="¿Darle una dirección nueva? La de ahora deja de valer y hay que pegar la nueva en el enchufe."
							yes="Sí, nueva"
							class="text-sm text-zinc-400 hover:text-white"
						/>
						<ConfirmForm
							action="?/remove"
							fields={{ id: p.id }}
							label="Quitar"
							question="¿Quitar este enchufe? Se pierde lo que ha gastado. Si está conectado, se le dice que deje de conectarse."
							yes="Sí, quitar"
							class="text-sm text-zinc-500 hover:text-red-400"
						/>
					</div>
				{:else}
					<div class="mt-3 flex items-center justify-end gap-3 text-sm">
						{#if p.waiting}
							<ConfirmForm
								action="?/renew"
								fields={{ id: p.id, kind: p.kind }}
								label="Ver cómo conectarlo"
								question="Para verlo otra vez hace falta una dirección nueva; la anterior deja de valer. ¿Seguimos?"
								yes="Sí"
								class="text-amber-400 hover:text-amber-300"
							/>
						{/if}
						<button class="text-zinc-400 hover:text-white" onclick={() => (editing = p.id)}
							>Cambiar</button
						>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if plugs.length}
	<form
		method="post"
		action="?/price"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
		class="mb-8 space-y-2 text-sm"
	>
		<p class="text-zinc-400">
			{#if data.price}
				Precio del kWh: {kwhPriceText(data.price)}.
			{:else}
				Sin precio del kWh: sube la última factura de la luz a Gastos y se saca de ella, o ponlo
				aquí.
			{/if}
		</p>
		<div class="flex flex-wrap items-center gap-2">
			<label for="precio" class="text-zinc-400">A mano</label>
			<input
				id="precio"
				name="price"
				inputmode="decimal"
				value={manualText}
				placeholder={data.price ? 'el de la factura' : '0,25'}
				class="w-36 rounded-md border-zinc-700 bg-zinc-900 py-1 text-zinc-100 focus:border-amber-400 focus:ring-amber-400"
			/>
			<span class="text-zinc-400">€/kWh</span>
			<button class={secondary}>Guardar</button>
			{#if form && 'priced' in form}<span class="text-emerald-300">✓ Guardado</span>{/if}
		</div>
		<p class="text-xs text-zinc-500">
			Puesto a mano, gana a la factura; vacío, se usa la última factura de la luz.
		</p>
	</form>
{/if}

{#if data.satellites && plugs.some((p) => p.relayed)}
	<AltaAparato {devices} enrolment={data.enrolment} pages={data.pages} onchange={loadDevices} />
{/if}

<ReglasSatelite states={data.satelliteRules} {devices} />

{#snippet byHand()}
	<form method="post" action="?/add" use:enhance class="space-y-2">
		<input
			name="name"
			maxlength={MAX_PLUG_NAME}
			placeholder="Su nombre: «Lámpara del salón», «Lavadora»…"
			aria-label="Nombre"
			class={field}
		/>
		<div class="flex flex-wrap items-center gap-2">
			<select name="kind" aria-label="Qué hay enchufado" class={select}>
				{#each kinds as [kind, k] (kind)}
					<option value={kind}>{k.icon} {k.label}</option>
				{/each}
			</select>
			<button class={primary}>Añadir</button>
		</div>
	</form>
{/snippet}

{#if data.satellites}
	<section class={section}>
		<h2 class="mb-1 font-semibold">{plugs.length ? 'Añadir otro enchufe' : 'Añadir un enchufe'}</h2>
		<p class="mb-3 text-sm text-zinc-400">
			{data.satellites === 1 ? 'El satélite busca' : 'Los satélites buscan'} los enchufes Shelly de la
			wifi de casa y los deja conectados a Seilide.
		</p>
		<form
			method="post"
			action="?/search"
			use:enhance={() => {
				searching = true;
				return async ({ result }) => {
					searching = false;
					if (result.type === 'success') found = (result.data?.search as Search) ?? null;
				};
			}}
		>
			<button class={primary} disabled={searching}>
				{searching ? 'Buscando… (unos segundos)' : '🔎 Buscar enchufes'}
			</button>
		</form>

		{#if found}
			{#if found.silent.length}
				<p class="mt-3 text-sm text-amber-300">
					No contesta: {found.silent.join(', ')}. Puede que esté apagado o sin actualizar.
				</p>
			{/if}
			{#if !found.found.length}
				<p class="mt-3 text-sm text-zinc-400">
					No se ve ningún enchufe Shelly. Comprueba que está enchufado y en la wifi de casa.
				</p>
			{:else}
				<ul class="mt-4 space-y-3">
					{#each found.found as f (f.deviceId)}
						<li class="rounded-md border border-zinc-800 p-3">
							<p class="text-sm">
								<span class="font-medium">Shelly {f.model}</span>
								<span class="text-zinc-500">· {f.deviceId.slice(-6)} · {f.ip}</span>
							</p>
							{#if f.added}
								<p class="mt-1 text-sm text-zinc-400">Ya está: {f.added}</p>
							{:else if f.auth}
								<p class="mt-1 text-sm text-zinc-400">
									Tiene contraseña: quítasela un momento en su página y busca otra vez, o conéctalo
									a mano.
								</p>
							{:else}
								{#if f.elsewhere}
									<p class="mt-1 text-sm text-amber-300">
										Ya se conecta a otro sitio: si lo añades, pasa a conectarse a Seilide.
									</p>
								{/if}
								<form
									method="post"
									action="?/addFound"
									use:enhance={() => {
										adding = f.deviceId;
										return async ({ result, update }) => {
											adding = null;
											if (result.type === 'success' && found)
												found = {
													...found,
													found: found.found.map((x) =>
														x.deviceId === f.deviceId ? { ...x, added: 'añadido ahora' } : x
													)
												};
											await update();
										};
									}}
									class="mt-2 space-y-2"
								>
									<input type="hidden" name="satelliteId" value={f.satelliteId} />
									<input type="hidden" name="deviceId" value={f.deviceId} />
									<input type="hidden" name="ip" value={f.ip} />
									<input
										name="name"
										maxlength={MAX_PLUG_NAME}
										placeholder="Su nombre: «Lámpara del salón»…"
										aria-label="Nombre"
										class={field}
									/>
									<div class="flex flex-wrap items-center gap-2">
										<select name="kind" aria-label="Qué hay enchufado" class={select}>
											{#each kinds as [kind, k] (kind)}
												<option value={kind}>{k.icon} {k.label}</option>
											{/each}
										</select>
										<button class={primary} disabled={adding !== null}>
											{adding === f.deviceId ? 'Conectando…' : 'Añadir'}
										</button>
									</div>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		{/if}

		{#if form && 'connecting' in form && form.connecting}
			<p class="mt-3 text-sm text-emerald-300">
				Listo: el enchufe se está reiniciando y sale conectado en unos segundos.
			</p>
		{/if}
	</section>
{:else}
	<section class={section}>
		<h2 class="mb-3 font-semibold">{plugs.length ? 'Añadir otro enchufe' : 'Añadir un enchufe'}</h2>
		{@render byHand()}
	</section>
{/if}
