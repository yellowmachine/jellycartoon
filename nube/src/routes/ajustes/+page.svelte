<script lang="ts">
	import { shownForm } from '#lib/show-form.ts';
	import ConfirmForm from 'comun/components/ConfirmForm.svelte';
	import { dollars } from 'comun/ai-spend.ts';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import AvatarPicker from 'comun/components/AvatarPicker.svelte';
	import PasswordInput from 'comun/components/PasswordInput.svelte';
	import PushNotices from 'comun/components/PushNotices.svelte';
	import Espacio from './Espacio.svelte';
	import TuMusica from './TuMusica.svelte';
	import TusJuegos from './TusJuegos.svelte';
	import Invitaciones from './Invitaciones.svelte';
	import PasarAdministracion from './PasarAdministracion.svelte';
	import AparatoPeques from './AparatoPeques.svelte';
	import EntrarConLaNube from './EntrarConLaNube.svelte';
	import VozCaracter from './VozCaracter.svelte';
	import DondeVivis from './DondeVivis.svelte';
	import Secciones from './Secciones.svelte';
	import MiBarra from './MiBarra.svelte';
	import AccesosDirectos from './AccesosDirectos.svelte';
	import AvisosPaginas from './AvisosPaginas.svelte';
	import VozInternet from './VozInternet.svelte';
	import VozSilencio from './VozSilencio.svelte';
	import VozAprende from './VozAprende.svelte';
	import VozOir from './VozOir.svelte';
	import ComoTeAviso from './ComoTeAviso.svelte';
	import Noticias from './Noticias.svelte';
	import Satelites from './Satelites.svelte';
	import CasaMusica from './CasaMusica.svelte';
	import Compania from './Compania.svelte';
	import Guardado from 'comun/components/Guardado.svelte';
	import { avatar, isAvatar } from 'comun/avatars.ts';
	import { page } from '$app/state';
	import ConIa from '#lib/components/ConIa.svelte';
	import Colores from 'comun/components/Colores.svelte';
	import GuardarViajes from './GuardarViajes.svelte';
	import FuenteMusica from './FuenteMusica.svelte';
	import MusicaEnApps from './MusicaEnApps.svelte';
	import FuenteJuegos from './FuenteJuegos.svelte';
	import AparatosMensajes from './AparatosMensajes.svelte';
	import Coches from './Coches.svelte';
	import CodigosRecuperacion from './CodigosRecuperacion.svelte';
	import Resumen from './Resumen.svelte';
	import CargosQueVienen from './CargosQueVienen.svelte';
	import Peso from './Peso.svelte';
	import OwnTracks from './OwnTracks.svelte';
	import GastoIa from './GastoIa.svelte';
	import Marcador from '#lib/components/Marcador.svelte';
	import Microfono from './Microfono.svelte';
	import TelefonoAparato from './TelefonoAparato.svelte';
	import FondoMusica from './FondoMusica.svelte';
	import PantallaCasa from './PantallaCasa.svelte';
	import BotonLlamar from './BotonLlamar.svelte';
	import FamiliasVinculadas from './FamiliasVinculadas.svelte';
	import Subtitulos from './Subtitulos.svelte';
	import SiguesAhi from './SiguesAhi.svelte';
	import SettingsSearch from 'comun/components/SettingsSearch.svelte';
	import { field, group, primary, secondary, section } from '#lib/styles.ts';

	/** For «Dónde tienes la sesión abierta» (#657): «3 de noviembre, 18:20». */
	const sessionDay = new Intl.DateTimeFormat('es-ES', {
		day: 'numeric',
		month: 'long',
		hour: '2-digit',
		minute: '2-digit'
	});
	import { SETTINGS_INDEX, TAB_LABELS } from '#lib/settings-index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const admin = $derived(Boolean(data.family?.admin));

	/**
	 * By whom it is for, as at home (#178): what is yours wherever you are, what is only this
	 * browser's, what is the whole family's, what the administrator sets once (the services' keys,
	 * the bot, the house) and the account.
	 */
	const tabs = $derived(
		(['mi', 'aparato', 'familia', 'conexiones', 'cuenta'] as const)
			.filter((id) => id !== 'conexiones' || admin)
			.map((id) => ({ id, label: TAB_LABELS[id] }))
	);
	const tab = $derived(tabs.find((t) => t.id === page.url.searchParams.get('seccion'))?.id ?? 'mi');

	// A section that moved to another tab (`?seccion=familia#ia`, from before «Conexiones»): its tab now.
	onMount(() => {
		const id = location.hash.slice(1);
		// Moved to their own page (/reglas): the rules, and what the voice remembers and learned.
		const moved = { reglas: 'reglas', 'voz-recuerda': 'memoria', 'voz-aprendido': 'memoria' };
		if (id in moved) {
			void goto(`/reglas?ver=${moved[id as keyof typeof moved]}#${id}`, { replaceState: true });
			return;
		}
		const now = SETTINGS_INDEX.find((e) => e.id === id)?.tab;
		if (!now || now === tab || !tabs.some((t) => t.id === now)) return;
		const url = new URL(location.href);
		url.searchParams.set('seccion', now);
		void goto(url, { replaceState: true }).then(() =>
			document.getElementById(id)?.scrollIntoView({ block: 'start' })
		);
	});
	const day = (d: Date) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
	/** How often the key's limit starts again (OpenRouter's `limit_reset`). */
	const RESETS: Record<string, string> = {
		daily: ' al día',
		weekly: ' a la semana',
		monthly: ' al mes'
	};
	/** The person being changed, or `nueva` for one being added. */
	/** A child's account (#303), by its user. */
	const kidOf = (userId: string | null) =>
		userId ? (data.kids?.kids.find((k) => k.id === userId) ?? null) : null;
	let editingPerson = $state<number | 'nueva' | null>(null);
