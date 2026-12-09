import type { PageLoad } from './$types';
import { usePass } from '#lib/music-pass.svelte.ts';

/**
 * Drawn in the browser only: the cover's address carries this person's pass to the house
 * (music-pass.svelte.ts), which a page drawn on the server must not share.
 */
export const ssr = false;

export const load: PageLoad = ({ data }) => {
	if (data.pass) usePass(data.pass);
	return data;
};
