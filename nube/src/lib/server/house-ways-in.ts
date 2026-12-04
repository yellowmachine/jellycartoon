import { and, eq, inArray } from 'drizzle-orm';
import {
	oauthAccessToken,
	oauthClient,
	oauthConsent,
	oauthRefreshToken
} from './db/auth.schema.ts';
import type { AnyDb } from './family-scope.ts';

/**
 * A family's house's ways into Seilide («Entrar con Seilide»: its OAuth client, its `referenceId`
 * the family), taken away. In Better Auth's tables, as its role (`authDb`, #682): after the
 * family's own transaction, never inside it, so a failure here does not undo what the person did;
 * it is said in the log instead, and the house is left with a way in to a family that is gone or no
 * longer theirs. Never throws.
 */
export function houseWaysIn(authDb: AnyDb) {
	return {
		/** The family is gone: its house's client, and with it every token of it. */
		async forget(familyId: string) {
			await authDb
				.delete(oauthClient)
				.where(eq(oauthClient.referenceId, familyId))
				.catch((error) =>
					console.warn('[familias] No se pudo quitar la entrada de la casa', {
						familyId,
						error: String(error)
					})
				);
		},
		/** The person left the family: their tokens and consent for its house. The apps' stay. */
		async revoke(userId: string, familyId: string) {
			const clients = authDb
				.select({ clientId: oauthClient.clientId })
				.from(oauthClient)
				.where(eq(oauthClient.referenceId, familyId));
			try {
				await authDb.transaction(async (tx) => {
					await tx
						.delete(oauthAccessToken)
						.where(
							and(eq(oauthAccessToken.userId, userId), inArray(oauthAccessToken.clientId, clients))
						);
					await tx
						.delete(oauthRefreshToken)
						.where(
							and(
								eq(oauthRefreshToken.userId, userId),
								inArray(oauthRefreshToken.clientId, clients)
							)
						);
					await tx
						.delete(oauthConsent)
						.where(and(eq(oauthConsent.userId, userId), inArray(oauthConsent.clientId, clients)));
				});
			} catch (error) {
				console.warn('[familias] No se pudo quitar la entrada a la casa de antes', {
					userId,
					familyId,
					error: String(error)
				});
			}
		}
	};
}
