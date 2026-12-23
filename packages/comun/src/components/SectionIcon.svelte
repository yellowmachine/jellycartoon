<!--
@component
The app's sections, drawn: by their names in the header and its menu, and big in the TV view.
Drawn rather than emoji, which depend on the fonts of the PC in the living room.
-->
<script lang="ts" module>
	/** A section of the app, by the name of its drawing. */
	export type Section =
		| 'series'
		| 'cine'
		| 'canales'
		| 'radio'
		| 'altavoces'
		| 'podcasts'
		| 'recetas'
		| 'viajes'
		| 'paseos'
		| 'notas'
		| 'preguntar'
		| 'reglas'
		| 'llamadas'
		| 'mensajes'
		| 'estadisticas'
		| 'enchufes'
		| 'nevera'
		| 'gastos'
		| 'papeles'
		| 'agenda'
		| 'musica'
		| 'juegos'
		| 'salon'
		| 'vista'
		| 'infantil'
		| 'oracion'
		| 'gestion'
		| 'buzon'
		| 'deseos'
		| 'emergencias'
		// A section's tabs (nav.ts, TAB_ICONS): in the tab and in a shortcut to it.
		| 'alarmas'
		| 'medicacion'
		| 'consumo'
		| 'temperatura'
		| 'prevision'
		| 'simulacion'
		| 'ingresos'
		| 'analisis'
		| 'calorias'
		| 'busqueda'
		| 'etiquetas'
		| 'ia'
		| 'banco'
		| 'ubicacion'
		| 'resumen'
		| 'informes'
		| 'hechos'
		| 'listas'
		| 'carpetas'
		| 'cola'
		| 'subir'
		| 'encargos'
		| 'memoria'
		| 'fuentes'
		| 'voz'
		| 'foto'
		| 'texto'
		| 'leer';

	export interface SectionIconProps {
		/** Which section's drawing. */
		name: Section;
		/** Extra classes for the drawing, e.g. its size. */
		class?: string;
	}
</script>

<script lang="ts">
	let { name, class: className = '' }: SectionIconProps = $props();
</script>

<svg
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.5"
	stroke-linecap="round"
	stroke-linejoin="round"
	class={className}
	aria-hidden="true"
