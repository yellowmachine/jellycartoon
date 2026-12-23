<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import ConfirmForm from 'comun/components/ConfirmForm.svelte';
	import GuideLink from '#lib/components/GuideLink.svelte';
	import HereCard from '#lib/components/HereCard.svelte';
	import {
		EMERGENCY_NUMBER,
		MAX_CONTACT_NAME,
		MAX_CONTACT_NOTE,
		MAX_CONTACT_PHONE,
		PUBLIC_NUMBERS,
		type EmergencyContact,
		type FamilyNumbers
	} from '#lib/emergency.ts';
	import { freshNumbers, keptNumbers } from '#lib/emergency-kept.ts';
	import { numberText, telHref } from '#lib/sim-number.ts';
	import { field, primary, secondary, section } from '#lib/styles.ts';

	/**
	 * Emergencias (#794): 112, where this device is, the family's numbers and a few public ones. It
	 * opens with no network (offline-pages.ts): the family's, from the device, and then the server's.
	 */
	const userId = $derived(page.data.user?.id ?? '');
	const adult = $derived(Boolean(page.data.family && !page.data.family.kid));

	let numbers = $state<FamilyNumbers | null>(null);
	/** Neither kept nor answered. */
	let missing = $state(false);
	/** The one being changed; `new`, another. */
	let editing = $state<number | 'new' | null>(null);
	/** What was wrong with what was sent. */
	let problem = $state<string | null>(null);

	function edit(which: typeof editing) {
		problem = null;
		editing = which;
	}

	async function refresh() {
		const fresh = await freshNumbers(userId);
		if (fresh) numbers = fresh;
		missing = !numbers;
	}
	onMount(() => {
		numbers = keptNumbers(userId);
		void refresh();
	});

	/** Removed by ConfirmForm, which updates the page: asked again. */
	$effect(() => {
		if (page.form) void untrack(refresh);
	});

	const saved =
		() =>
		async ({
			result,
			update
		}: {
			result: { type: string; data?: Record<string, unknown> };
			update: (o?: { reset?: boolean }) => Promise<void>;
		}) => {
			// Offline or a server error: said here, with what was written still there.
			if (result.type === 'error') return void (problem = 'No se pudo guardar: ¿hay conexión?');
			const done = result.type === 'success';
			await update({ reset: done });
			problem = result.type === 'failure' ? String(result.data?.problem ?? '') : null;
			if (!done) return;
			editing = null;
			await refresh();
		};
</script>

<svelte:head>
	<title>Emergencias · Seilide</title>
</svelte:head>

<svelte:window ononline={refresh} />

