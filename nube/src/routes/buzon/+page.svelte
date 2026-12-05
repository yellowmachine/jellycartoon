<script lang="ts">
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import GastoPropuesto from '#lib/components/GastoPropuesto.svelte';
	import { field, primary, secondary, section } from '#lib/styles.ts';
	import { actSaid } from '#lib/rules.ts';
	import { effectSaid } from '#lib/order-said.ts';
	import { highlightPizca } from '#lib/pizca/highlight.ts';

	const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
	import type { PageProps } from './$types';

	/**
	 * Tu Buzón (#331): lo que te ha avisado la app (la Agenda, las alarmas, la medicación, los
	 * deberes, la voz, tus reglas), los recados que te dejan y lo que Seilide propone recordar o
	 * apuntar, lo último arriba; y para dejar uno a alguien de la familia. Solo lo ves tú.
	 */
	let { data, form }: PageProps = $props();

	const unread = $derived(data.items.filter((n) => !n.readAt).length);
	const when = (d: Date) => {
		const day = d.toDateString() === new Date().toDateString();
		return d.toLocaleString('es-ES', {
			...(day ? {} : { weekday: 'short', day: 'numeric', month: 'short' }),
			hour: '2-digit',
			minute: '2-digit'
		});
	};
	/** A link out of Seilide (a map, #550): opened apart. */
	const elsewhere = (url: string) => {
		try {
			return new URL(url, page.url.href).origin !== page.url.origin;
		} catch {
			return false;
		}
	};

	const KIND: Record<string, string> = {
		agenda: 'Agenda',
		alarma: 'Alarma',
		medicacion: 'Medicación',
		deberes: 'Deberes',
		voz: 'La voz',
		recado: 'Recado',
		regla: 'Regla',
		propuesta: 'Propuesta',
		aprendido: 'Lo aprendido',
		ia: 'La IA',
		enchufe: 'Enchufes',
		espacio: 'Espacio',
		energia: 'Energía',
		ubicacion: 'Ubicación',
		resumen: 'Resumen'
	};
</script>

