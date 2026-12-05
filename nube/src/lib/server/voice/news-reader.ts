import { and, eq } from 'drizzle-orm';
import { familyMember } from '#lib/server/db/schema.ts';
import type { Kitchen } from '#lib/server/fridge.ts';
import { news } from '#lib/server/news.ts';

/**
 * Whose news reader the voice reads (#702): the speaker's, if they have one connected (from their
 * phone; a satellite does not know who speaks yet), or else a family admin's. Its recent items, or
 * null if nobody has one.
 */
export async function houseNews(k: Kitchen, speaker: string | null) {
	if (speaker) {
		const own = await news.recentOf(speaker);
		if (own) return own;
	}
	const admins = await k.run((tx) =>
		tx
			.select({ id: familyMember.userId })
			.from(familyMember)
			.where(and(eq(familyMember.familyId, k.familyId), eq(familyMember.role, 'admin')))
	);
	for (const { id } of admins) {
		if (id === speaker) continue;
		const theirs = await news.recentOf(id);
		if (theirs) return theirs;
	}
	return null;
}