{#snippet call(name: string, phone: string, about: string | null)}
	<a
		href={telHref(phone)}
		class="flex min-w-0 flex-1 items-center gap-3 rounded-lg bg-zinc-900 px-4 py-3 hover:bg-zinc-800"
	>
		<span class="min-w-0 flex-1">
			<span class="block font-medium">{name}</span>
			{#if about}<span class="block text-sm text-zinc-400">{about}</span>{/if}
		</span>
		<span class="shrink-0 text-lg font-semibold whitespace-nowrap text-green-400 tabular-nums"
			>{numberText(phone)}</span
		>
	</a>
{/snippet}

{#snippet contactForm(c: EmergencyContact | null)}
	<form method="post" action="?/save" use:enhance={saved} class="flex w-full flex-col gap-3">
		{#if c}<input type="hidden" name="id" value={c.id} />{/if}
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="text-sm">
				De quién es
				<input
					name="name"
					value={c?.name ?? ''}
					required
					maxlength={MAX_CONTACT_NAME}
					placeholder="Centro de salud, seguro del hogar…"
					class="{field} mt-1"
				/>
			</label>
			<label class="text-sm">
				Teléfono
				<input
					name="phone"
					type="tel"
					value={c?.phone ?? ''}
					required
					maxlength={MAX_CONTACT_PHONE}
					class="{field} mt-1"
				/>
			</label>
		</div>
		<label class="text-sm">
			Nota, si quieres
			<input
				name="note"
				value={c?.note ?? ''}
				maxlength={MAX_CONTACT_NOTE}
				placeholder="De 8 a 15 h"
				class="{field} mt-1"
			/>
		</label>
		{#if problem}<p class="text-sm text-red-400">{problem}</p>{/if}
		<div class="flex gap-2">
			<button class={primary}>Guardar</button>
			<button type="button" class={secondary} onclick={() => edit(null)}>Cancelar</button>
		</div>
	</form>
{/snippet}

<h1 class="mb-4 text-2xl font-bold">
	Emergencias<GuideLink page="emergencias" label="Emergencias" />
</h1>

<a
	href={telHref(EMERGENCY_NUMBER)}
	class="mb-4 block rounded-2xl bg-red-700 px-4 py-5 text-center text-white hover:bg-red-600"
>
	<span class="block text-4xl font-bold">{EMERGENCY_NUMBER}</span>
	<span class="block">Ambulancia, bomberos y policía. Gratis, a todas horas.</span>
</a>

<div class="mb-8"><HereCard auto={false} /></div>

<a href="/emergencias/salud" class="mb-8 block rounded-lg bg-zinc-900 px-4 py-3 hover:bg-zinc-800">
	<span class="block font-medium">Fichas de salud</span>
	<span class="block text-sm text-zinc-400"
		>Alergias, medicación y lo que preguntan, para leérselo al 112. Con conexión.</span
	>
</a>

<section class={section}>
	<h2 class="mb-3 font-semibold">Los nuestros</h2>
	{#if numbers}
		<ul class="flex flex-col gap-2">
			{#each numbers.contacts as c (c.id)}
				<li class="flex flex-wrap items-center gap-x-3 gap-y-1">
					{#if editing === c.id}
						{@render contactForm(c)}
					{:else}
						{@render call(c.name, c.phone, c.note)}
						{#if adult}
							<span class="flex w-full justify-end gap-3 sm:w-auto">
								<button
									class="text-sm text-zinc-400 hover:text-white"
									aria-label="Cambiar {c.name}"
									onclick={() => edit(c.id)}>Cambiar</button
								>
								<ConfirmForm
									action="?/delete"
									fields={{ id: c.id }}
									label="Quitar"
									question="¿Quitar «{c.name}»?"
									yes="Sí, quitar"
									class="text-sm text-zinc-500 hover:text-red-400"
								/>
							</span>
						{/if}
					{/if}
				</li>
			{/each}
			{#each numbers.cars as c (c.name)}
				<li class="flex">
					{@render call(
						`Seguro del coche: ${c.name}`,
						c.phone,
						c.insurer ? `Asistencia, ${c.insurer}` : 'Asistencia'
					)}
				</li>
			{/each}
		</ul>
		{#if !numbers.contacts.length && !numbers.cars.length}
			<p class="text-sm text-zinc-400">
				{adult
					? 'El centro de salud, el seguro del hogar, los abuelos… Los ven también los peques.'
					: 'Aún no hay ninguno.'}
			</p>
		{/if}
	{:else if missing}
		<p class="text-sm text-zinc-400">
			No llegan los de la familia: sin conexión, solo salen si este aparato ya los tenía.
		</p>
	{/if}
	{#if adult}
		<div class="mt-3">
			{#if editing === 'new'}
				{@render contactForm(null)}
			{:else}
				<button class={secondary} onclick={() => edit('new')}>+ Teléfono</button>
			{/if}
		</div>
	{/if}
</section>

<section class={section}>
	<h2 class="mb-3 font-semibold">Públicos</h2>
	<ul class="flex flex-col gap-2">
		{#each PUBLIC_NUMBERS as n (n.number)}
			<li class="flex">{@render call(n.name, n.number, n.about)}</li>
		{/each}
	</ul>
	<p class="mt-3 text-sm text-zinc-400">Son de España. Si dudas a cuál llamar, al 112.</p>
</section>
