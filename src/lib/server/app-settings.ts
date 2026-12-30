import { asc, eq } from 'drizzle-orm';
import { OPENROUTER_API_KEY, OPENROUTER_MODEL } from '$app/env/private';
import { db } from '#lib/server/db/index.ts';
import { appSetting, user } from '#lib/server/db/schema.ts';
import { decrypt, encrypt } from '#lib/server/secret-box.ts';
import { familyHasAiKey } from '#lib/server/family-ai-key.ts';

/** Cheap, fast and knows films well; changeable in Ajustes. */
export const DEFAULT_MODEL = 'anthropic/claude-haiku-5.5';

/** For talking about films: better than the one that identifies them, still a few cents a question. */
export const DEFAULT_CHAT_MODEL = 'anthropic/claude-sonnet-5.5';

/**
 * For what looks at frames: the names of a film's scenes and the titles of a series' episodes. Sees
 * images well and does not reason first, which here costs a lot and adds little.
 */
export const DEFAULT_VISION_MODEL = 'anthropic/claude-sonnet-5.5';

/**
 * For voice commands (#33): someone waits with the phone in the hand, so fast; and it has to pick
 * the right tool from a vague sentence («lo de Raphael»), so good at using tools.
 */
export const DEFAULT_VOICE_MODEL = 'anthropic/claude-haiku-5.5';

type Key =
	/** Since which day what is watched goes to Seilide (#421). */
	| 'watch_log_since'
	| 'openrouter_api_key'
	| 'openrouter_management_key'
	| 'openrouter_model'
	| 'openrouter_chat_model'
	| 'openrouter_chat_web'
	| 'openrouter_vision_model'
	| 'openrouter_voice_model'
	| 'subtitles_paused'
	| 'last_scan_series'
	| 'last_scan_films'
	| 'auto_subtitle_langs'
	| 'vapid_keys'
	| 'house_voice'
	| 'voice_fillers'
	| 'voice_levels'
	| 'voice_filler_recordings'
	| 'openrouter_credit_out'
	| 'nube_url'
	| 'nube_key'
	| 'ai_episode_titles'
	| 'ai_opening_quote'
	| 'ai_scene_names'
	| 'openrouter_own'
	/** Gestión → Entrada: paused by hand, and the files that failed (cinema/inbox.ts). */
	| 'cinema_inbox_paused'
	| 'cinema_inbox_failed'
	/** Juegos → Vídeos (#817): paused by hand, and how many are made at a time. */
	| 'game_clips_paused'
	| 'game_clips_at_once'
	/** The TV view's screensaver on (#706): '1'. */
	| 'screensaver';

export async function getAppSetting(key: Key) {
	return get(key);
}

async function get(key: Key) {
	const [row] = await db
		.select({ value: appSetting.value })
		.from(appSetting)
		.where(eq(appSetting.key, key));
	return row?.value ?? null;
}

/** `null` deletes it. */
export async function setAppSetting(key: Key, value: string | null) {
	if (value === null) {
		await db.delete(appSetting).where(eq(appSetting.key, key));
		return;
	}
	await db
		.insert(appSetting)
		.values({ key, value, updatedAt: new Date() })
		.onConflictDoUpdate({ target: appSetting.key, set: { value, updatedAt: new Date() } });
}

/** Why there is no AI, said for a person: no key in the house, or none in the family's Seilide. */
export const noKeyWords = (config: { familyKeyMissing: boolean }) =>
	config.familyKeyMissing
		? 'Tu familia no tiene clave de OpenRouter: quien administra la pone en Seilide, Ajustes → Conexiones'
		: 'No hay clave de OpenRouter: ponla en Ajustes';

/** The key in .env wins over the one in Ajustes, like the rest of the deploy configuration. */
/**
 * What stands for the key when the house uses the family's, in Seilide: the requests go to its
 * gateway (/api/casa/ia, openrouter.ts `aiTarget`) with the house's key for Seilide, and the
 * family's key never leaves Seilide. Not a key: OpenRouter's start with `sk-or-`.
 */
export const SEILIDE_KEY = 'seilide';

/**
 * The house's AI: by default, with a Seilide connected (Ajustes → Casa → Nube), the family's key
 * there; with «Usar una clave propia» (`openrouter_own`), or no Seilide, its own (the .env's, or
 * the one saved in Ajustes).
 */