</script>

<svelte:head>
	<title>Ajustes · Seilide</title>
</svelte:head>

<div class="settings mx-auto max-w-2xl">
	<h1 class="mb-4 text-2xl font-bold">Ajustes</h1>

	<!-- The search and the tabs stay in view under the bar while scrolling, as at home (#178). -->
	<div
		class="sticky z-[5] -mx-4 mb-6 bg-zinc-950/90 px-4 pt-2 backdrop-blur"
		style:top="var(--header-h, 0px)"
	>
		<SettingsSearch
			index={SETTINGS_INDEX}
			labels={TAB_LABELS}
			shown={{
				admin,
				spendLine: data.spendLine !== null,
				twoMusicSources: data.musicSources.house && data.musicSources.own,
				musicApps: Boolean(data.musicSources.own && data.musicApps),
				twoGameSources: data.gameSources.house && data.gameSources.own
			}}
			placeholder="Busca o di qué quieres hacer: colores, avisos, invitar…"
			ask={data.openRouter ? '/api/ajustes/preguntar' : undefined}
		/>

		<!-- Tabs that are links: each keeps its address, and «back» works. Forms post to
		     «?seccion=…&/action», so saving keeps the tab. -->
		<nav class="flex gap-5 overflow-x-auto border-b border-zinc-800">
			{#each tabs as t (t.id)}
				<a
					href="?seccion={t.id}"
					class={[
						'shrink-0 border-b-2 px-1 pb-2 text-sm',
						t.id === tab
							? 'border-amber-500 text-white'
							: 'border-transparent text-zinc-400 hover:text-white'
					]}
					aria-current={t.id === tab ? 'page' : undefined}>{t.label}</a
				>
			{/each}
		</nav>
	</div>

	{#if tab === 'mi'}
		<p class="mb-6 text-sm text-zinc-400">Solo para ti, en todos tus aparatos.</p>

		<h2 class={group}>Cómo lo ves</h2>

		<Colores
			theme={data.theme}
			light
			{tab}
			{section}
			where="en todas tus pantallas"
			problem={form && 'themeProblem' in form ? form.themeProblem : null}
		/>

		<MiBarra {data} {tab} />

		<AccesosDirectos {data} {tab} />

		<Noticias {data} {form} {tab} />

		<GastoIa {data} {tab} />

		<h2 class={group}>Series, música y juegos</h2>

		<Subtitulos {data} />

		{#if data.stillThere}
			{#await data.stillThere then still}
				{#if still.mine !== undefined}
					<section class={section} id="sigues-ahi">
						<h2 class="mb-2 font-semibold">Series</h2>
						<SiguesAhi
							value={still.mine}
							{tab}
							problem={form && 'askAfterProblem' in form && !form.kidId
								? form.askAfterProblem
								: null}
						/>
					</section>
				{/if}
			{/await}
		{/if}

		<FuenteMusica {data} {tab} />

		<MusicaEnApps {data} {form} {tab} />

		<FuenteJuegos {data} {tab} />

		<h2 class={group}>Llamadas y mensajes</h2>

		{#if data.user}
			<BotonLlamar {data} {tab} userId={data.user.id} />
		{/if}

		<AparatosMensajes {data} {tab} />

		<h2 class={group}>La voz contigo</h2>
		<div class="mb-4"><ConIa para="hablar con la voz" /></div>

		<VozCaracter {data} {form} {tab} which="mio" />

		<!-- Reglas and the voice's memory have their own page (/reglas): only the way to it. -->
		<section class={section} id="reglas-y-memoria">
			<h2 class="mb-1 font-semibold">Reglas y memoria</h2>
			<p class="text-sm text-zinc-400">
				Las reglas, «¿Qué pasaría…?» y lo que la voz recuerda tienen su página:
				<a href="/reglas" class="text-amber-400 hover:underline">Reglas →</a>
			</p>
		</section>

		<h2 class={group}>Avisos</h2>

		<ComoTeAviso {data} {tab} />

		<CargosQueVienen {data} {tab} />

		<Resumen {data} {tab} />

		<h2 class={group}>Viajes, paseos y peso</h2>

		<GuardarViajes {data} {tab} />

		<OwnTracks {data} {form} {tab} />

		<Peso {data} {form} {tab} />
	{/if}

	{#if tab === 'aparato'}
		<p class="mb-6 text-sm text-zinc-400">
			Solo en este móvil, tablet u ordenador: en otro puede ser distinto.
		</p>

		<h2 class={group}>Avisos y voz</h2>

		<section class={section} id="avisos">
			<h2 class="mb-1 font-semibold">Avisos en este aparato</h2>
			<PushNotices about="cuando suena una alarma, y los avisos de la Agenda" alone />
		</section>

		<Microfono />

		<TelefonoAparato />

		<h2 class={group}>Pantalla</h2>

		<PantallaCasa />

		<FondoMusica />

		<Marcador />

		<!-- Only where there are children (data.kidDevices): else, no heading over nothing. -->
		{#if data.kidDevices}
			<h2 class={group}>Peques</h2>

			<AparatoPeques {data} {form} {tab} />
		{/if}
	{/if}

	{#if tab === 'familia'}
		<p class="mb-6 text-sm text-zinc-400">Para toda la familia.</p>

		<h2 class={group}>Quiénes sois</h2>

		<section class={section} id="personas">
			<h2 class="mb-1 font-semibold">Personas</h2>
			<p class="mb-4 text-sm text-zinc-400">
				Para quién es cada cosa de la Agenda y cada alarma: los de la familia con cuenta y los
				peques. Cada uno con su dibujo. A un peque le puedes dar su cuenta: entra eligiendo su
				dibujo, sin contraseña, cuando uno de sus mayores le deja, y solo ve su agenda, la nevera, y
				las series y la música de peques.
			</p>
			<ul class="mb-4 divide-y divide-zinc-800">
				{#each data.people as p (p.id)}
					{@const drawing = isAvatar(p.avatar) ? avatar(p.avatar) : null}
					<li class="py-2">
						<div class="flex items-center gap-3">
							<span
								class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg {drawing?.color ??
									'bg-zinc-700'}">{drawing?.emoji ?? p.name.slice(0, 1)}</span
							>
							<span class="min-w-0 flex-1 truncate"
								>{p.name}
								<span class="text-xs text-zinc-500"
									>{kidOf(p.userId) ? '· peque' : p.account ? '· con cuenta' : '· sin cuenta'}</span
								></span
							>
							<button
								class={secondary}
								onclick={() => (editingPerson = editingPerson === p.id ? null : p.id)}
								>Cambiar</button
							>
							{#if !p.account}
								<ConfirmForm
									action="?seccion={tab}&/deletePerson"
									fields={{ id: p.id }}
									label="Quitar"
									question="¿Quitar a {p.name}? Se borran sus medicaciones y su historial de tomas, y deja de salir en citas, alarmas, viajes y papeles."
									yes="Sí, quitar"
									class={secondary}
								/>
							{/if}
						</div>
						{#if data.handOver?.others.some((a) => a.id === p.userId)}
							<div class="mt-2 pl-11">
								<ConfirmForm
									action="?seccion={tab}&/unlinkMember"
									fields={{ userId: p.userId ?? '' }}
									label="Desvincular de la familia"
									question="¿Desvincular a {p.name}? Conserva su cuenta y pasa a su propia familia, con sus viajes, paseos, notas, fotos y medicación, y una copia de lo que compartís. Deja de ver todo lo demás de esta familia."
									yes="Sí, desvincular"
									class="text-sm text-zinc-400 hover:text-white hover:underline"
								/>
							</div>
						{/if}
						{#if editingPerson === p.id}
							<form
								{@attach shownForm('end')}
								method="post"
								action="?seccion={tab}&/updatePerson"
								class="mt-3 flex flex-col gap-3"
								use:enhance={() =>
									async ({ result, update }) => {
										if (result.type === 'success') editingPerson = null;
										await update();
									}}
							>
								<input type="hidden" name="id" value={p.id} />
								{#if p.account && !kidOf(p.userId)}
									<input type="hidden" name="name" value={p.name} />
								{:else}
									<input name="name" value={p.name} maxlength="40" required class={field} />
								{/if}
								<AvatarPicker chosen={p.avatar} label="Su dibujo" />
								<button class="{primary} self-start">Guardar</button>
							</form>
						{/if}
						{#if data.kids}
							{@const kid = kidOf(p.userId)}
							{#if kid}
								<!-- A child's account (#303): who lets it in, or back to a person without one. -->
								<details class="mt-2 text-sm">
									<summary class="cursor-pointer text-zinc-400"
										>Quién le deja entrar · «¿Sigues ahí?»</summary
									>
									<form
										method="post"
										action="?seccion={tab}&/saveGuardians"
										use:enhance={() =>
											async ({ update }) =>
												update({ reset: false })}
										class="mt-2 flex flex-col gap-2"
									>
										<input type="hidden" name="kidId" value={kid.id} />
										{#each data.kids.adults as a (a.id)}
											<label class="flex items-center gap-2">
												<input
													type="checkbox"
													name="guardian"
													value={a.id}
													checked={kid.guardians.includes(a.id)}
												/>
												{a.name}
											</label>
										{/each}
										<div class="flex flex-wrap gap-2">
											<button class={secondary}>Guardar</button>
										</div>
									</form>
									{#if data.stillThere}
										{#await data.stillThere then still}
											{#if still.kids[kid.id] !== undefined}
												<div class="mt-3">
													<SiguesAhi
														value={still.kids[kid.id] ?? null}
														{tab}
														kidId={kid.id}
														problem={form && 'askAfterProblem' in form && form.kidId === kid.id
															? form.askAfterProblem
															: null}
													/>
												</div>
											{/if}
										{/await}
									{/if}
									<div class="mt-3 flex flex-wrap items-center gap-2">
										<ConfirmForm
											action="?seccion={tab}&/takeKidAccount"
											fields={{ kidId: kid.id }}
											label="Quitarle la cuenta"
											question="¿Quitarle la cuenta? Sigue en la familia, con su dibujo y su agenda, pero se borra lo suyo, como sus deberes y su progreso. No se puede deshacer."
											yes="Sí, quitársela"
											class={secondary}
										/>
									</div>
								</details>
							{:else if !p.account}
								<details class="mt-2 text-sm">
									<summary class="cursor-pointer text-zinc-400">Darle cuenta de peque</summary>
									<form
										method="post"
										action="?seccion={tab}&/giveKidAccount"
										use:enhance
										class="mt-2 flex flex-col gap-2"
									>
										<input type="hidden" name="id" value={p.id} />
										<p class="text-xs text-zinc-500">
											Entra eligiendo su dibujo, sin contraseña, cuando alguno de estos le deja:
										</p>
										{#each data.kids.adults as a (a.id)}
											<label class="flex items-center gap-2">
												<input type="checkbox" name="guardian" value={a.id} checked />
												{a.name}
											</label>
										{/each}
										<button class="{primary} self-start">Darle cuenta</button>
									</form>
								</details>
							{/if}
						{/if}
						<!-- Their call button (#330), set for them: who needs it seldom opens Ajustes. -->
						{#if p.userId && p.userId !== data.user?.id && data.callButtons}
							<BotonLlamar {data} {tab} userId={p.userId} name={p.name} />
						{/if}
					</li>
				{/each}
			</ul>
			{#if editingPerson === 'nueva'}
				<form
					{@attach shownForm('start')}
					method="post"
					action="?seccion={tab}&/addPerson"
					class="flex flex-col gap-3"
					use:enhance={() =>
						async ({ result, update }) => {
							if (result.type === 'success') editingPerson = null;
							await update();
						}}
				>
					<input name="name" placeholder="Su nombre" maxlength="40" required class={field} />
					<AvatarPicker chosen={null} label="Su dibujo" />
					<div class="flex gap-2">
						<button class={primary}>Añadir</button>
						<button type="button" class={secondary} onclick={() => (editingPerson = null)}
							>Cancelar</button
						>
					</div>
				</form>
			{:else}
				<button class={secondary} onclick={() => (editingPerson = 'nueva')}
					>+ Persona sin cuenta</button
				>
			{/if}
			{#if form && 'personProblem' in form}
				<p class="mt-3 text-sm text-red-400">{form.personProblem}</p>
			{/if}
			{#if form && 'unlinked' in form && typeof form.unlinked === 'object'}
				<p class="mt-3 text-sm text-zinc-300">
					{form.unlinked.name} ya no está en la familia, y tiene la suya.
				</p>
			{/if}
		</section>

		<Invitaciones {data} {form} {tab} />

		<AparatoPeques {data} {form} {tab} all />

		<FamiliasVinculadas {data} {form} {tab} />

		<h2 class={group}>Vuestro día a día</h2>

		<Secciones {data} {tab} />

		<DondeVivis {data} {form} {tab} />

		<Coches {data} {form} {tab} />

		<AvisosPaginas {data} {tab} />

		<!-- The administrator's (the rest is not theirs to change): its heading only with them. -->
		{#if admin}
			<h2 class={group}>La voz de la casa</h2>
			<!-- Without the family's AI none of this sounds: said once, before all of it. -->
			<div class="mb-4"><ConIa para="que la voz y los satélites oigan y contesten" /></div>

			{#if data.voiceModel}
				<section class={section} id="voz">
					<h2 class="mb-1 font-semibold">La voz</h2>
					<p class="mb-3 text-sm text-zinc-400">
						La voz de casa (el móvil, la tablet, los satélites) piensa aquí, con la clave de
						OpenRouter de la familia: lo que se le dice llega de casa como texto y casa hace lo suyo
						(la música, los vídeos, los temporizadores). Su modelo: mejor uno rápido, porque se
						espera con el móvil en la mano, y que use bien las herramientas.
					</p>
					<form
						method="post"
						action="?seccion={tab}&/saveVoiceModel"
						use:enhance={() =>
							async ({ update }) =>
								update({ reset: false })}
						class="flex flex-wrap gap-2"
					>
						<label class="flex basis-full flex-col gap-1 text-sm text-zinc-400">
							Para las órdenes (rápido)
							<input
								name="model"
								value={data.voiceModel.model}
								placeholder={data.voiceModel.fallback}
								aria-label="Modelo para la voz"
								class="{field} min-w-0 flex-1 font-mono"
							/>
						</label>
						<label class="flex basis-full flex-col gap-1 text-sm text-zinc-400">
							Para conversar (las preguntas de pensar: más lento y caro)
							<input
								name="conversation"
								value={data.voiceModel.conversation}
								placeholder={data.voiceModel.conversationFallback}
								aria-label="Modelo para conversar"
								class="{field} min-w-0 flex-1 font-mono"
							/>
						</label>
						<button class={secondary}>Guardar</button>
						{#if form && 'saved' in form && form.saved === 'voiceModel'}
							<Guardado class="self-center text-sm text-amber-400">✓</Guardado>
						{/if}
					</form>
					<p class="mt-1 text-xs text-zinc-500">
						Vacíos, {data.voiceModel.fallback} y {data.voiceModel.conversationFallback}. Las
						preguntas para pensar (filosofía, una opinión, explicar algo a fondo) las pasa el rápido
						al de conversar, que contesta en unas frases; en un satélite, con dos pitidos antes. Los
						identificadores están en
						<a
							href="https://openrouter.ai/models"
							class="hover:underline"
							target="_blank"
							rel="noreferrer">openrouter.ai/models</a
						>.
					</p>
					{#if form && 'voiceProblem' in form}
						<p class="mt-3 text-sm text-red-400">{form.voiceProblem}</p>
					{/if}
				</section>
			{/if}

			<VozCaracter {data} {form} {tab} which="casa" />

			<VozSilencio {data} {form} {tab} />

			<VozInternet {data} {form} {tab} />

			<VozAprende {data} {tab} />
			<VozOir {data} {tab} />

			<Satelites {data} {form} {tab} />

			<Compania {data} {form} {tab} />
		{/if}

		<!-- What is kept and who runs it: once set, seldom touched, so last. -->
		{#if data.storage || data.handOver}
			<h2 class={group}>Espacio y administración</h2>

			<Espacio {data} {form} {tab} />

			<PasarAdministracion {data} {form} {tab} />
		{/if}
	{/if}

	{#if tab === 'conexiones' && admin}
		<p class="mb-6 text-sm text-zinc-400">
			Lo que se pone una vez: las claves de la IA y de las rutas, dónde guardáis vuestra música y
			vuestros juegos, y cómo se habla con la casa.
		</p>

		<h2 class={group}>Servicios</h2>

		<section class={section} id="ia">
			<h2 class="mb-1 font-semibold">IA (OpenRouter)</h2>
			<p class="mb-4 text-sm text-zinc-400">
				La clave de <a
					href="https://openrouter.ai/keys"
					target="_blank"
					rel="noreferrer"
					class="text-amber-400 hover:underline">OpenRouter</a
				>
				de la familia: con ella piensa la voz (la de los móviles y la de los satélites), se leen los tickets
				y las facturas, y las recetas quedan con pasos cortos y sus temporizadores. Lo que se usa se paga
				con el crédito de esa cuenta. Se guarda cifrada.
				<a href="/gastos/ia" class="text-amber-400 hover:underline">En qué se gasta</a>
			</p>
			{#if data.openRouter}
				<p class="mb-3 font-mono text-sm">{data.openRouter}</p>
			{/if}
			<!-- The key before, still alive in OpenRouter: an app cannot delete it, so it is said. -->
			{#if data.openRouterOld}
				<div
					class="mb-3 rounded border border-amber-700/60 bg-amber-950/40 p-3 text-sm text-amber-200"
				>
					<p>
						La clave anterior, <span class="font-mono">{data.openRouterOld.hint}</span>{data
							.openRouterOld.at
							? `, cambiada el ${new Date(data.openRouterOld.at).toLocaleDateString('es-ES')}`
							: ''}, sigue existiendo en OpenRouter. Seilide ya no la usa, pero quien la tuviera
						podría seguir gastando con ella. Bórrala en
						<a
							href="https://openrouter.ai/keys"
							target="_blank"
							rel="noreferrer"
							class="text-amber-400 underline">openrouter.ai/keys</a
						>: es la que empieza y acaba así.
					</p>
					<form method="post" action="?seccion={tab}&/forgetOldOpenRouter" use:enhance class="mt-2">
						<button class={secondary}>Ya la he borrado</button>
					</form>
				</div>
			{/if}
			<!-- The key's own spending limit (ai-spend.ts): reached, the AI stops (ai-block.ts). Without
			one, said: a key taken from Seilide could spend all of the account's credit (#326). -->
			{#await data.openRouterLimit then limit}
				{#if limit?.expiresAt}
					<p class="mb-3 text-sm text-zinc-400">
						Esta clave caduca el {new Date(limit.expiresAt).toLocaleDateString('es-ES', {
							day: 'numeric',
							month: 'long',
							year: 'numeric'
						})}: ese día se para la IA. Quien administra recibe un aviso una semana antes.
					</p>
				{/if}
				{#if limit && limit.limit === null}
					<p
						class="mb-3 rounded border border-amber-700/60 bg-amber-950/40 p-3 text-sm text-amber-200"
					>
						Esta clave no tiene límite de gasto: puede gastar todo el crédito de la cuenta de
						OpenRouter. Mejor ponerle uno, por ejemplo unos dólares al mes, lo que uséis más un
						margen: si alguien llegara a hacerse con ella, no podría gastar más que eso. En
						<a
							href="https://openrouter.ai/keys"
							target="_blank"
							rel="noreferrer"
							class="text-amber-400 underline">openrouter.ai/keys</a
						>, editando la clave: el límite y cada cuánto empieza otra vez. Llegado a él, la IA para
						hasta que empiece de nuevo.
					</p>
				{:else if limit && limit.limit !== null}
					<p class="mb-3 text-sm text-zinc-400">
						Límite de gasto de la clave: {dollars(limit.limit)}{RESETS[limit.reset ?? ''] ??
							''}{#if limit.remaining !== null}; quedan
							<span class={limit.remaining < 0.5 ? 'text-red-400' : 'text-zinc-200'}
								>{dollars(limit.remaining)}</span
							>{/if}. Se cambia en
						<a
							href="https://openrouter.ai/keys"
							target="_blank"
							rel="noreferrer"
							class="text-amber-400 hover:underline">openrouter.ai/keys</a
						>.
					</p>
				{/if}
			{/await}
			{#if data.openRouterConnected}
				<p
					class={[
						'mb-3 text-sm',
						data.openRouterConnected === 'ok' ? 'text-amber-400' : 'text-red-400'
					]}
				>
					{{
						ok: '✓ Conectado con OpenRouter: la familia ya tiene su clave.',
						cancelado: 'No se ha conectado: se canceló en OpenRouter.',
						caducado:
							'No se ha conectado: tardó demasiado o se empezó en otro navegador. Prueba otra vez.'
					}[data.openRouterConnected] ??
						'No se ha podido conectar con OpenRouter. Prueba otra vez.'}
				</p>
			{/if}
			{#if admin}
				<!-- Off to OpenRouter and back (OAuth): not enhanced, the browser goes there itself. -->
				<form method="post" action="?seccion={tab}&/connectOpenRouter" class="mb-2">
					<button class={data.openRouter ? secondary : primary}
						>{data.openRouter
							? 'Volver a conectar con OpenRouter'
							: 'Conectar con OpenRouter'}</button
					>
				</form>
				<p class="mb-3 text-xs text-zinc-500">
					Entras en OpenRouter (o te creas la cuenta), lo autorizas y vuelves aquí con la clave
					hecha, con el nombre «Seilide», el de la familia y la fecha. Lo que se use se paga con el
					crédito de esa cuenta. Después, ponle un límite de gasto a la clave en openrouter.ai/keys;
					y si cambias de clave, borra allí la anterior.
				</p>
				<details class="text-sm">
					<summary class="cursor-pointer text-zinc-400 hover:text-white">
						O pega una clave a mano
					</summary>
					<form
						method="post"
						action="?seccion={tab}&/saveOpenRouter"
						use:enhance
						class="mt-2 flex gap-2"
					>
						<PasswordInput
							name="key"
							placeholder={data.openRouter ? 'Otra clave (vacía, quitarla)' : 'sk-or-…'}
							autocomplete="new-password"
							box="flex-1"
							class="{field} font-mono"
						/>
						<button class={primary}>Guardar</button>
					</form>
				</details>
			{/if}
			{#if form && 'openRouterProblem' in form}
				<p class="mt-3 text-sm text-red-400">{form.openRouterProblem}</p>
			{/if}
		</section>

		<section class={section} id="rutas">
			<h2 class="mb-1 font-semibold">Rutas (openrouteservice)</h2>
			<p class="mb-4 text-sm text-zinc-400">
				La clave de <a
					href="https://openrouteservice.org/dev/#/signup"
					target="_blank"
					rel="noreferrer"
					class="text-amber-400 hover:underline">openrouteservice</a
				> de la familia, gratis: con ella el modo carretera busca sitios y traza la ruta en coche, con
				sus indicaciones. Su plan gratuito da unas 2.000 rutas y 1.000 búsquedas al día. Se guarda cifrada.
			</p>
			{#if data.ors}
				<p class="mb-3 font-mono text-sm">{data.ors}</p>
			{/if}
			{#if admin}
				<form method="post" action="?seccion={tab}&/saveOrs" use:enhance class="flex gap-2">
					<PasswordInput
						name="key"
						placeholder={data.ors ? 'Otra clave (vacía, quitarla)' : 'La clave de openrouteservice'}
						autocomplete="new-password"
						box="flex-1"
						class="{field} font-mono"
					/>
					<button class={primary}>Guardar</button>
				</form>
			{/if}
			{#if form && 'orsProblem' in form}
				<p class="mt-3 text-sm text-red-400">{form.orsProblem}</p>
			{/if}
		</section>

		<h2 class={group}>Vuestra música y juegos</h2>

		<TuMusica {data} {form} {tab} />

		<TusJuegos {data} {form} {tab} />

		<!-- The house is optional (#253): last, with all that is only for it. -->
		<h2 class={group}>La casa</h2>

		<section class={section} id="casa">
			<h2 class="mb-1 font-semibold">Tu casa</h2>
			<p class="mb-4 text-sm text-zinc-400">
				La música y las series de tu jellycartoon, por su túnel: su dirección de fuera (<code
					>MEDIA_HOST</code
				>) y la clave que da en Ajustes → Casa → «Seilide». La clave se guarda cifrada y no sale de
				este servidor. El túnel es de cada casa: su rathole, en el servidor que quiera; Seilide no
				da uno.
			</p>

			{#if data.house}
				<p class="mb-4 text-sm">
					<span class="font-mono">{data.house.url}</span>
					<span class="block text-xs text-zinc-500">
						clave <span class="font-mono">{data.house.keyStart}</span> · cambiada el {day(
							data.house.updatedAt
						)}
					</span>
				</p>
			{/if}

			{#if admin}
				<!-- Not emptied after saving (SvelteKit resets a form by default): what is saved stays in view. -->
				<form
					method="post"
					action="?seccion={tab}&/saveHouse"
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
							placeholder="https://media.tu-dominio.com"
							value={data.house?.url ?? ''}
							class="mt-1 {field} font-mono"
						/>
					</label>
					<label class="block text-sm">
						Dirección de jellycartoon <span class="text-zinc-500">(opcional)</span>
						<input
							name="webUrl"
							placeholder="https://jellycartoon.tu-dominio.com"
							value={data.house?.webUrl ?? ''}
							class="mt-1 {field} font-mono"
						/>
						<span class="mt-1 block text-xs text-zinc-500">
							La de la app en casa: las secciones de casa del menú (Series, Cine…) llevan allí. Solo
							abre en casa o con la VPN.
						</span>
					</label>
					<label class="block text-sm">
						Clave {#if data.house}<span class="text-zinc-500">(vacía, la de ahora)</span>{/if}
						<PasswordInput
							name="key"
							required={!data.house}
							autocomplete="new-password"
							box="mt-1"
							class="{field} font-mono"
						/>
					</label>
					<button class={primary}>Guardar</button>
				</form>
			{/if}

			{#if data.house}
				<div class="flex flex-wrap gap-2">
					<form method="post" action="?seccion={tab}&/testHouse" use:enhance>
						<button class={secondary}>Probar</button>
					</form>
					{#if admin}
						<ConfirmForm
							action="?seccion={tab}&/forgetHouse"
							label="Desconectar"
							question="¿Desconectar la casa? Para volver a conectarla harán falta su dirección y una clave nueva."
							yes="Sí, desconectar"
							class={secondary}
						/>
					{/if}
				</div>
			{/if}
			{#if form && 'houseOk' in form}
				<p class="mt-3 text-sm text-green-400">✓ {form.houseOk}</p>
			{/if}
			{#if form && 'houseProblem' in form}
				<p class="mt-3 text-sm text-red-400">{form.houseProblem}</p>
			{/if}
		</section>

		<CasaMusica {data} {form} {tab} />

		<section class={section} id="clave-casa">
			<h2 class="mb-1 font-semibold">Clave para la casa</h2>
			<p class="mb-4 text-sm text-zinc-400">
				Para que jellycartoon use la nevera y las recetas de aquí: su voz («apunta leche», «vamos a
				hacer los macarrones») y su tele. Se pega en su Ajustes → Casa → «Seilide». Al revés que la
				de arriba: esta la da Seilide a la casa.
			</p>

			{#if form && 'houseKey' in form}
				<div class="mb-4 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
					<p class="mb-1">Clave de «{form.houseKeyName}»:</p>
					<p class="font-mono break-all text-amber-300 select-all">{form.houseKey}</p>
					<p class="mt-1 text-xs text-zinc-400">Cópiala ahora: no se vuelve a enseñar.</p>
				</div>
			{/if}

			{#if data.houseKeys.length}
				<ul class="mb-4 divide-y divide-zinc-800 text-sm">
					{#each data.houseKeys as k (k.id)}
						<li class="flex items-center justify-between gap-2 py-2">
							<span>
								{k.name}
								<span class="block text-xs text-zinc-500">
									<span class="font-mono">{k.start}…</span> · creada el {day(k.createdAt)}
									{#if k.lastUsedAt}· usada el {day(k.lastUsedAt)}{:else}· sin usar{/if}
								</span>
							</span>
							{#if admin}
								<form method="post" action="?seccion={tab}&/deleteHouseKey" use:enhance>
									<input type="hidden" name="id" value={k.id} />
									<button class={secondary}>Quitar</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			{#if admin}
				<form method="post" action="?seccion={tab}&/createHouseKey" use:enhance class="flex gap-2">
					<input
						name="name"
						maxlength="32"
						required
						placeholder="Casa"
						class="{field} min-w-0 flex-1"
					/>
					<button class={primary}>Nueva clave</button>
				</form>
			{/if}
			{#if form && 'houseKeyProblem' in form}
				<p class="mt-3 text-sm text-red-400">{form.houseKeyProblem}</p>
			{/if}
		</section>

		<EntrarConLaNube {data} {form} {tab} />
	{/if}

	{#if tab === 'cuenta'}
		<section class={section} id="mis-datos">
			<h2 class="mb-1 font-semibold">Tus datos</h2>
			<p class="mb-4 text-sm text-zinc-400">
				Un zip con lo tuyo y lo que has escrito en lo compartido, con tus fotos, audios y
				documentos. Nada de otras personas. Los Papeles van descifrados: guárdalo con cuidado.
			</p>
			<a href="/ajustes/mis-datos" download data-sveltekit-reload class={secondary}
				>Descargar mis datos</a
			>
			<p class="mt-4 text-sm">
				<a href="/privacidad" class="text-amber-400 hover:underline"
					>Qué se guarda, quién lo ve y a dónde sale</a
				>
			</p>
		</section>

		<section class={section} id="contrasena">
			<h2 class="mb-1 font-semibold">Contraseña</h2>
			<p class="mb-4 text-sm text-zinc-400">
				Al cambiarla se cierra tu sesión en los demás aparatos, y te avisamos por correo.
			</p>
			<form method="post" action="?seccion={tab}&/changePassword" use:enhance class="space-y-3">
				<PasswordInput
					name="current"
					required
					placeholder="Tu contraseña de ahora"
					autocomplete="current-password"
					class={field}
				/>
				<PasswordInput
					name="password"
					required
					minlength={10}
					placeholder="La nueva, de 10 caracteres por lo menos"
					autocomplete="new-password"
					class={field}
				/>
				<button class={secondary}>Cambiar</button>
			</form>
			{#if form && 'passwordProblem' in form}
				<p class="mt-3 text-sm text-red-400">{form.passwordProblem}</p>
			{:else if form && 'saved' in form && form.saved === 'password'}
				<p role="status" class="mt-3 text-sm text-green-400">✓ Contraseña cambiada</p>
			{/if}
		</section>

		<section class={section} id="dos-pasos">
			<h2 class="mb-1 font-semibold">Verificación en dos pasos</h2>
			<p class="mb-4 text-sm text-zinc-400">
				Tras la contraseña, un código de una app (Proton Pass, Aegis, Google Authenticator…). Esta
				app está en internet: mejor con ella.
			</p>

			{#if data.twoFactor}
				<p class="mb-3 text-sm text-green-400">✓ Activada</p>
				{#if form && 'newBackupCodes' in form}
					<p class="mb-2 text-sm">
						Tus códigos de recuperación nuevos, uno por cada vez sin el móvil. Los de antes ya no
						valen. Guárdalos fuera del móvil (en papel, o en otro aparato):
					</p>
					<CodigosRecuperacion codes={[form.newBackupCodes ?? []].flat()} />
				{/if}
				<p class="mb-2 text-sm text-zinc-400">
					Para generar códigos de recuperación nuevos o quitarla: tu contraseña y el código de ahora
					en tu app (o uno de recuperación, si no tienes la app).
				</p>
				<form method="post" action="?seccion={tab}&/newBackupCodes" use:enhance class="space-y-2">
					<PasswordInput
						name="password"
						required
						placeholder="Tu contraseña"
						autocomplete="current-password"
						class={field}
					/>
					<input
						name="code"
						required
						autocomplete="one-time-code"
						placeholder="Código de la app o de recuperación"
						class="{field} font-mono"
					/>
					<div class="flex flex-wrap gap-2">
						<button class={secondary}>Generar códigos de recuperación nuevos</button>
						<button class={secondary} formaction="?seccion={tab}&/disableTwoFactor">Quitar</button>
					</div>
				</form>
			{:else if form && 'totpQr' in form}
				<p class="mb-2 text-sm">1. Escanea el código con tu app:</p>
				<img
					src={form.totpQr}
					alt="Código QR para la app de verificación"
					class="mb-2 rounded bg-claro p-2"
				/>
				<p class="mb-4 font-mono text-xs break-all text-zinc-500 select-all">{form.totpURI}</p>
				<p class="mb-2 text-sm">
					2. Guarda estos códigos de recuperación, uno por cada vez sin el móvil:
				</p>
				<CodigosRecuperacion codes={[form.backupCodes ?? []].flat()} />
				<p class="mb-2 text-sm">3. Escribe el código que da ahora la app:</p>
				<form
					method="post"
					action="?seccion={tab}&/confirmTwoFactor"
					use:enhance
					class="flex gap-2"
				>
					<input
						name="code"
						required
						inputmode="numeric"
						autocomplete="one-time-code"
						class="{field} flex-1 font-mono tracking-widest"
					/>
					<button class={primary}>Activar</button>
				</form>
			{:else}
				<form method="post" action="?seccion={tab}&/enableTwoFactor" use:enhance class="flex gap-2">
					<PasswordInput
						name="password"
						required
						placeholder="Tu contraseña"
						autocomplete="current-password"
						box="flex-1"
						class={field}
					/>
					<button class={primary}>Empezar</button>
				</form>
			{/if}
			{#if form && 'twoFactorProblem' in form}
				<p class="mt-3 text-sm text-red-400">{form.twoFactorProblem}</p>
			{/if}
		</section>

		<section class={section} id="sesiones">
			<h2 class="mb-1 font-semibold">Dónde tienes la sesión abierta</h2>
			<p class="mb-4 text-sm text-zinc-400">
				Si pierdes un móvil o te lo roban, cierra aquí su sesión: deja de entrar en Seilide al
				momento, sin cambiar la contraseña. Si tenía los enchufes, dile también al satélite «bloquea
				los enchufes».
			</p>
			<form method="post" action="?seccion={tab}&/closeSession" use:enhance>
				<ul class="mb-3 divide-y divide-zinc-800">
					{#each data.sessions as s (s.id)}
						<li class="flex items-center justify-between gap-3 py-2">
							<div class="min-w-0 text-sm">
								<p class="text-zinc-200">
									{s.device}
									{#if s.current}<span class="ml-1 text-xs text-green-400">· este</span>{/if}
								</p>
								<p class="text-xs text-zinc-500">
									Desde el {sessionDay.format(s.createdAt)} · usada el {sessionDay.format(
										s.updatedAt
									)}{s.ip ? ` · ${s.ip}` : ''}
								</p>
							</div>
							{#if !s.current}
								<button class={secondary} name="id" value={s.id}>Cerrar</button>
							{/if}
						</li>
					{/each}
				</ul>
				{#if data.sessions.length > 1}
					<label class="mb-3 block text-sm text-zinc-300">
						{data.twoFactor
							? 'Para cerrar, el código de tu app (o uno de recuperación)'
							: 'Para cerrar, tu contraseña'}
						{#if data.twoFactor}
							<input
								name="confirm"
								required
								autocomplete="one-time-code"
								placeholder="123456"
								class="{field} mt-1"
							/>
						{:else}
							<PasswordInput
								name="confirm"
								required
								autocomplete="current-password"
								placeholder="Tu contraseña"
								class="{field} mt-1"
							/>
						{/if}
					</label>
					<button class={secondary} formaction="?seccion={tab}&/closeOtherSessions"
						>Cerrar todas las demás</button
					>
				{/if}
			</form>
			{#if form && 'sessionsProblem' in form}
				<p class="mt-3 text-sm text-red-400">{form.sessionsProblem}</p>
			{:else if form && 'saved' in form && (form.saved === 'session' || form.saved === 'sessions')}
				<p role="status" class="mt-3 text-sm text-green-400">
					✓ {form.saved === 'session' ? 'Sesión cerrada' : 'Cerradas las demás sesiones'}
				</p>
			{/if}
		</section>

		<!-- What has no way back, together and last. -->
		{#if (form && 'left' in form) || data.leaving.kind === 'stays' || data.leaving.kind === 'handOverFirst'}
			<section class={section} id="salir-familia">
				<h2 class="mb-1 font-semibold">Salir de la familia</h2>
				{#if form && 'left' in form && typeof form.left === 'object'}
					<p class="text-sm text-green-400">
						✓ Ya has salido. Ahora estás en «{form.left.family}», con lo tuyo. Puedes cambiarle el
						nombre e invitar a quien quieras, en la pestaña Familia.
					</p>
				{:else if data.leaving.kind === 'handOverFirst'}
					<p class="text-sm text-zinc-400">
						Eres quien administra la familia y hay más adultos. Antes tienes que
						<a class="text-amber-500 hover:underline" href="?seccion=familia#administracion"
							>pasarle la administración a uno de ellos</a
						>.
					</p>
				{:else}
					<p class="mb-4 text-sm text-zinc-400">
						Conservas tu cuenta y pasas a tu propia familia, con tus viajes, paseos, notas, fotos y
						medicación, y una copia de lo que compartes. Dejas de ver todo lo demás de esta familia,
						como los gastos, la nevera y las recetas, y la casa.
					</p>
					<ConfirmForm
						action="?seccion={tab}&/leaveFamily"
						label="Salir de la familia"
						question="¿Salir de la familia? Para volver, tendrían que invitarte."
						yes="Sí, salir"
						class={secondary}
					/>
				{/if}
				{#if form && 'leaveProblem' in form}
					<p class="mt-3 text-sm text-red-400">{form.leaveProblem}</p>
				{/if}
			</section>
		{/if}

		{#if data.deletion}
			<section class={section} id="eliminar-cuenta">
				<h2 class="mb-1 font-semibold">Eliminar mi cuenta</h2>
				{#if data.deletion.kind === 'handOverFirst'}
					<p class="text-sm text-zinc-400">
						Eres quien administra la familia y hay más adultos. Antes tienes que
						<a class="text-amber-500 hover:underline" href="?seccion=familia#administracion"
							>pasarle la administración a uno de ellos</a
						>.
					</p>
				{:else}
					<p class="mb-4 text-sm text-zinc-400">
						{#if data.deletion.kind === 'lastAdult'}
							Eres el único adulto: se borraría también toda la familia{data.deletion.kids.length
								? `, y las cuentas de ${data.deletion.kids.join(', ')}`
								: ''}.
						{:else}
							Se borra lo tuyo, y lo que compartes sigue en la familia.
						{/if}
						Te mandamos un correo con un enlace, y allí se ve todo lo que se pierde y se confirma. No
						se borra nada todavía.
					</p>
					{#if form && 'deletionAsked' in form}
						<p class="text-sm text-green-400">✓ Mira tu correo. El enlace dura 24 horas.</p>
					{:else}
						<form method="post" action="?seccion={tab}&/requestDeletion" use:enhance>
							<button class={secondary}>Eliminar mi cuenta</button>
						</form>
					{/if}
				{/if}
				{#if form && 'deletionProblem' in form}
					<p class="mt-3 text-sm text-red-400">{form.deletionProblem}</p>
				{/if}
			</section>
		{/if}
	{/if}
</div>
