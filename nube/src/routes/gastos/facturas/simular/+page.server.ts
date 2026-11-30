import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** «¿Y si…?» moved to Energía → Simulación: a saved or shared link, there with what it asked. */
export const load: PageServerLoad = ({ url }) => redirect(308, `/enchufes/simulacion${url.search}`);
