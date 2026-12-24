<script lang="ts">
	import { section } from '#lib/styles.ts';
	import type { PageProps } from './$types';

	/**
	 * What Seilide keeps, who sees it and where it goes (GDPR, arts. 13 and 14), for whoever has an
	 * account and whoever is about to. Kept true by hand: a new service that is sent something, a new
	 * time things are kept or a new kind of health data, here too, and its date.
	 */
	let { data }: PageProps = $props();

	const REVIEWED = '24 de diciembre de 2026';

	/** Each with what it is sent, and when. */
	const SERVICES: { name: string; when: string; what: string }[] = [
		{
			name: 'OpenRouter y la empresa del modelo de IA',
			when: 'Solo si tu familia pone su clave de IA',
			what: 'Lo que hace falta para lo que pides: tu voz, si no se transcribe en vuestra casa; lo que dices o escribes; la foto de un ticket o el texto de una factura; y lo de la familia que se necesita para responderte (la agenda, el dinero, las notas, los viajes, la medicación si hablas de ella…). También lo que Seilide aprende o propone a partir de lo hablado. Va con la cuenta de tu familia en OpenRouter, donde se elige si se permiten modelos que entrenan con los datos.'
		},
		{
			name: 'Un buscador, a través de OpenRouter',
			when: 'Solo si tu familia activa buscar en internet',
			what: 'Lo que se busca. A la IA se le pide que no ponga nombres, direcciones, importes ni salud.'
		},
		{
			name: 'openrouteservice (HeiGIT, Alemania)',
			when: 'Si tu familia pone su clave: rutas y direcciones',
			what: 'El origen, el destino y las paradas, o el punto del que se quiere la dirección.'
		},
		{
			name: 'Open-Meteo',
			when: 'El tiempo',
			what: 'Las coordenadas de vuestra casa, de un destino o de un lugar que preguntes. Sin decir de quién son.'
		},
		{
			name: 'Google, Apple, Mozilla o Microsoft, según tu navegador',
			when: 'Si activas los avisos en el móvil',
			what: 'El aviso, cifrado para tu aparato: lo entregan sin poder leerlo.'
		},
		{
			name: 'Proton',
			when: 'Los correos',
			what: 'Tu dirección y el correo: invitaciones, contraseña, avisos de seguridad y, si lo eliges, lo que llega a tu buzón.'
		},
		{
			name: 'Cloudflare Turnstile (empresa de Estados Unidos)',
			when: 'Al llegar al formulario de pedir acceso, en la portada',
			what: 'Comprueba que no eres un robot. Recibe tu dirección IP y datos técnicos de tu navegador y de la conexión, no lo que escribes. Cloudflare los usa también para detectar mejor a los robots.'
		},
		{
			name: 'bunq',
			when: 'Solo si conectas tu cuenta de ese banco',
			what: 'Seilide le pide tus movimientos con la clave que le das.'
		},
		{
			name: 'Scaleway (Francia)',
			when: 'Siempre',
			what: 'Guarda la llave con la que se abren las claves de cada familia. No recibe vuestros datos.'
		},
		{
			name: 'Cloudflare R2 (empresa de Estados Unidos)',
			when: 'Cada noche',
			what: 'La copia de seguridad, cifrada antes de salir: no puede leerla.'
		},
		{
			name: 'Emisoras, canales, podcasts, juegos y algunos mapas',
			when: 'Si los abres',
			what: 'Tu navegador los pide directamente a quien los publica, que ve tu dirección IP, como al entrar en su web.'
		}
	];

	const KEPT: { what: string; time: string }[] = [
		{ what: 'Tu cuenta y lo que guardas', time: 'Hasta que lo borras o eliminas la cuenta' },
		{ what: 'Lo que le has dicho a la voz', time: '14 días' },
		{
			what: 'La conversación de Preguntar',
			time: '30 días. Los informes que guardas, hasta que los borras'
		},
		{ what: 'Los avisos del buzón', time: '60 días' },
		{ what: 'Qué secciones abres', time: '90 días' },
		{
			what: 'Las copias de seguridad',
			time: 'Las 7 últimas noches: lo borrado tarda eso en irse de ellas'
		},
		{
			what: 'Si pides acceso: tu nombre, tu correo y lo que escribas',
			time: 'Hasta que pidas que se borre'
		}
	];

	const h2 = 'mb-3 text-lg font-semibold';
	const link = 'text-amber-400 hover:underline';
