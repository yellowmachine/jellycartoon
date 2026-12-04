import { and, eq, like } from 'drizzle-orm';
import { authDb } from '#lib/server/db/index.ts';
import { verification } from '#lib/server/db/schema.ts';

/**
 * The devices told «no volver a pedir el código aquí» (90 days, auth.ts), forgotten: each is a row
 * of Better Auth's two-factor plugin in `verification` (`trust-device-…`, its value the user's id),
 * and which one is which cannot be told. Without this, a stolen phone trusted so, with the password,
 * would come in again without the code. This one too: it will ask for the code once more.
 */
export async function forgetTrustedDevices(userId: string) {
	await authDb
		.delete(verification)
		.where(and(eq(verification.value, userId), like(verification.identifier, 'trust-device-%')));
}
