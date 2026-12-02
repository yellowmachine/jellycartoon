import { sql } from 'drizzle-orm';
import type { AnyDb } from './family-scope.ts';
import type { Kitchen } from './fridge.ts';

/**
 * For the tests on PGlite (not the app's): kitchens that tell Postgres what the app's own do
 * (family-scope.ts), without looking a person's family up, so a test may ask as anyone of any
 * family. With a person, as `kitchenOf`; without, as `houseKitchen` (a house's or a satellite's
 * key: the house's rows only); `wholeFamily`, as `wholeFamilyKitchen` (#682).
 */
export function testKitchens(db: AnyDb, { role = 'app_user' }: { role?: string } = {}) {
	const as =
		(familyId: string, settings: Record<string, string>): Kitchen['run'] =>
		(fn) =>
			db.transaction(async (tx) => {
				await tx.execute(sql`select set_config('role', ${role}, true)`);
				await tx.execute(sql`select set_config('app.family_id', ${familyId}, true)`);
				for (const [name, value] of Object.entries(settings))
					await tx.execute(sql`select set_config(${name}, ${value}, true)`);
				return fn(tx as unknown as AnyDb);
			});
	return {
		kitchen: (familyId: string, userId: string | null): Kitchen => ({
			familyId,
			userId,
			run: as(familyId, userId ? { 'app.user_id': userId } : {})
		}),
		wholeFamily: (familyId: string): Kitchen => ({
			familyId,
			userId: null,
			run: as(familyId, { 'app.whole_family': 'true' })
		})
	};
}
