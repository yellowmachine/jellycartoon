import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Dinero → Facturas is gone (the bills stay as expenses): a saved link, to Dinero. */
export const load: PageServerLoad = () => redirect(308, '/gastos');