</script>

<svelte:head>
	<title>Privacidad · Seilide</title>
</svelte:head>

<article class="mx-auto max-w-2xl text-zinc-300">
	<h1 class="mb-2 text-2xl font-bold text-white">Privacidad</h1>
	<p class="mb-6 text-sm text-zinc-500">Revisada el {REVIEWED}.</p>

	<section class={section}>
		<h2 class={h2}>En corto</h2>
		<ul class="list-disc space-y-2 pl-5">
			<li>Seilide guarda lo que tu familia pone en él, para que lo use tu familia. Nada más.</li>
			<li>Sin anuncios, sin vender datos y sin contadores de otras empresas.</li>
			<li>
				La IA la elige y la paga cada familia. Sin su clave, no se le manda nada; con ella, sí sale
				de Seilide lo que le pides.
			</li>
			<li>Puedes descargar lo tuyo y borrar tu cuenta cuando quieras.</li>
		</ul>
	</section>

	<section class={section}>
		<h2 class={h2}>Quién responde</h2>
		{#if data.who}
			<p>
				{data.who.name}. Para cualquier cosa de tus datos:
				<a href="mailto:{data.who.email}" class={link}>{data.who.email}</a>.
			</p>
		{:else}
			<p class="text-amber-300">Quien administra este Seilide aún no ha puesto aquí sus datos.</p>
		{/if}
		{#if data.hosting}<p class="mt-2">Los servidores: {data.hosting}.</p>{/if}
	</section>

	<section class={section}>
		<h2 class={h2}>Qué se guarda, y para qué</h2>
		<ul class="list-disc space-y-2 pl-5">
			<li>
				<strong>Tu cuenta:</strong> nombre, correo, contraseña (no se puede leer) y sesiones abiertas,
				con su aparato y dirección IP.
			</li>
			<li>
				<strong>Lo que pones o usas:</strong> agenda, dinero, papeles, notas, mensajes, viajes y paseos
				con su recorrido, fotos, enchufes, lo que ves y escuchas si lo activas…
			</li>
			<li>
				<strong>Salud, si la pones:</strong> la medicación, la ficha de salud y tu peso. Solo para enseñártelos
				y avisarte.
			</li>
			<li>
				<strong>Qué secciones abre cada uno</strong>, y cuándo, para saber qué se usa. No qué haces
				dentro.
			</li>
			<li>
				<strong>Registros técnicos</strong>, para arreglar fallos. Pueden llevar el texto de una
				alarma, una cita o una regla.
			</li>
		</ul>
		<p class="mt-3">
			Se usan para darte el servicio que pides. La salud, porque tú consientes al ponerla, y dejas
			de consentir al borrarla. Los registros y las secciones que se abren, por el interés de que
			Seilide funcione y mejore: puedes oponerte escribiendo. Nada es obligatorio, salvo el nombre y
			el correo para tener cuenta. Seilide no toma decisiones sobre ti que tengan efectos legales.
		</p>
		<p class="mt-3">
			Si otra persona de la familia escribe algo de ti (una cita, tu medicación), viene de ella.
		</p>
	</section>

	<section class={section}>
		<h2 class={h2}>Quién lo ve</h2>
		<ul class="list-disc space-y-2 pl-5">
			<li>
				<strong>Los adultos de tu familia:</strong> lo que es de todos, como la agenda, el dinero, los
				papeles y la medicación.
			</li>
			<li>
				<strong>Solo tú:</strong> tus viajes, paseos, notas sin compartir, lo que hablas con Preguntar,
				tu buzón y tu ficha de salud, mientras no la compartas.
			</li>
			<li>
				<strong>Los peques:</strong> solo sus secciones. Su cuenta la crea y la quita un adulto de su
				familia, que responde de lo que se guarda de ellos.
			</li>
			<li>
				<strong>Otras familias:</strong> nada, salvo que os vinculéis para llamaros y escribiros, o que
				tú mandes un enlace o tu ubicación. Quien tenga el enlace de un viaje, un paseo o el calendario
				lo ve.
			</li>
			<li>
				<strong>Quien administra Seilide:</strong> en su página ve las familias, sus correos, lo que ocupan
				y qué secciones se abren. Como lleva el servidor, técnicamente podría llegar a lo que no va cifrado
				de extremo a extremo.
			</li>
			<li>
				<strong>Otras aplicaciones</strong> donde uses «Entrar con Seilide»: tu nombre, tu correo y cuál
				es tu familia.
			</li>
		</ul>
	</section>

	<section class={section}>
		<h2 class={h2}>Cómo se protege</h2>
		<ul class="list-disc space-y-2 pl-5">
			<li>
				<strong>Mensajes:</strong> cifrados de extremo a extremo. Seilide los reparte sin poder leerlos;
				sabe quién escribe a quién y cuándo.
			</li>
			<li>
				<strong>Papeles, fichas de salud y claves:</strong> cifrados con una llave de cada familia.
			</li>
			<li>
				<strong>Lo demás:</strong> la base de datos separa a cada familia y lo que es solo de una persona,
				y todo viaja cifrado.
			</li>
		</ul>
	</section>

	<section class={section}>
		<h2 class={h2}>A quién sale</h2>
		<dl class="space-y-4">
			{#each SERVICES as s (s.name)}
				<div>
					<dt class="font-medium text-white">{s.name}</dt>
					<dd class="text-sm text-zinc-400">{s.when}</dd>
					<dd>{s.what}</dd>
				</div>
			{/each}
		</dl>
		<p class="mt-4">
			Algunas de estas empresas, como OpenRouter, Google, Apple o Cloudflare, son de Estados Unidos,
			y sus condiciones dicen cómo tratan lo que reciben. Las de
			<a href="https://openrouter.ai/privacy" target="_blank" rel="noreferrer" class={link}
				>OpenRouter</a
			> avisan de que algunos modelos pueden entrenar con lo que se les manda.
		</p>
	</section>

	<section class={section}>
		<h2 class={h2}>Cuánto se guarda</h2>
		<dl class="space-y-3">
			{#each KEPT as k (k.what)}
				<div>
					<dt class="font-medium text-white">{k.what}</dt>
					<dd>{k.time}.</dd>
				</div>
			{/each}
		</dl>
		<p class="mt-4">
			Al eliminar tu cuenta se va lo que es solo tuyo. Lo compartido con tu familia se queda con
			ella, con tu nombre si aparece.
		</p>
	</section>

	<section class={section}>
		<h2 class={h2}>En tu aparato</h2>
		<p>
			Solo hay cookies necesarias: tu sesión, los aparatos de confianza y la entrada de los peques.
			Tu navegador guarda también ajustes y lo que se ve sin conexión, como los teléfonos de
			Emergencias o la música que lleves.
		</p>
	</section>

	<section class={section}>
		<h2 class={h2}>Tus derechos</h2>
		<ul class="list-disc space-y-2 pl-5">
			<li>
				<strong>Ver y llevarte lo tuyo:</strong>
				<a href="/ajustes?seccion=cuenta#mis-datos" class={link}>Ajustes → Cuenta → Tus datos</a>,
				en un zip.
			</li>
			<li><strong>Corregirlo o borrarlo:</strong> en cada sección.</li>
			<li>
				<strong>Irte:</strong>
				<a href="/ajustes?seccion=cuenta#eliminar-cuenta" class={link}
					>Ajustes → Cuenta → Eliminar mi cuenta</a
				>.
			</li>
			<li>
				<strong>Oponerte, limitar su uso</strong> o lo que no puedas hacer tú: escribe
				{#if data.who}a <a href="mailto:{data.who.email}" class={link}>{data.who.email}</a>{:else}a
					quien administra Seilide{/if}.
			</li>
			<li>
				<strong>Reclamar</strong>, si crees que no se hace bien, ante la
				<a
					href="https://www.aepd.es/derechos-y-deberes/ejerce-tus-derechos"
					target="_blank"
					rel="noreferrer"
					class={link}>Agencia Española de Protección de Datos</a
				>.
			</li>
		</ul>
	</section>
</article>
