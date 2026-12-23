<script lang="ts">
	import { enhance } from '$app/forms';
	import ConfirmForm from 'comun/components/ConfirmForm.svelte';
	import GuideLink from '#lib/components/GuideLink.svelte';
	import { dueDay } from '#lib/due.ts';
	import {
		ageText,
		BLOOD_TYPES,
		MAX_HEALTH_LINE,
		MAX_HEALTH_TEXT,
		toCopy,
		type HealthCard
	} from '#lib/health.ts';
	import { numberText, telHref } from '#lib/sim-number.ts';
	import { field, primary, secondary, section } from '#lib/styles.ts';
	import type { PageProps } from './$types';

	/**
	 * «Fichas de salud» (#797): each person's, to read to a doctor or to the 112. Allergies first,
	 * blood last. Only with network: nothing of it stays on the device.
	 */
	let { data }: PageProps = $props();
	type Person = PageProps['data']['people'][number];

	let editing = $state<string | null>(null);
	let problem = $state<string | null>(null);
	let copied = $state<string | null>(null);

	function edit(id: string | null) {
		problem = null;
		editing = id;
	}

	async function copy(key: string, text: string) {
		copied = await navigator.clipboard.writeText(text).then(
			() => key,
			() => null
		);
		setTimeout(() => (copied = null), 2000);
	}

	const save =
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
			await update({ reset: false });
			if (result.type === 'failure') problem = String(result.data?.problem ?? '');
			else edit(null);
		};
</script>

<svelte:head>
	<title>Fichas de salud · Seilide</title>
</svelte:head>