<!-- A proposal's Pizca code (#711), coloured as Ruby: to see what the AI understood, while Pizca is young. -->
{#snippet pizca(code: string)}
	<details class="mt-1 text-xs">
		<summary class="cursor-pointer text-zinc-500">Código Pizca</summary>
		<div
			class="mt-1 overflow-x-auto rounded bg-zinc-950 p-2 font-mono leading-snug whitespace-pre text-zinc-200"
		>
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- every piece escaped by highlightPizca. -->
			{@html highlightPizca(code.trim())}
		</div>
	</details>
{/snippet}

<svelte:head>
	<title>Buzón · Seilide</title>
</svelte:head>

<div class="mx-auto max-w-2xl">
	<div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
		<h1 class="text-2xl font-bold">Buzón</h1>
		{#if unread}
			<form method="post" action="?/readAll" use:enhance>
				<button class="text-sm text-amber-400 hover:underline">Marcar todo como leído</button>
			</form>
		{/if}
	</div>

	<section class={section}>
		{#if data.items.length}
			<ul class="flex flex-col divide-y divide-zinc-800">
				{#each data.items as n (n.id)}
					<li class="flex items-start gap-3 py-2">
						<div class="min-w-0 flex-1">
							<!-- A map (#550) opens apart: the maps app on a phone; the Buzón stays. -->
							<a
								href={n.url}
								target={elsewhere(n.url) ? '_blank' : undefined}
								rel={elsewhere(n.url) ? 'noopener' : undefined}
								class={['block hover:underline', n.readAt ? 'text-zinc-400' : 'font-semibold']}
							>
								{#if n.level === 'urgente'}<span class="text-red-400">¡Urgente! </span>{/if}
								{n.title}
							</a>
							{#if n.learned}
								<ul class="text-sm">
									{#each n.learned as l (l.id)}
										<li class="flex items-start gap-2">
											<span class={['flex-1', n.readAt ? 'text-zinc-500' : 'text-zinc-300']}
												>{l.text}</span
											>
											<form method="post" action="?/unlearn" use:enhance>
												<input type="hidden" name="id" value={n.id} />
												<input type="hidden" name="memory" value={l.id} />
												<button
													class="rounded px-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
													aria-label="Olvidar «{l.text}»">×</button
												>
											</form>
										</li>
									{:else}
										<li class="text-zinc-500">Nada: lo has quitado todo.</li>
									{/each}
								</ul>
							{:else}
								<p class={['text-sm', n.readAt ? 'text-zinc-500' : 'text-zinc-300']}>{n.body}</p>
							{/if}
							<p class="text-xs text-zinc-500">{KIND[n.kind] ?? n.kind} · {when(n.createdAt)}</p>
							{#if n.proposal?.type === 'gasto'}
								{@const waiting = data.expenses.find((x) => x.id === n.id)}
								{#if waiting}<GastoPropuesto {waiting} today={data.today} />{/if}
							{:else if n.proposal?.type === 'orden'}
								<!-- What an order said by voice would do (#711, phase 5): all or none. -->
								{@const p = n.proposal}
								{@const late = Date.parse(p.until) < Date.now()}
								<ul class="mt-1 list-disc pl-5 text-sm text-zinc-300">
									{#each p.effects as e, i (i)}
										<li>
											{capital(effectSaid(e))}
											{#if e.targets.length > 3}
												<details class="text-xs text-zinc-400">
													<summary>Ver las {e.targets.length}</summary>
													<ul class="pl-4">
														{#each e.targets as t (t.id)}<li>{t.label}</li>{/each}
													</ul>
												</details>
											{/if}
										</li>
									{/each}
								</ul>
								<p class="text-xs text-zinc-500">
									Lo pediste: «{p.said}». {late ? 'Ha caducado.' : ''}
								</p>
								{#if p.code}{@render pizca(p.code)}{/if}
								{#if !late}
									<form method="post" action="?/orden" use:enhance class="mt-1 flex gap-2">
										<input type="hidden" name="id" value={n.id} />
										<button name="yes" value="true" class={primary}>Hazlo todo</button>
										<button name="yes" value="false" class={secondary}>No</button>
									</form>
								{/if}
								{#if form && 'proposalId' in form && form.proposalId === n.id}
									<p class="text-sm text-red-400">{form.proposalProblem}</p>
								{/if}
							{:else if n.proposal?.type === 'plan'}
								<!-- What a rule wants to do only with a yes (#711): all or none, while in time. -->
								{@const p = n.proposal}
								{@const late = Date.parse(p.until) < Date.now()}
								<ul class="mt-1 list-disc pl-5 text-sm text-zinc-300">
									{#each p.steps as step, i (i)}
										<li>{capital(actSaid(step.act, true))}</li>
									{/each}
								</ul>
								{#if p.code}{@render pizca(p.code)}{/if}
								<p class="text-xs text-zinc-500">
									{capital(p.because)}.
									{late
										? 'Ha caducado.'
										: `Vale hasta las ${new Date(p.until).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.`}
								</p>
								{#if !late}
									<form method="post" action="?/plan" use:enhance class="mt-1 flex gap-2">
										<input type="hidden" name="id" value={n.id} />
										<button name="yes" value="true" class={primary}
											>{p.steps.length > 1 ? 'Hazlo todo' : 'Hazlo'}</button
										>
										<button name="yes" value="false" class={secondary}>No</button>
									</form>
								{/if}
								{#if form && 'proposalId' in form && form.proposalId === n.id}
									<p class="text-sm text-red-400">{form.proposalProblem}</p>
								{/if}
							{:else if n.proposal}
								{@const p = n.proposal}
								<p class="text-xs text-zinc-500">
									{p.because[0]?.toUpperCase()}{p.because.slice(1)}{p.type === 'cita'
										? `: ${p.day}${p.time ? `, ${p.time}` : ''}`
										: p.type !== 'regla' && p.untilDay
											? `, hasta el ${p.untilDay}`
											: ''}.
								</p>
								<form method="post" action="?/proposal" use:enhance class="mt-1 flex gap-2">
									<input type="hidden" name="id" value={n.id} />
									<button name="keep" value="true" class={primary}
										>{p.type === 'regla'
											? 'Sí, créala'
											: p.type === 'cita'
												? 'Añadir a la Agenda'
												: 'Guardar'}</button
									>
									<button name="keep" value="false" class={secondary}>No</button>
								</form>
								{#if form && 'proposalId' in form && form.proposalId === n.id}
									<p class="text-sm text-red-400">{form.proposalProblem}</p>
								{/if}
							{/if}
						</div>
						{#if !n.readAt && !n.proposal}
							<form method="post" action="?/read" use:enhance>
								<input type="hidden" name="id" value={n.id} />
								<button class={secondary}>Vale</button>
							</form>
						{/if}
						<form method="post" action="?/remove" use:enhance>
							<input type="hidden" name="id" value={n.id} />
							<button
								class="rounded px-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
								aria-label="Borrar «{n.title}»">×</button
							>
						</form>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-sm text-zinc-400">
				Nada todavía. Aquí quedan los avisos de la app y los recados que te dejen.
			</p>
		{/if}
	</section>

	{#if data.people.length}
		<section class={section}>
			<h2 class="mb-1 font-semibold">Dejar un recado</h2>
			<p class="mb-3 text-sm text-zinc-400">
				Le llega a su Buzón y a su móvil. También por voz: «Alexa, déjale un recado a…».
			</p>
			<form
				method="post"
				action="?/leave"
				use:enhance={() =>
					async ({ update }) =>
						update({ reset: true })}
				class="flex flex-col gap-3 text-sm"
			>
				<div class="flex flex-wrap gap-3">
					{#each data.people as p (p.id)}
						<label class="flex items-center gap-1">
							<input
								type="checkbox"
								name="to"
								value={p.id}
								class="rounded border-zinc-700 bg-zinc-900 text-amber-500"
							/>
							{p.name}
						</label>
					{/each}
				</div>
				<textarea
					name="text"
					required
					rows="2"
					maxlength={data.maxMessage}
					placeholder="Que compres pan al volver"
					class={field}></textarea>
				<div class="flex items-center gap-3">
					<button class={primary}>Dejar el recado</button>
					{#if form && 'left' in form}
						<span class="text-amber-400">✓ Dejado a {form.left}</span>
					{:else if form && 'problem' in form}
						<span class="text-red-400">{form.problem}</span>
					{/if}
				</div>
			</form>
		</section>
	{/if}
</div>
