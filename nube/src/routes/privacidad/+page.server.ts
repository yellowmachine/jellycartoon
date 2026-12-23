import type { PageServerLoad } from './$types';
import { LEGAL_EMAIL, LEGAL_HOSTING, LEGAL_NAME } from '$app/env/private';

/** Who answers for this Seilide, from its environment: the code is public, and others may run it. */
export const load: PageServerLoad = () => ({
	who: LEGAL_NAME && LEGAL_EMAIL ? { name: LEGAL_NAME, email: LEGAL_EMAIL } : null,
	hosting: LEGAL_HOSTING ?? null
});
