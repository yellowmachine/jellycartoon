<script lang="ts">
	import ConfirmForm from 'comun/components/ConfirmForm.svelte';
	import PasswordInput from 'comun/components/PasswordInput.svelte';
	import { enhance } from '$app/forms';
	import { field, primary, secondary, section } from '#lib/styles.ts';
	import type { ActionData, PageData } from './$types';

	/**
	 * «Casa de música» (#762): a second jellycartoon, the one that feeds the snapserver some
	 * satellites play from (a Raspberry with the music's disk, always on). The alarms with a song in
	 * those satellites' rooms play from it, though the house is off. Seilide does not reach it from
	 * outside: those satellites call it, in the home's network. Only for who runs the family.
	 */
	let { data, form, tab }: { data: PageData; form: ActionData; tab: string } = $props();

	const link = $derived(data.musicHouse);
	/** The snapservers the satellites have, to pick its own. */
	const snapservers = $derived([
		...new Set(
			(data.satellites?.own ?? []).map((s) => s.snapserver).filter((s): s is string => Boolean(s))
		)
	]);
	/** Its satellites: those of its snapserver. */
	const rooms = $derived(
		link ? (data.satellites?.own ?? []).filter((s) => s.snapserver === link.snapserver) : []
	);
	const day = (d: Date) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
</script>

{#if data.satellites}
	<section class={section} id="casa-musica">
		<h2 class="mb-1 font-semibold">Casa de música</h2>
		<p class="mb-4 text-sm text-zinc-400">
			Otro jellycartoon en casa, el que pone la música en el snapserver de algunos satélites (una
			Raspberry con el disco de la música, siempre encendida). Las alarmas con canción en esos
			satélites suenan desde ella, aunque la casa esté apagada. Seilide no llega a ella desde fuera:
			la llaman sus satélites, dentro de la red de casa. Su dirección allí, su snapserver y la clave
			que da en su Ajustes → Casa → «Seilide».
		</p>

		{#if link}
			<p class="mb-4 text-sm">
				<span class="font-mono">{link.url}</span>
				<span class="block text-xs text-zinc-500">
					snapserver <span class="font-mono">{link.snapserver}</span> · clave
					<span class="font-mono">{link.keyStart}</span> · cambiada el {day(link.updatedAt)}
				</span>
				<span class="block text-xs text-zinc-500">
					{#if rooms.length}
						Suena en {rooms.map((s) => s.name).join(', ')}
					{:else}
						Ningún satélite tiene ese snapserver
					{/if}
				</span>
			</p>
		{/if}

		<!-- Not emptied after saving: what is saved stays in view. -->
		<form
			method="post"
			action="?seccion={tab}&/saveMusicHouse"
			use:enhance={() =>
				({ update }) =>
					update({ reset: false })}
			class="mb-4 space-y-3"
		>
			<label class="block text-sm">
				Dirección
				<input
					name="url"
					required
					placeholder="https://musica.tu-dominio.com"
					value={link?.url ?? ''}
					class="mt-1 {field} font-mono"
				/>
				<span class="mt-1 block text-xs text-zinc-500">
					La de esa casa dentro de la red: la abren sus satélites, no Seilide.
				</span>
			</label>
			<label class="block text-sm">
				Su snapserver
				<input
					name="snapserver"
					required
					list="casa-musica-snapservers"
					placeholder="192.168.1.50"
					value={link?.snapserver ?? snapservers[0] ?? ''}
					class="mt-1 {field} font-mono"
				/>
				<datalist id="casa-musica-snapservers">
					{#each snapservers as s (s)}
						<option value={s}></option>
					{/each}
				</datalist>
				<span class="mt-1 block text-xs text-zinc-500">
					Como lo tienen sus satélites en «Satélites de voz».
				</span>
			</label>
			<label class="block text-sm">
				Clave {#if link}<span class="text-zinc-500">(vacía, la de ahora)</span>{/if}
				<PasswordInput
					name="key"
					required={!link}
					autocomplete="new-password"
					box="mt-1"
					class="{field} font-mono"
				/>
			</label>
			<button class={primary}>Guardar</button>
		</form>

		{#if link}
			<div class="flex flex-wrap gap-2">
				<form method="post" action="?seccion={tab}&/testMusicHouse" use:enhance>
					<button class={secondary}>Probar</button>
				</form>
				<ConfirmForm
					action="?seccion={tab}&/forgetMusicHouse"
					label="Desconectar"
					question="¿Desconectar la casa de música? Sus alarmas con canción sonarán con el din-don."
					yes="Sí, desconectar"
					class={secondary}
				/>
			</div>
		{/if}
		{#if form && 'musicHouseOk' in form}
			<p class="mt-3 text-sm text-green-400">✓ {form.musicHouseOk}</p>
		{/if}
		{#if form && 'musicHouseProblem' in form}
			<p class="mt-3 text-sm text-red-400">{form.musicHouseProblem}</p>
		{/if}
	</section>
{/if}