{#snippet part(label: string, text: string, big = false)}
	<div>
		<dt class="text-sm text-zinc-400">{label}</dt>
		<dd class={['whitespace-pre-line', big && 'text-lg font-semibold']}>{text}</dd>
	</div>
{/snippet}

{#snippet view(p: Person, c: HealthCard)}
	<dl class="flex flex-col gap-3">
		<div class={c.allergies ? 'rounded-lg border border-red-700 p-3' : ''}>
			{@render part('Alergias', c.allergies ?? 'Sin apuntar', Boolean(c.allergies))}
		</div>
		{#if c.conditions}{@render part('Enfermedades y lo que hay que saber', c.conditions, true)}{/if}
		{@render part(
			'Medicación, de la Agenda',
			p.medication.length ? p.medication.join('\n') : 'Nada apuntado'
		)}
		{#if c.born}
			{@render part('Edad', `${ageText(c.born, data.today)} · nació el ${dueDay(c.born)}`)}
		{/if}
		{#if c.weight !== null}
			{@render part(
				'Peso',
				`${c.weight.toLocaleString('es')} kg${c.weightDay ? `, el ${dueDay(c.weightDay)}` : ''}`
			)}
		{/if}
		{#if c.contactName || c.contactPhone}
			<div>
				<dt class="text-sm text-zinc-400">A quién avisar</dt>
				<dd>
					{c.contactName ?? ''}
					{#if c.contactPhone}
						<a
							href={telHref(c.contactPhone)}
							class="font-semibold whitespace-nowrap text-green-400 tabular-nums"
							>{numberText(c.contactPhone)}</a
						>
					{/if}
				</dd>
			</div>
		{/if}
		{#if c.cardNumber}{@render part('Tarjeta sanitaria', c.cardNumber)}{/if}
		{#if c.blood}{@render part('Grupo sanguíneo', c.blood)}{/if}
	</dl>
{/snippet}

{#snippet phone(p: Person, c: HealthCard)}
	{@const fields = toCopy(c, p.medication)}
	{#if fields.length}
		<details class="mt-4 text-sm">
			<summary class="cursor-pointer text-amber-400">Copiar para la ficha del móvil</summary>
			<div class="mt-2 flex flex-col gap-2 text-zinc-300">
				<p>
					La del móvil se puede ver sin desbloquearlo: sirve si {p.me ? 'estás' : 'está'} a solas. Copia
					cada apartado y pégalo allí.
				</p>
				<div class="flex flex-wrap gap-2">
					{#each fields as f (f.label)}
						{@const key = `${p.personId}-${f.label}`}
						<button type="button" class={secondary} onclick={() => copy(key, f.text)}
							>{copied === key ? '✓ Copiado' : f.label}</button
						>
					{/each}
				</div>
				<ul class="list-disc pl-5 text-zinc-400">
					<li>Samsung: Ajustes → Seguridad y emergencias → Información médica.</li>
					<li>Xiaomi: Ajustes → Emergencias y seguridad personal → Información médica.</li>
					<li>
						Pixel: la aplicación de emergencias o seguridad. En otros, busca «emergencia» en
						Ajustes.
					</li>
				</ul>
				<p>
					Activa allí <strong>Mostrar en pantalla bloqueada</strong>, o parecido. La podrá leer
					cualquiera que coja el móvil, y no se actualiza sola: si algo cambia, cópialo otra vez.
				</p>
			</div>
		</details>
	{/if}
{/snippet}

{#snippet form(p: Person, c: HealthCard | null)}
	<form
		method="post"
		action="?/save"
		use:enhance={save}
		class="flex flex-col gap-3"
		autocomplete="off"
	>
		<input type="hidden" name="person" value={p.personId} />
		<p class="text-sm text-zinc-400">Todo es opcional. Pon lo que ayude en una urgencia.</p>
		<label class="text-sm">
			Alergias, y qué le pasa
			<textarea
				name="allergies"
				rows="2"
				maxlength={MAX_HEALTH_TEXT}
				placeholder="Penicilina: se le hincha la cara"
				class="{field} mt-1">{c?.allergies ?? ''}</textarea
			>
		</label>
		<label class="text-sm">
			Enfermedades y lo que hay que saber
			<textarea
				name="conditions"
				rows="2"
				maxlength={MAX_HEALTH_TEXT}
				placeholder="Diabetes, epilepsia, anticoagulantes, marcapasos, embarazo…"
				class="{field} mt-1">{c?.conditions ?? ''}</textarea
			>
		</label>
		<p class="text-sm text-zinc-400">
			La medicación sale sola de <a href="/agenda/medicacion" class="text-amber-400 hover:underline"
				>Agenda → Medicación</a
			>.
		</p>
		<div class="grid gap-3 sm:grid-cols-2">
			<label class="text-sm">
				Fecha de nacimiento
				<input
					name="born"
					type="date"
					max={data.today}
					value={c?.born ?? ''}
					class="{field} mt-1"
				/>
			</label>
			<label class="text-sm">
				Tarjeta sanitaria
				<input
					name="cardNumber"
					maxlength={MAX_HEALTH_LINE}
					value={c?.cardNumber ?? ''}
					class="{field} mt-1"
				/>
			</label>
			<label class="text-sm">
				Peso, en kilos
				<input
					name="weight"
					inputmode="decimal"
					maxlength="6"
					value={c?.weight?.toLocaleString('es') ?? ''}
					class="{field} mt-1"
				/>
			</label>
			<label class="text-sm">
				Pesado el
				<input
					name="weightDay"
					type="date"
					max={data.today}
					value={c?.weightDay ?? data.today}
					class="{field} mt-1"
				/>
			</label>
			<label class="text-sm">
				A quién avisar
				<input
					name="contactName"
					maxlength={MAX_HEALTH_LINE}
					value={c?.contactName ?? ''}
					class="{field} mt-1"
				/>
			</label>
			<label class="text-sm">
				Su teléfono
				<input
					name="contactPhone"
					type="tel"
					maxlength="30"
					value={c?.contactPhone ?? ''}
					class="{field} mt-1"
				/>
			</label>
			<label class="text-sm">
				Grupo sanguíneo
				<select name="blood" value={c?.blood ?? ''} class="{field} mt-1">
					<option value="">No lo sé</option>
					{#each BLOOD_TYPES as b (b)}<option value={b}>{b}</option>{/each}
				</select>
			</label>
		</div>
		{#if p.canShare}
			<label class="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					name="shared"
					checked={p.shared}
					class="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-amber-500"
				/>
				<span>
					Que la vean también los demás adultos de la familia
					<span class="block text-xs text-zinc-500"
						>{p.me
							? 'Si no, solo tú: no podrán leerla si llaman por ti.'
							: 'Si no, solo quienes lo tienen a su cargo.'}</span
					>
				</span>
			</label>
		{:else}
			<p class="text-sm text-zinc-400">La ven y la cambian todos los adultos de la familia.</p>
		{/if}
		{#if !c}
			<label class="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					name="consent"
					required
					class="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-amber-500"
				/>
				<span>
					{p.me
						? 'Quiero guardar mis datos de salud en Seilide'
						: `Quiero guardar los datos de salud de ${p.name} en Seilide, y puedo decidirlo por esa persona`}
					<span class="block text-xs text-zinc-500"
						>Solo para verlos aquí en una emergencia. Van cifrados, no los leen la IA ni la voz, y
						se pueden borrar cuando quieras.
						<a href="/privacidad" class="text-amber-400 hover:underline">Privacidad</a></span
					>
				</span>
			</label>
		{/if}
		{#if problem}<p class="text-sm text-red-400" role="alert">{problem}</p>{/if}
		<div class="flex gap-2">
			<button class={primary}>Guardar</button>
			<button type="button" class={secondary} onclick={() => edit(null)}>Cancelar</button>
		</div>
	</form>
{/snippet}

<p class="mb-2 text-sm">
	<a href="/emergencias" class="text-amber-400 hover:underline">‹ Emergencias</a>
</p>
<h1 class="mb-2 text-2xl font-bold">
	Fichas de salud<GuideLink page="emergencias" label="las fichas de salud" />
</h1>
<p class="mb-6 text-sm text-zinc-400">
	Para leérsela a un médico o al 112 cuando llamas por otra persona. Hace falta conexión.
</p>

{#if !data.ready}
	<p class="text-sm text-zinc-400">
		Las fichas de salud no están disponibles: este Seilide no tiene el cifrado que necesitan.
	</p>
{/if}

{#each data.people as p (p.personId)}
	<section class={section}>
		<h2 class="mb-3 flex items-center gap-2 text-lg font-semibold">
			<span
				class={[
					'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base',
					p.color ?? 'bg-zinc-600'
				]}
				aria-hidden="true">{p.emoji ?? p.name.slice(0, 1)}</span
			>
			{p.name}
		</h2>
		{#if p.card === 'unread'}
			<p class="text-sm text-amber-300">Ahora no se puede leer. Prueba dentro de un rato.</p>
		{:else if editing === p.personId}
			{@render form(p, p.card)}
		{:else if p.card}
			{@render view(p, p.card)}
			{@render phone(p, p.card)}
			<p class="mt-4 text-xs text-zinc-500">
				{p.updatedAt
					? `Cambiada el ${new Date(p.updatedAt).toLocaleDateString('es')}. `
					: ''}{p.canShare
					? p.shared
						? 'La ven los demás adultos.'
						: 'No la ven los demás adultos.'
					: 'La ven todos los adultos.'}
			</p>
		{:else}
			<p class="text-sm text-zinc-400">Sin ficha.</p>
		{/if}
		{#if p.mayEdit && editing !== p.personId}
			<div class="mt-3 flex flex-wrap items-center gap-4">
				{#if p.card !== 'unread'}
					<button class={secondary} onclick={() => edit(p.personId)}
						>{p.card ? 'Cambiar' : 'Rellenar'}</button
					>
				{/if}
				{#if p.card}
					<ConfirmForm
						action="?/delete"
						fields={{ person: p.personId }}
						label="Borrar"
						question="¿Borrar la ficha de {p.name}? No se puede recuperar. En las copias de seguridad sigue, cifrada, alrededor de una semana."
						class="text-sm text-zinc-500 hover:text-red-400"
					/>
				{/if}
			</div>
		{/if}
	</section>
{/each}

{#if data.others.length}
	<p class="text-sm text-zinc-400">
		{new Intl.ListFormat('es').format(data.others)}: sin ficha, o sin compartirla contigo.
	</p>
{/if}