export async function openRouterConfig() {
	const [panelKey, panelModel, own, cloudUrl, cloudKey] = await Promise.all([
		get('openrouter_api_key'),
		get('openrouter_model'),
		get('openrouter_own'),
		get('nube_url'),
		get('nube_key')
	]);
	const ownKey = OPENROUTER_API_KEY ?? panelKey;
	const viaSeilide = Boolean(cloudUrl && cloudKey) && own !== 'on';
	/** The family has no key in Seilide (family-ai-key.ts): no AI, as with no key at all. */
	const familyKeyMissing = viaSeilide && !(await familyHasAiKey());
	return {
		apiKey: viaSeilide ? (familyKeyMissing ? null : SEILIDE_KEY) : ownKey,
		familyKeyMissing,
		keySource: viaSeilide
			? ('seilide' as const)
			: OPENROUTER_API_KEY
				? ('env' as const)
				: panelKey
					? ('panel' as const)
					: null,
		/** There is one of its own, to go back to. */
		hasOwnKey: Boolean(ownKey),
		/** Seilide is connected: the family's key can be used. */
		canUseSeilide: Boolean(cloudUrl && cloudKey),
		model: panelModel ?? OPENROUTER_MODEL ?? DEFAULT_MODEL
	};
}

/**
 * OpenRouter's management key (optional): only to read the account's real balance, which no
 * normal key can (https://openrouter.ai/docs/guides/overview/auth/management-api-keys). It can
 * manage the account's keys, so it is kept encrypted.
 */
export async function openRouterManagementKey() {
	const value = await get('openrouter_management_key');
	return value ? decrypt(value) : null;
}

/** `null` deletes it. */
export async function setOpenRouterManagementKey(key: string | null) {
	await setAppSetting('openrouter_management_key', key ? encrypt(key) : null);
}

/** The conversations about films: their model, and whether the AI may search the web. */
export async function chatConfig() {
	const [{ apiKey, familyKeyMissing }, model, web] = await Promise.all([
		openRouterConfig(),
		get('openrouter_chat_model'),
		get('openrouter_chat_web')
	]);
	return { apiKey, familyKeyMissing, model: model ?? DEFAULT_CHAT_MODEL, web: web === 'true' };
}

/** The scenes and the episode titles: their own model, apart from the conversations'. */
export async function visionModel() {
	return (await get('openrouter_vision_model')) ?? DEFAULT_VISION_MODEL;
}

/** Voice commands: their own model. */
export async function voiceModel() {
	return (await get('openrouter_voice_model')) ?? DEFAULT_VOICE_MODEL;
}

/** Gestión → Subtítulos: paused, Whisper starts nothing new until it is resumed. */
export async function subtitlesPaused() {
	return (await get('subtitles_paused')) === 'true';
}

export async function setSubtitlesPaused(paused: boolean) {
	await setAppSetting('subtitles_paused', paused ? 'true' : null);
}

/** How the last scan of a folder went (Gestión says it), as JSON with its time. */
export async function lastScan<T extends object>(kind: 'series' | 'films') {
	const value = await get(kind === 'series' ? 'last_scan_series' : 'last_scan_films');
	return value ? (JSON.parse(value) as T & { at: string }) : null;
}

export async function setLastScan(kind: 'series' | 'films', result: object) {
	await setAppSetting(
		kind === 'series' ? 'last_scan_series' : 'last_scan_films',
		JSON.stringify({ ...result, at: new Date().toISOString() })
	);
}

/** Gestión → Subtítulos: the audio languages new episodes and films get Whisper's subtitles in. */
export async function autoSubtitleLanguages() {
	return ((await get('auto_subtitle_langs')) ?? '').split(',').filter(Boolean);
}

export async function setAutoSubtitleLanguages(langs: string[]) {
	await setAppSetting('auto_subtitle_langs', langs.length ? langs.join(',') : null);
}

/** There are no roles: the first account created is the one that manages the app. */
export async function isAdmin(userId: string) {
	const [first] = await db.select({ id: user.id }).from(user).orderBy(asc(user.createdAt)).limit(1);
	return first?.id === userId;
}

/**
 * What uses the AI the most, off until the administrator turns it on in Ajustes → Casa, told what
 * it costs: titles and numbering for a series' episodes (frames and the episode list, with the
 * vision model), a film's scene names (a frame of each chapter and its Wikipedia articles, with
 * the same model) and the lines of the opening title card (an episode's subtitles each time the
 * app opens, without anyone asking). Off, the button is not there; names already given stay; the
 * card picks lines by itself.
 */
export const COSTLY_AI = {
	titles: 'ai_episode_titles',
	scenes: 'ai_scene_names',
	quote: 'ai_opening_quote'
} as const satisfies Record<string, Key>;
export type CostlyAi = keyof typeof COSTLY_AI;

export async function costlyAiOn(which: CostlyAi) {
	return (await get(COSTLY_AI[which])) === 'on';
}

export async function setCostlyAi(which: CostlyAi, on: boolean) {
	await setAppSetting(COSTLY_AI[which], on ? 'on' : null);
}