>
	{#if name === 'series'}
		<rect x="2.5" y="6" width="19" height="13" rx="2" />
		<path d="M8 3l4 3 4-3M10 10.5v5l4.5-2.5z" />
	{:else if name === 'cine'}
		<path d="M3 10h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
		<path d="M3 10l-.4-3.2a1.5 1.5 0 0 1 1.3-1.7L18 3.3a1.5 1.5 0 0 1 1.7 1.3L20.1 7z" />
		<path d="M7.5 4.6l2.2 3.6M12.7 4l2.2 3.6" />
	{:else if name === 'canales'}
		<circle cx="12" cy="9" r="1.5" />
		<path
			d="M8.5 5.5a5 5 0 0 0 0 7M15.5 5.5a5 5 0 0 1 0 7M5.5 3a9 9 0 0 0 0 12M18.5 3a9 9 0 0 1 0 12"
		/>
		<path d="M12 10.5L8.5 21M12 10.5L15.5 21M9.7 17.5h4.6" />
	{:else if name === 'musica'}
		<path d="M9 18V5.5l11-2.5v12.5" />
		<circle cx="6.5" cy="18" r="2.5" />
		<circle cx="17.5" cy="15.5" r="2.5" />
	{:else if name === 'juegos'}
		<!-- A gamepad. -->
		<path
			d="M6.5 7h11a4 4 0 0 1 4 4v3.5a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.6 2.3a3 3 0 0 1-5.4-1.8V11a4 4 0 0 1 4-4z"
		/>
		<path d="M7.5 9.5v3M6 11h3" />
		<circle cx="15.5" cy="10.5" r="0.5" />
		<circle cx="17.5" cy="12" r="0.5" />
	{:else if name === 'altavoces'}
		<!-- A speaker box: its woofer and its tweeter. -->
		<rect x="5" y="2.5" width="14" height="19" rx="2" />
		<circle cx="12" cy="14.5" r="3.5" />
		<circle cx="12" cy="7" r="1.5" />
	{:else if name === 'podcasts'}
		<!-- A microphone. -->
		<rect x="9" y="2.5" width="6" height="11" rx="3" />
		<path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
	{:else if name === 'recetas'}
		<!-- A pot. -->
		<path d="M4 10h16v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" />
		<path d="M2 10h20M9 6.5c0-1 .8-1 .8-2M12.5 6.5c0-1 .8-1 .8-2" />
	{:else if name === 'nevera'}
		<!-- A fridge (Lucide's refrigerator). -->
		<path d="M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6Z" />
		<path d="M5 10h14" />
		<path d="M15 7v6" />
	{:else if name === 'agenda'}
		<!-- A calendar (Lucide's calendar). -->
		<path d="M8 2v4" />
		<path d="M16 2v4" />
		<rect width="18" height="18" x="3" y="4" rx="2" />
		<path d="M3 10h18" />
	{:else if name === 'gastos'}
		<!-- A receipt (Lucide's receipt). -->
		<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
		<path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" />
		<path d="M12 17.5v-11" />
	{:else if name === 'papeles'}
		<!-- A file with a lock would not read at this size: a document (Lucide's file-text). -->
		<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
		<path d="M14 2v6h6" />
		<path d="M16 13H8" />
		<path d="M16 17H8" />
	{:else if name === 'viajes'}
		<!-- A car. -->
		<path
			d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"
		/>
		<circle cx="7" cy="17" r="2" />
		<path d="M9 17h6" />
		<circle cx="17" cy="17" r="2" />
	{:else if name === 'llamadas'}
		<!-- A handset (Lucide's phone). -->
		<path
			d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"
		/>
	{:else if name === 'mensajes'}
		<!-- Two speech bubbles (Lucide's messages-square): the family's own messages (#551). -->
		<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z" />
		<path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1" />
	{:else if name === 'preguntar'}
		<!-- A speech bubble with three dots (Lucide's message-circle-more). -->
		<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
		<path d="M8 12h.01M12 12h.01M16 12h.01" />
	{:else if name === 'reglas'}
		<!-- A branch: when this, then that (Lucide's git-fork). -->
		<circle cx="12" cy="18" r="3" />
		<circle cx="6" cy="6" r="3" />
		<circle cx="18" cy="6" r="3" />
		<path d="M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9" />
		<path d="M12 12v3" />
	{:else if name === 'notas'}
		<!-- A notebook with a pencil's line (Lucide's notebook-pen, simplified). -->
		<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4" />
		<path d="M2 6h4" />
		<path d="M2 10h4" />
		<path d="M2 14h4" />
		<path d="M2 18h4" />
		<path d="M18.4 2.6a2.1 2.1 0 1 1 3 3L16 11l-4 1 1-4Z" />
	{:else if name === 'estadisticas'}
		<!-- Three columns on a line. -->
		<path d="M3 20.5h18M6.5 20.5v-6M12 20.5V5M17.5 20.5v-10" />
	{:else if name === 'enchufes'}
		<!-- A plug (Lucide's plug). -->
		<path d="M12 22v-5M9 8V2M15 8V2" />
		<path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" />
	{:else if name === 'paseos'}
		<!-- Footprints (Lucide's footprints). -->
		<path
			d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"
		/>
		<path
			d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"
		/>
		<path d="M16 17h4" />
		<path d="M4 13h4" />
	{:else if name === 'vista'}
		<!-- A screen on its stand with a house: the tablet on the wall (Seilide's Vista, #525). -->
		<rect x="2.5" y="3.5" width="19" height="13" rx="2" />
		<path d="M8.5 12.5v-3L12 7l3.5 2.5v3M9 20.5h6M12 16.5v4" />
	{:else if name === 'salon'}
		<!-- A sofa. -->
		<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" />
		<path d="M3 13a2 2 0 0 1 4 0v1h10v-1a2 2 0 0 1 4 0v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
		<path d="M5.5 19v2M18.5 19v2" />
	{:else if name === 'infantil'}
		<!-- A smiling face. -->
		<circle cx="12" cy="12" r="9" />
		<path d="M8.5 14.5a4.5 4.5 0 0 0 7 0" />
		<path d="M9 9.5h.01M15 9.5h.01" stroke-width="2.5" />
	{:else if name === 'oracion'}
		<!-- A candle. -->
		<path d="M12 3c1.6 2 2.2 3.1 2.2 4.3a2.2 2.2 0 0 1-4.4 0c0-1.2.6-2.3 2.2-4.3z" />
		<path d="M12 9.5V11" />
		<rect x="9" y="11" width="6" height="9" rx="1" />
		<path d="M6 21h12" />
	{:else if name === 'deseos'}
		<!-- A present (Lucide's gift). -->
		<rect x="3" y="8" width="18" height="4" rx="1" />
		<path d="M12 8v13" />
		<path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
		<path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
	{:else if name === 'emergencias'}
		<!-- A warning triangle (Lucide's triangle-alert). -->
		<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
		<path d="M12 9v4" />
		<path d="M12 17h.01" />
	{:else if name === 'buzon'}
		<!-- A tray (Lucide's inbox): the notices, not Mensajes' chat. -->
		<path d="M22 12h-6l-2 3h-4l-2-3H2" />
		<path
			d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
		/>
	{:else if name === 'gestion'}
		<!-- A gear. -->
		<circle cx="12" cy="12" r="3" />
		<path
			d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
		/>
	{:else if name === 'alarmas'}
		<!-- An alarm clock (Lucide's alarm-clock). -->
		<circle cx="12" cy="13" r="8" />
		<path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3M6.38 18.7 4 21M17.64 18.67 20 21" />
	{:else if name === 'medicacion'}
		<!-- A pill (Lucide's pill). -->
		<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7" />
		<path d="m8.5 8.5 7 7" />
	{:else if name === 'consumo'}
		<!-- A bolt (Lucide's zap). -->
		<path
			d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z"
		/>
	{:else if name === 'temperatura'}
		<!-- A thermometer (Lucide's thermometer). -->
		<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0" />
	{:else if name === 'prevision'}
		<!-- Sun behind a cloud (Lucide's cloud-sun). -->
		<path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41" />
		<path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" />
		<path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6" />
	{:else if name === 'simulacion'}
		<!-- Scales: one tariff against another (Lucide's scale). -->
		<path d="M12 3v18M7 21h10" />
		<path d="m19 8 3 8a5 5 0 0 1-6 0zV7M5 8l3 8a5 5 0 0 1-6 0zV7" />
		<path d="M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1" />
	{:else if name === 'ingresos'}
		<!-- A wallet (Lucide's wallet). -->
		<path
			d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"
		/>
		<path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
	{:else if name === 'analisis'}
		<!-- A pie chart (Lucide's chart-pie). -->
		<path
			d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"
		/>
		<path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
	{:else if name === 'calorias'}
		<!-- A flame (Lucide's flame). -->
		<path
			d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"
		/>
	{:else if name === 'busqueda'}
		<!-- A magnifying glass (Lucide's search). -->
		<circle cx="11" cy="11" r="8" />
		<path d="m21 21-4.34-4.34" />
	{:else if name === 'etiquetas'}
		<!-- A tag (Lucide's tag). -->
		<path
			d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"
		/>
		<circle cx="7.5" cy="7.5" r=".5" fill="currentColor" />
	{:else if name === 'ia'}
		<!-- Sparkles (Lucide's sparkles). -->
		<path
			d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"
		/>
		<path d="M20 2v4M22 4h-4" />
		<circle cx="4" cy="20" r="2" />
	{:else if name === 'banco'}
		<!-- A bank's front (Lucide's landmark). -->
		<path
			d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z"
		/>
		<path d="M6 18v-7M10 18v-7M14 18v-7M18 18v-7M3 22h18" />
	{:else if name === 'ubicacion'}
		<!-- A map pin (Lucide's map-pin): where the phone says it has been. -->
		<path
			d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"
		/>
		<circle cx="12" cy="10" r="3" />
	{:else if name === 'resumen'}
		<!-- Lines of text, shorter and longer (Lucide's text-align-start). -->
		<path d="M21 5H3M15 12H3M17 19H3" />
	{:else if name === 'informes'}
		<!-- A document with columns (Lucide's file-chart-column). -->
		<path
			d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"
		/>
		<path d="M14 2v5a1 1 0 0 0 1 1h5M8 18v-1M12 18v-6M16 18v-3" />
	{:else if name === 'hechos'}
		<!-- A flag, arrived (Lucide's flag). -->
		<path
			d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"
		/>
	{:else if name === 'listas'}
		<!-- A list with a note (Lucide's list-music). -->
		<path d="M16 5H3M11 12H3M11 19H3M21 16V5" />
		<circle cx="18" cy="16" r="3" />
	{:else if name === 'carpetas'}
		<!-- A folder (Lucide's folder). -->
		<path
			d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"
		/>
	{:else if name === 'cola'}
		<!-- A numbered list: what comes next (Lucide's list-ordered). -->
		<path d="M11 5h10M11 12h10M11 19h10M4 4h1v5M4 9h2" />
		<path d="M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02" />
	{:else if name === 'subir'}
		<!-- An arrow up, out of a tray (Lucide's upload). -->
		<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
	{:else if name === 'encargos'}
		<!-- A clipboard with a tick (Lucide's clipboard-check). -->
		<rect width="8" height="4" x="8" y="2" rx="1" />
		<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
		<path d="m9 14 2 2 4-4" />
	{:else if name === 'memoria'}
		<!-- A brain (Lucide's brain): what the voice remembers. -->
		<path d="M12 18V5M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4" />
		<path d="M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294" />
		<path d="M17.996 5.125a4 4 0 0 1 2.526 5.77M18 18a4 4 0 0 0 2-7.465" />
		<path d="M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517" />
		<path d="M6 18a4 4 0 0 1-2-7.465M6.004 5.125a4 4 0 0 0-2.526 5.77" />
	{:else if name === 'fuentes'}
		<!-- A globe (Lucide's globe): the sites Pizca may read. -->
		<circle cx="12" cy="12" r="10" />
		<path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20" />
	{:else if name === 'voz'}
		<!-- A microphone (Lucide's mic). -->
		<path d="M12 19v3" />
		<path d="M19 10v2a7 7 0 0 1-14 0v-2" />
		<rect x="9" y="2" width="6" height="13" rx="3" />
	{:else if name === 'foto'}
		<!-- A camera (Lucide's camera). -->
		<path
			d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"
		/>
		<circle cx="12" cy="13" r="3" />
	{:else if name === 'texto'}
		<!-- A pencil writing a line (Lucide's pen-line). -->
		<path d="M13 21h8" />
		<path
			d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"
		/>
	{:else if name === 'leer'}
		<!-- An open book (Lucide's book-open), as Deberes on the home page: Notas → Para leer. -->
		<path d="M12 7v14" />
		<path
			d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"
		/>
	{:else}
		<!-- radio -->
		<rect x="2.5" y="8" width="19" height="13" rx="2" />
		<path d="M7 8l11-5" />
		<circle cx="15.5" cy="14.5" r="3" />
		<path d="M6 12.5h4M6 15.5h4" />
	{/if}
</svg>
