import { eq } from 'drizzle-orm';
import type { LayoutServerLoad } from './$types';
import { family, familyMember } from '#lib/server/db/schema.ts';
import { DEFAULT_THEME, isTheme } from 'comun/themes.ts';
import { NoFamily, withFamily } from '#lib/server/family.ts';
import { gameSource, house, musicSource } from '#lib/server/db/schema.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { assistantNameOf, satelliteVoiceOf } from '#lib/server/voice/satellite-voice.ts';
import { aiStateOf, familySections } from '#lib/server/family-settings.ts';
import type { AiState } from '#lib/ai-state.ts';
import { isServiceAdmin } from '#lib/server/invitations.ts';
import { isGuardian } from '#lib/server/kid-login.ts';
import { prayerModeOn } from '#lib/server/prayers.ts';
import { callButtons } from '#lib/server/call-buttons.ts';
import { shortcuts, type Shortcut } from '#lib/server/shortcuts.ts';

/** No AI to show: not in, no family, or a child. */
const NO_AI: AiState = { status: 'sin-clave' };

/** Who is in, and their family: null if their account is in none. */
export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.user)
		return {
			user: null,
			family: null,
			webUrl: null,
			hasHouse: false,
			ai: NO_AI,
			spendLine: false,
			theme: DEFAULT_THEME,
			guardian: false,
			aiBlocked: null,
			callButton: null,
			shortcuts: [] as Shortcut[],
			shortcutBar: false
		};
	const user = {
		id: locals.user.id,
		name: locals.user.name,
		email: locals.user.email,
		/** Who lets families in (/admin/lista-de-espera): ADMIN_EMAIL. */
		serviceAdmin: isServiceAdmin(locals.user.email)
	};
	try {
		const found = await withFamily(locals.user.id, async (tx, m) => {
			const [h] = await tx.select({ webUrl: house.webUrl }).from(house);
			const [ownMusic] = await tx.select({ id: musicSource.familyId }).from(musicSource);
			const [ownGames] = await tx.select({ id: gameSource.familyId }).from(gameSource);
			const [f] = await tx
				.select({ name: family.name })
				.from(family)
				.where(eq(family.id, m.familyId));
			const [me] = await tx
				.select({
					theme: familyMember.theme,
					spendLine: familyMember.spendLine,
					shortcutBar: familyMember.shortcutBar,
					mine: familyMember.sections
				})
				.from(familyMember)
				.where(eq(familyMember.userId, locals.user!.id));
			return {
				name: f.name,
				admin: m.role === 'admin',
				/** A child's account (#303): its bar has only what it may open (nav.ts). */
				kid: m.role === 'peque',
				webUrl: h?.webUrl ?? null,
				hasHouse: Boolean(h),
				/** Música and Juegos also from the family's own buckets, without a house (nav.ts). */
				reach: { house: Boolean(h), music: Boolean(ownMusic), games: Boolean(ownGames) },
				theme: isTheme(me?.theme) ? me.theme : DEFAULT_THEME,
				spendLine: Boolean(me?.spendLine),
				shortcutBar: Boolean(me?.shortcutBar),
				/** «Mi barra»: what they took out of their own bar (nav.ts); a child, none. */
				mine: m.role === 'peque' ? {} : (me?.mine ?? {})
			};
		});
		const k = await kitchenOf(locals.user.id);
		/** Oración (#339) in the bar: only if the family has it on. */
		const prayer = await prayerModeOn(k);
		/** The sections it has out (Ajustes → Familia → Secciones), for the bar and the home page. */
		const sections = await familySections(k);
		/** The word of all the family's devices (Ajustes): none, each chooses. */
		const voice = await satelliteVoiceOf(k);
		const { wakeWord } = voice;
		/** What the assistant is called (#690): Mensajes calls it so. Null, by each device's word. */
		const assistantName = assistantNameOf(voice);
		/**
		 * The family's AI (lib/ai-state.ts): what needs it, hidden or said (ConIa.svelte), instead of
		 * failing when used. A child, none: nothing of it is theirs.
		 */
		const ai = found.kid ? NO_AI : await aiStateOf(k);
		/** An adult who lets children in (#303): asked on any page, and «Pasar a…» in the menu. */
		const guardian = !found.kid && (await isGuardian(k));
		/** The family's AI stopped (ai-block.ts): the banner, with «Ya he recargado», for who runs it. */
		const aiBlocked = found.admin && ai.status === 'parada' ? ai.why : null;
		/** «Botón de llamar siempre a mano» (#330): null, off; on, who it calls. */
		const callButton = await callButtons.of(locals.user.id);
		/** jellycartoon's own address, for the bar's sections of the house (nav.ts). */
		return {
			user,
			family: { ...found, prayer, sections, wakeWord, assistantName },
			webUrl: found.webUrl,
			/** A house connected (Ajustes): without one, the bar shows nothing of it (nav.ts). */
			hasHouse: found.hasHouse,
			ai,
			/** The AI's spending under the header (#193): who asked, with the family's key. */
			spendLine: found.spendLine && ai.status !== 'sin-clave',
			/** Their colours (Ajustes), painted from the server: no flash of the default. */
			theme: found.theme,
			guardian,
			aiBlocked: aiBlocked && { why: aiBlocked },
			callButton,
			/** Their shortcuts (#691): the home page's row, and whether the header's 📌 is filled. */
			shortcuts: await shortcuts.list(locals.user.id),
			/** And also under the header, on every page (Ajustes → Para mí). */
			shortcutBar: found.shortcutBar
		};
	} catch (error) {
		if (error instanceof NoFamily)
			return {
				user,
				family: null,
				webUrl: null,
				hasHouse: false,
				ai: NO_AI,
				spendLine: false,
				theme: DEFAULT_THEME,
				guardian: false,
				aiBlocked: null,
				callButton: null,
				shortcuts: await shortcuts.list(user.id),
				shortcutBar: false
			};
		throw error;
	}
};
