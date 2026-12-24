<script lang="ts">
	import { enhance } from '$app/forms';
	import { PUBLIC_TURNSTILE_SITE_KEY } from '$app/env/public';
	import { installApp } from '#lib/install-app.svelte.ts';
	import InstallApp from '#lib/components/InstallApp.svelte';
	import Dibujo from 'comun/components/Dibujo.svelte';
	import Caracol from '#lib/components/Caracol.svelte';
	import Turnstile from '#lib/components/Turnstile.svelte';
	import SectionIcon, { type Section } from 'comun/components/SectionIcon.svelte';
	import { field } from '#lib/styles.ts';

	/** What «Pedir acceso» answered: asked, or what was typed back with what is wrong. */
	let {
		form
	}: {
		form?: {
			asked?: boolean;
			name?: string;
			email?: string;
			message?: string | null;
			error?: string;
		} | null;
	} = $props();

	const FEATURES: { icon: Section; title: string; text: string }[] = [
		{
			icon: 'nevera',
			title: 'Nevera',
			text: 'Post-its para todos y la lista de la compra, que se tacha en el súper.'
		},
		{
			icon: 'recetas',
			title: 'Recetas',
			text: 'El recetario de la familia y el modo cocina: los pasos en grande y los temporizadores, con las manos libres.'
		},
		{
			icon: 'agenda',
			title: 'Agenda',
			text: 'Cumpleaños, citas y alarmas, con aviso en el móvil y en el calendario de cada uno.'
		},
		{
			icon: 'gastos',
			title: 'Dinero',
			text: 'Haz una foto al ticket y se apunta solo, con los gastos fijos de cada mes y lo que entra. Y los papeles importantes, cifrados.'
		},
		{
			icon: 'preguntar',
			title: 'La voz',
			text: 'Háblale desde el móvil, o desde un altavoz en cada cuarto: «pon un temporizador», «¿qué tenemos hoy?».'
		},
		{
			icon: 'paseos',
			title: 'Paseos',
			text: 'Tu ruta con el móvil en el bolsillo, con fotos y notas de voz por el camino.'
		},
		{
			icon: 'llamadas',
			title: 'Llamadas',
			text: 'Llama con un toque a los tuyos, y a la familia de los abuelos si la enlazáis.'
		},
		{
			icon: 'viajes',
			title: 'Viajes',
			text: 'El modo carretera: la radio, tus podcasts y tus sitios guardados, en el coche.'
		},
		{
			icon: 'musica',
			title: 'Tu casa',
			text: 'Si tienes un servidor en casa, su música y sus series, también fuera.'
		}
	];

	/**
	 * How it looks inside (#495): phone screenshots of an invented family, made again with
	 * scripts/capturas/capturas.ts (static/capturas/). 390 × 844, at twice the pixels.
	 */
	const SHOTS: { file: string; title: string; alt: string }[] = [
		{
			file: 'gastos',
			title: 'Dinero',
			alt: 'Los gastos del mes por categorías, comparados con el mes anterior, y los tickets debajo'
		},
		{
			file: 'agenda',
			title: 'Agenda',
			alt: 'La semana de la familia: natación, fútbol, la reunión del cole, cada cosa con quien va'
		},
		{
			file: 'carretera',
			title: 'Modo carretera',
			alt: 'Botones grandes para el coche: radio, música, listas, podcasts y ruta, y el micrófono'
		},
		{
			file: 'musica',
			title: 'Música',
			alt: 'Los discos de la casa con sus portadas, para escucharlos también fuera'
		}
	];

	/** The house's install (#103), from its last release. */
	const INSTALL =
		'curl -fsSL https://raw.githubusercontent.com/yellowmachine/jellycartoon/main/install.sh | sh';

	let sending = $state(false);
	/** The robots' check, and whether it has let this one through; without its key, nothing to check. */
	let robots = $state<Turnstile>();
	let checked = $state(!PUBLIC_TURNSTILE_SITE_KEY);
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(INSTALL);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<div class="mx-auto max-w-4xl">
	<header class="flex items-center justify-between">
		<span class="text-xl font-bold text-amber-400">Seilide</span>
		<a href="/login" class="rounded-md border border-zinc-700 px-3 py-1 text-sm hover:bg-zinc-900">
			Entrar
		</a>
	</header>

	<section class="py-16 text-center sm:py-24">
		<!-- The snail on its way, the trail back to the house: the house, carried along. -->
		<Dibujo name="portada" class="mx-auto mb-8 max-w-md text-zinc-100" />
		<h1 class="text-4xl font-bold sm:text-5xl">Las cosas de casa, en un solo sitio</h1>
		<!-- The name, said as a Spanish speaker would (Irish /ˈʃɛlʲɪdʲə/): «sh» as in «show». -->
		<p
			class="mt-3 flex flex-col items-center justify-center gap-1 text-sm text-zinc-400 sm:flex-row sm:gap-2"
		>
			<Caracol class="w-8 shrink-0 text-emerald-500" />
			<span>
				<i>Seilide</i> (se dice «shé-li-ye») es «caracol» en irlandés: lleva la casa a cuestas.
			</span>
		</p>
		<p class="mx-auto mt-4 max-w-2xl text-lg text-zinc-400">
			La nevera, las recetas, la agenda y los gastos de tu familia, desde el móvil de cada uno. Y se
			le puede hablar: «apunta leche en la lista».
		</p>
		<a
			href="#pedir"
			class="mt-8 inline-block rounded-md bg-amber-500 px-5 py-2.5 font-medium text-zinc-950 hover:bg-amber-400"
		>
			Pedir acceso
		</a>
	</section>

	<!-- Sideways on a phone, one beside the other from sm. -->
	<section aria-label="Cómo se ve" class="mb-12">
		<ul
			class="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0"
		>
			{#each SHOTS as shot (shot.file)}
				<li class="w-52 shrink-0 snap-center sm:w-auto">
					<figure>
						<img
							src="/capturas/{shot.file}.webp"
							alt={shot.alt}
							width="390"
							height="844"
							loading="lazy"
							decoding="async"
							class="h-auto w-full rounded-xl border border-zinc-800"
						/>
						<figcaption class="mt-2 text-center text-sm text-zinc-400">{shot.title}</figcaption>
					</figure>
				</li>
			{/each}
		</ul>
		<p class="mt-2 text-center text-xs text-zinc-500">Con una familia de ejemplo.</p>
		<!-- The family's guide (#495), each screen told step by step. -->
		<p class="mt-3 text-center text-sm">
			<a href="https://docs.seilide.app/guia/" class="text-amber-400 hover:underline"
				>Ver todo lo que hace →</a
			>
		</p>
	</section>

	<section class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		{#each FEATURES as f (f.title)}
			<div class="rounded-md border border-zinc-800 p-4">
				<SectionIcon name={f.icon} class="h-7 w-7 text-amber-400" />
				<h2 class="mt-2 font-semibold">{f.title}</h2>
				<p class="text-sm text-zinc-400">{f.text}</p>
			</div>
		{/each}
	</section>

	<!-- Hidden once opened as an app (InstallApp). -->
	{#if !installApp.installed}
		<section id="instalar" class="mt-12 rounded-md border border-zinc-800 p-6 text-zinc-400">
			<h2 class="mb-2 font-semibold text-zinc-100">Instálala en el móvil o el PC</h2>
			<p class="mb-4 text-sm">
				Seilide es una web que se instala como una app, sin tienda: con su icono, a pantalla
				completa y con avisos aunque esté cerrada. Puedes instalarla ya y entrar cuando tengas
				acceso.
			</p>
			<InstallApp others />
		</section>
	{/if}

	<section class="mt-6 rounded-md border border-zinc-800 p-6 text-zinc-400">
		<h2 class="mb-2 font-semibold text-zinc-100">Cada familia, lo suyo</h2>
		<p class="text-sm">
			Lo de tu familia solo lo ve tu familia: la base de datos separa a cada una por sí misma, no
			por un filtro que alguien pueda olvidar. Entra quien invitas, con verificación en dos pasos si
			quiere.
		</p>
	</section>

	<section id="casa" class="mt-6 rounded-md border border-zinc-800 p-6 text-zinc-400">
		<h2 class="mb-2 font-semibold text-zinc-100">Tu servidor en casa</h2>
		<p class="text-sm">
			Con JellyCartoon, un ordenador de casa guarda vuestras series, películas y música, y las pone
			en la tele, el móvil y la tablet. Es libre y gratis, y lo tuyo no sale de casa. Se instala en
			un PC con Linux y Docker (Bazzite-DX o Aurora-DX, por ejemplo), pegando esto en una terminal:
		</p>
		<div class="mt-4 flex items-center gap-2 rounded-md bg-zinc-900 p-3">
			<code class="min-w-0 flex-1 overflow-x-auto font-mono text-xs whitespace-nowrap text-zinc-100"
				>{INSTALL}</code
			>
			<button
				type="button"
				onclick={copy}
				class="shrink-0 rounded-md border border-zinc-700 px-3 py-1 text-sm hover:bg-zinc-800"
			>
				{copied ? 'Copiado' : 'Copiar'}
			</button>
		</div>
		<p class="mt-3 text-sm">
			Hace unas preguntas y al final te dice la dirección para abrirlo. Más detalles en
			<a
				href="https://github.com/yellowmachine/jellycartoon#producción"
				class="text-amber-400 hover:underline">su página</a
			>.
		</p>
	</section>

	<section id="pedir" class="mx-auto mt-16 mb-24 max-w-md scroll-mt-8">
		<h2 class="text-center text-2xl font-bold">Pedir acceso</h2>
		{#if form?.asked}
			<p class="mt-6 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
				¡Apuntado! Cuando tengas acceso te llegará un correo con el enlace para crear tu familia.
			</p>
		{:else}
			<p class="mt-2 mb-6 text-center text-sm text-zinc-400">
				De momento entran pocas familias. Déjanos tu email y te escribimos.
			</p>
			<form
				method="post"
				action="?/ask"
				class="space-y-4"
				use:enhance={() => {
					sending = true;
					return async ({ result, update }) => {
						await update();
						if (result.type !== 'success') robots?.reset();
						sending = false;
					};
				}}
			>
				<label class="block text-sm">
					Nombre
					<input
						name="name"
						required
						maxlength={100}
						autocomplete="name"
						value={form?.name ?? ''}
						class="mt-1 {field}"
					/>
				</label>
				<label class="block text-sm">
					Email
					<input
						type="email"
						name="email"
						required
						maxlength={200}
						autocomplete="email"
						value={form?.email ?? ''}
						class="mt-1 {field}"
					/>
				</label>
				<label class="block text-sm">
					¿Para qué la usaríais? <span class="text-zinc-500">(si quieres)</span>
					<textarea name="message" rows="3" maxlength={2000} class="mt-1 {field}"
						>{form?.message ?? ''}</textarea
					>
				</label>
				<!-- Only robots see it, and fill it in (+page.server.ts). -->
				<input name="web" tabindex="-1" autocomplete="off" aria-hidden="true" class="hidden" />
				{#if PUBLIC_TURNSTILE_SITE_KEY}
					<Turnstile
						siteKey={PUBLIC_TURNSTILE_SITE_KEY}
						bind:this={robots}
						onready={(ready) => (checked = ready)}
					/>
				{/if}
				{#if form?.error}
					<p class="text-sm text-red-400">{form.error}</p>
				{/if}
				<button
					disabled={sending || !checked}
					class="w-full rounded-md bg-amber-500 py-2 font-medium text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
				>
					{sending ? 'Enviando…' : 'Pedir acceso'}
				</button>
				<p class="text-center text-xs text-zinc-500">
					Se guarda para responderte. <a href="/privacidad" class="text-amber-400 hover:underline"
						>Privacidad</a
					>
				</p>
			</form>
			<p class="mt-4 text-center text-sm text-zinc-400">
				¿Ya tienes invitación? <a href="/login" class="text-amber-400 hover:underline"
					>Crea tu cuenta</a
				>
			</p>
		{/if}
	</section>
	<footer class="border-t border-zinc-800 py-6 text-center text-sm">
		<a href="/privacidad" class="text-zinc-400 hover:text-white">Privacidad</a>
	</footer>
</div>
