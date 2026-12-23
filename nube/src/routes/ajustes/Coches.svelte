<script lang="ts">
	import { shownForm } from '#lib/show-form.ts';
	import ConfirmForm from 'comun/components/ConfirmForm.svelte';
	import { enhance } from '$app/forms';
	import Guardado from 'comun/components/Guardado.svelte';
	import { MAX_CAR_NAME, MAX_INSURANCE_TEXT } from '#lib/cars.ts';
	import { addMonths, carDues, dueDay, dueLine, isNear } from '#lib/due.ts';
	import { numberText } from '#lib/sim-number.ts';
	import { field, primary, secondary, section, select } from '#lib/styles.ts';
	import type { ActionData, PageData } from './$types';

	/**
	 * Los coches de la familia (#317): con alguno, «¿Dónde está el coche?» en Viajes y en la
	 * portada, y con el teléfono del seguro, «Asistencia» (#794). Cada uno elige el suyo: sus viajes van en él.
	 */
	let { data, form, tab }: { data: PageData; form: ActionData; tab: string } = $props();

	const today = new Date().toLocaleDateString('sv');

	/** The one being changed. */
	let editing = $state<number | null>(null);
	const keep =
		() =>
		async ({
			result,
			update
		}: {
			result: { type: string };
			update: (o?: { reset?: boolean }) => Promise<void>;
		}) => {
			// What was written stays there if something is wrong with it.
			if (result.type === 'success') editing = null;
			await update({ reset: result.type === 'success' });
		};
</script>

<section class={section} id="coches">
	<h2 class="mb-1 font-semibold">Coches</h2>
	<p class="mb-4 text-sm text-zinc-400">
		Para saber dónde está cada uno, en Viajes y en la portada: donde acabó su último viaje, o donde
		alguien diga «Aquí y ahora» al aparcarlo. Cada uno elige el suyo, y sus viajes van en él. Con el
		teléfono del seguro, <strong>Asistencia</strong> sale en Viajes y en el modo carretera. Con las fechas
		del seguro y de la ITV, salen en la Agenda y se avisa a los adultos antes de que venzan: 45 y 7 días
		antes el seguro, 30 y 7 la ITV.
	</p>

	{#if data.cars.length}
		<ul class="mb-4 divide-y divide-zinc-800">
			{#each data.cars as c (c.id)}
				<li class="py-2">
					{#if editing === c.id}
						<form
							{@attach shownForm('end')}
							method="post"
							action="?seccion={tab}&/saveCar"
							use:enhance={keep}
							class="flex flex-col gap-3"
						>
							<input type="hidden" name="id" value={c.id} />
							<label class="text-sm">
								Nombre
								<input
									name="name"
									value={c.name}
									required
									maxlength={MAX_CAR_NAME}
									class="{field} mt-1"
								/>
							</label>
							<div class="grid gap-3 sm:grid-cols-2">
								<label class="text-sm">
									Teléfono de asistencia
									<input
										name="assistancePhone"
										type="tel"
										value={c.insurance.assistancePhone ?? ''}
										maxlength={MAX_INSURANCE_TEXT}
										class="{field} mt-1"
									/>
								</label>
								<label class="text-sm">
									Compañía de seguros
									<input
										name="insurer"
										value={c.insurance.insurer ?? ''}
										maxlength={MAX_INSURANCE_TEXT}
										class="{field} mt-1"
									/>
								</label>
								<label class="text-sm">
									Matrícula
									<input
										name="plate"
										value={c.insurance.plate ?? ''}
										maxlength="15"
										autocapitalize="characters"
										class="{field} mt-1"
									/>
								</label>
								<label class="text-sm">
									Nº de póliza
									<input
										name="policyNumber"
										value={c.insurance.policyNumber ?? ''}
										maxlength={MAX_INSURANCE_TEXT}
										class="{field} mt-1"
									/>
								</label>
								<label class="text-sm">
									El seguro vence el
									<input
										name="insuredUntil"
										type="date"
										value={c.insurance.insuredUntil ?? ''}
										class="{field} mt-1"
									/>
								</label>
								<label class="text-sm">
									La ITV vence el
									<input
										name="itvUntil"
										type="date"
										value={c.insurance.itvUntil ?? ''}
										class="{field} mt-1"
									/>
								</label>
							</div>
							<div class="flex gap-2">
								<button class={primary}>Guardar</button>
								<button type="button" class={secondary} onclick={() => (editing = null)}
									>Cancelar</button
								>
							</div>
						</form>
					{:else}
						<div class="flex items-center gap-3">
							<span class="min-w-0 flex-1">
								<span class="block truncate">🚗 {c.name}</span>
								<span class="block truncate text-sm text-zinc-400">
									{c.insurance.assistancePhone
										? `Asistencia: ${numberText(c.insurance.assistancePhone)}`
										: 'Sin teléfono de asistencia'}
								</span>
							</span>
							<button
								class="text-sm text-zinc-400 hover:text-white"
								onclick={() => (editing = c.id)}>Cambiar</button
							>
							<ConfirmForm
								action="?seccion={tab}&/deleteCar"
								fields={{ id: c.id }}
								label="Quitar"
								question="¿Quitar este coche? Se pierden dónde está aparcado, los datos de su seguro y su relación con los viajes."
								yes="Sí, quitar"
								class="text-sm text-zinc-500 hover:text-red-400"
							/>
						</div>
						{#each carDues([c]).filter((d) => isNear(d, today)) as d (d.kind)}
							<form
								method="post"
								action="?seccion={tab}&/renewCar"
								use:enhance
								class="mt-2 flex flex-wrap items-center gap-2 text-sm"
							>
								<span class="text-amber-300">{dueLine(d, today)}.</span>
								<input type="hidden" name="id" value={c.id} />
								<input type="hidden" name="kind" value={d.kind} />
								{#if d.kind === 'insurance'}
									<input type="hidden" name="until" value={d.until} />
									<button class={secondary}
										>Renovado hasta el {dueDay(addMonths(d.until, 12))}</button
									>
								{:else}
									<label class="flex items-center gap-2">
										Pasada, hasta el
										<input name="until" type="date" required min={today} class={select} />
									</label>
									<button class={secondary}>Guardar</button>
								{/if}
							</form>
						{/each}
					{/if}
				</li>
			{/each}
		</ul>

		<form
			method="post"
			action="?seccion={tab}&/myCar"
			use:enhance={() =>
				async ({ update }) =>
					update({ reset: false })}
			class="mb-4 flex items-center gap-2 text-sm"
		>
			<label for="mi-coche">El tuyo:</label>
			<select
				id="mi-coche"
				name="car"
				class={select}
				value={data.myCar ?? ''}
				onchange={(e) => e.currentTarget.form?.requestSubmit()}
			>
				<option value="">Ninguno</option>
				{#each data.cars as c (c.id)}
					<option value={c.id}>{c.name}</option>
				{/each}
			</select>
			{#if form && 'saved' in form && form.saved === 'myCar'}
				<Guardado class="text-amber-400">✓ Guardado</Guardado>
			{/if}
		</form>
	{/if}

	<form method="post" action="?seccion={tab}&/saveCar" use:enhance class="flex gap-2">
		<input
			name="name"
			required
			maxlength={MAX_CAR_NAME}
			placeholder={data.cars.length ? 'Otro coche' : 'El coche: «El rojo», «La furgo»…'}
			class="{field} min-w-0 flex-1"
		/>
		<button class={primary}>Añadir</button>
	</form>
	{#if form && 'carProblem' in form}
		<p class="mt-2 text-sm text-red-400">{form.carProblem}</p>
	{/if}
</section>
