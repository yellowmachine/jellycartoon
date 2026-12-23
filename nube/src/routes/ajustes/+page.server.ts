import { fail, redirect } from '@sveltejs/kit';
import { shortcuts } from '#lib/server/shortcuts.ts';
import {
	closeOtherSessions,
	closeSession,
	confirmOwner,
	confirmSecondStep,
	openSessions
} from '#lib/server/sessions.ts';
import { forgetTrustedDevices } from '#lib/server/trusted-devices.ts';
import { OAUTH_COOKIE, openRouterAuth } from 'comun/openrouter-oauth.ts';
import { keyLimit } from '#lib/server/ai-spend.ts';
import { fileQuota } from '#lib/server/file-quota.ts';
import { familyStorage, storageReady } from '#lib/server/storage.ts';
import { bucketFrom } from '#lib/server/storage-bucket.ts';
import { indexMusic, removeSource, saveSource, sourceView } from '#lib/server/own-music.ts';
import * as ownGames from '#lib/server/own-games.ts';
import {
	cancelMove,
	changeKeys,
	continueMove,
	startMove,
	storageView,
	testBucket
} from '#lib/server/storage-move.ts';
import { eq } from 'drizzle-orm';
import { isTheme } from 'comun/themes.ts';
import { family, familyMember } from '#lib/server/db/schema.ts';
import { EMAIL } from '#lib/invitation.ts';
import { APIError } from 'better-auth/api';
import { sendPasswordChanged } from '#lib/server/emails.ts';
import QRCode from 'qrcode';
import type { Actions, PageServerLoad } from './$types';
import { addPerson, deletePerson, familyPeople, updatePerson } from '#lib/server/agenda/agenda.ts';
import {
	familyAdults,
	familyKids,
	giveKidAccount,
	setGuardians,
	takeKidAccount
} from '#lib/server/kids.ts';
import {
	deviceOf,
	forgetDevice,
	trustDevice,
	trustedDevices,
	untrustThisDevice
} from '#lib/server/kid-login.ts';
import { auth } from '#lib/server/auth.ts';
import { withFamily } from '#lib/server/family.ts';
import {
	adminsAndAdults,
	handOverAdmin,
	renameFamily,
	stepDownAdmin
} from '#lib/server/family-role.ts';
import { accountDeletion } from '#lib/server/account-deletion.ts';
import { leaveFamily } from '#lib/server/family-move.ts';
import { isServiceAdmin } from '#lib/server/invitations.ts';
import { sendAdminHandedOver } from '#lib/server/emails.ts';
import {
	familyPlace,
	openRouterKey,
	oldOpenRouterKey,
	forgetOldOpenRouterKey,
	openRouterKeyStart,
	orsKeyStart,
	setFamilyPlace,
	setOpenRouterKey,
	setOrsKey,
	familySections,
	setFamilySections
} from '#lib/server/family-settings.ts';
import { mySectionList, savedMine, savedSections, sectionList } from '#lib/nav.ts';
import { sectionReach } from '#lib/server/section-reach.ts';
import { placeName, type Place } from 'comun/weather.ts';
import { findPlacesFor } from '#lib/server/places.ts';
import { kitchenOf, today } from '#lib/server/fridge.ts';
import { news } from '#lib/server/news.ts';
import {
	DEFAULT_CONVERSATION_MODEL,
	DEFAULT_VOICE_MODEL,
	personVoiceStyle,
	setPersonVoiceStyle,
	setQuietHours,
	setVoiceModel,
	setVoiceStyle,
	setVoiceLearn,
	setHearCloud,
	setWebSearch,
	voiceSettings
} from '#lib/server/voice/settings.ts';
import { createHouseKey, deleteHouseKey, listHouseKeys } from '#lib/server/house-keys.ts';
import {
	createSatellite,
	deleteSatellite,
	listSatellites,
	MAX_SATELLITE_NAME,
	satellitesChanged,
	setConversation,
	setLanguages,
	setSnapserver
} from '#lib/server/satellites.ts';
import { parseSnapserver } from '#lib/snapserver.ts';
import {
	forgetMusicHouse,
	musicHouseLink,
	saveMusicHouse,
	tellMusicHouse
} from '#lib/server/music-house.ts';
import {
	askSoon,
	COMPANION_LIMITS,
	companionSettings,
	onlyOwnSatellites,
	ownCompanion,
	saveCompanion
} from '#lib/server/companion.ts';
import {
	OTHER_LANGUAGES,
	satelliteVoiceOf,
	setSatelliteVoice
} from '#lib/server/voice/satellite-voice.ts';
import { invitationLink, invitations, inviteAndSend } from '#lib/server/invitations.ts';
import {
	createHouseClient,
	deleteHouseClient,
	houseClients,
	refusedByProvider
} from '#lib/server/house-clients.ts';
import { ORIGIN } from '$app/env/private';
import {
	askHouse,
	forgetHouse,
	houseLink,
	HouseProblem,
	hasHouse,
	houseUrl,
	saveHouse
} from '#lib/server/house.ts';
import { recordsTrips, setRecordTrips } from '#lib/server/trips/trips.ts';
import { isMusicSource, musicSources, setMusicSource } from '#lib/server/music-source.ts';
import { gameSources, isGameSource, setGameSource } from '#lib/server/game-source.ts';
import { messages } from '#lib/server/messages.ts';
import { callButtons } from '#lib/server/call-buttons.ts';
import { familyLinks } from '#lib/server/family-links.ts';
import { deleteCar, listCars, myCarId, saveCar, setMyCar } from '#lib/server/trips/cars.ts';
import { renewInsurance, setItv } from '#lib/server/trips/car-dues.ts';
import { MAX_CAR_NAME, parseInsurance } from '#lib/cars.ts';
import { setSummaryChoice, summaryChoice } from '#lib/server/summary.ts';
import {
	isNoticeView,
	NOTICE_VIEWS,
	SUMMARY_BLOCKS,
	type NoticeView,
	type SummaryBlock
} from '#lib/summary.ts';
import { chargeNotices, setChargeNotices } from '#lib/server/expenses/charges.ts';
import { isNoticeDays } from '#lib/charges.ts';
import { weight } from '#lib/server/walks/weight.ts';
import { isDay } from 'comun/expenses.ts';
import { weightFromText } from '#lib/walk-kcal.ts';
import { musicApps } from '#lib/server/subsonic/subsonic.ts';
import { owntracks } from '#lib/server/owntracks/owntracks.ts';
import { owntracksConfig, owntracksLink } from '#lib/owntracks.ts';
import { owntracksRegions } from '#lib/server/owntracks/places.ts';
import { fold } from 'comun/music.ts';
import { subtitleStyleOf } from '#lib/server/subtitles.ts';
import { prayerModeOn, setPrayerMode } from '#lib/server/prayers.ts';
import { pageNoticesOf, setNoticeKind, setPageNotices } from '#lib/server/page-notices.ts';
import { isPageNoticeKind } from 'comun/page-notices.ts';
import { ASK_AFTER_OPTIONS } from 'comun/still-there.ts';
import { setAskAfter } from '#lib/server/series.ts';
import { setKidAskAfter, stillThereSettings } from '#lib/server/still-there.ts';

/** A family link's address (#464), to send by WhatsApp or show as a QR. */
const linkAddress = (token: string) => `${ORIGIN}/vincular/${token}`;

/** «Mi barra»: the sections this person took out of their own bar (nav.ts). */
const mySections = (userId: string) =>
	withFamily(userId, async (tx) => {
		const [me] = await tx
			.select({ sections: familyMember.sections })
			.from(familyMember)
			.where(eq(familyMember.userId, userId));
		return me?.sections ?? {};
	});

export const load: PageServerLoad = async ({ locals, request, cookies, url }) => {
	const k = await kitchenOf(locals.user!.id);
	const membership = await withFamily(locals.user!.id, async (_, m) => m);
	const admin = membership.role === 'admin';
	const voice = await voiceSettings(k);
	const kids = admin ? await familyKids(k) : [];
	const withHouse = await hasHouse(locals.user!.id);
	return {
		/**
		 * «¿Sigues ahí?» (#77), kept at home: theirs and, for who runs the family, each child's. It
		 * comes after the page (the house may be slow); null for a child, or without a house.
		 */
		stillThere:
			withHouse && membership.role !== 'peque'
				? stillThereSettings(
						k,
						{ id: locals.user!.id, email: locals.user!.email },
						kids.map((kid) => kid.id)
					)
				: null,
		/** Their news reader's address and user (#428, #638). */
		news: await news.linkOf(locals.user!.id),
		house: await houseLink(locals.user!.id),
		/** The music house (#762): its administrator connects it. */
		musicHouse: admin ? await musicHouseLink(locals.user!.id) : null,
		openRouter: await openRouterKeyStart(k),
		/** The key before, still alive in OpenRouter until deleted there: how it starts and ends. */
		openRouterOld: admin ? await oldOpenRouterKey(k) : null,
		/** Back from «Conectar con OpenRouter» (ajustes/openrouter): how it went. */
		openRouterConnected: url.searchParams.get('openrouter'),
		/** The key's own limit, if it has one, to who runs the family: it comes after the page. */
		openRouterLimit: admin ? openRouterKey(k).then((key) => (key ? keyLimit(key) : null)) : null,
		ors: await orsKeyStart(k),
		houseKeys: await listHouseKeys(locals.user!.id),
		/** The voice satellites Seilide serves (#296): its administrator. */
		satellites: admin ? { own: await listSatellites(locals.user!.id), origin: ORIGIN } : null,
		/** How they speak (#296): Gemini's voice, its tone, what they say while the AI thinks. */
		satelliteVoice: admin ? await satelliteVoiceOf(k) : null,
		twoFactor: Boolean(locals.user!.twoFactorEnabled),
		/** Where this person is signed in (#657), this one first. */
		sessions: await openSessions(locals.user!.id, locals.session!.id),
		people: await familyPeople(k),
		/** How much the family keeps in the storage, and may (#480). */
		storage: storageReady ? await fileQuota.usage(membership.familyId) : null,
		/** Where its files are (#480, phase 2): Seilide's or its own, and a move going on. */
		/** «Tu música» (#534): the family's bucket for Música, to who runs the family. */
		ownMusic: admin ? await sourceView(membership.familyId) : null,
		/** Where this person's Música comes from (#534, phase 3), chosen when there are both. */
		musicSources: await musicSources(locals.user!.id),
		/** Their password for music apps (#625): when it was made. Not for a child. */
		musicApps:
			membership.role === 'peque'
				? null
				: {
						server: ORIGIN,
						username: locals.user!.email,
						since: await musicApps.since(locals.user!.id)
					},
		/** «Tus juegos» (#564): the family's bucket for Juegos, to who runs the family. */
		ownGames: admin ? await ownGames.sourceView(membership.familyId) : null,
		/** And where this person's Juegos come from, chosen when there are both. */
		gameSources: await gameSources(locals.user!.id),
		/** Their devices with messages on (#551), to take out a lost one. */
		messageDevices: await messages.myDevices(locals.user!.id),
		storagePlace: storageReady
			? { ...storageView(await familyStorage.of(membership.familyId)), admin }
			: null,
		/** The children with an account and who lets each in (#303), and the adults who may. */
		kids: admin ? { kids, adults: await familyAdults(k) } : null,
		/** The children's devices (#303): this one, if it is, and all of them. Its administrator. */
		kidDevices: admin
			? {
					here: (await deviceOf(cookies))?.name ?? null,
					all: await trustedDevices(k)
				}
			: null,
		/** «Entrar con la nube» (#279): its houses' clients, and the cloud's address for their .env. */
		houseClients: admin ? { clients: await houseClients(request.headers), origin: ORIGIN } : null,
		/** Whether they can leave their family, or what stops it (#315). */
		leaving: await accountDeletion.stateOf(locals.user!.id),
		/** What deleting one's account would do (#315); the service's administrator's, nothing. */
		deletion:
			isServiceAdmin(locals.user!.email) || membership.role === 'peque'
				? null
				: await accountDeletion.stateOf(locals.user!.id),
		/** Who it can be handed over to (#315): only its administrator. */
		handOver: admin ? await adminsAndAdults(withFamily, locals.user!.id) : null,
		/** The family's open invitations, with their links: only its administrator. */
		invitations: admin
			? (await invitations.ofFamily(membership.familyId)).map(({ token, ...i }) => ({
					...i,
					link: invitationLink(token)
				}))
			: null,
		/** The family's voice (#253): its model, its character, the web, the «horas de silencio». */
		voiceModel: admin
			? {
					model: voice.savedModel ?? '',
					fallback: DEFAULT_VOICE_MODEL,
					conversation: voice.savedConversationModel ?? '',
					conversationFallback: DEFAULT_CONVERSATION_MODEL
				}
			: null,
		houseStyle: admin ? { text: voice.style ?? '' } : null,
		voiceWeb: admin ? voice.web : null,
		/** «Aprender de lo que se habla» (#331): only its administrator. */
		voiceLearn: admin ? voice.learn : null,
		/** «Quién oye lo que se dice»: only with a house, its administrator. */
		voiceHear: admin && (await hasHouse(locals.user!.id)) ? { cloud: voice.hearCloud } : null,
		voiceQuiet: admin ? { hours: voice.quiet } : null,
		/** «Compañía» (#469): how it is set, and how it is going. */
		companion: admin
			? {
					settings: await companionSettings(locals.user!.id),
					view: await ownCompanion(locals.user!.id),
					limits: COMPANION_LIMITS
				}
			: null,
		/** The bar's sections, on or off, Oración (#339) too: only its administrator. */
		sections: admin
			? sectionList(
					await sectionReach(locals.user!.id),
					await familySections(k),
					await prayerModeOn(k)
				)
			: null,
		/** «Avisos en las páginas» (#440): any adult, as anyone may say «No me lo vuelvas a decir». */
		pageNotices: await pageNoticesOf(k),
		/** «Dónde vivís», if said: only its administrator. */
		place: admin
			? await familyPlace(k).then((p) => ({
					name: p ? placeName(p) : null,
					exact: !!p?.exact,
					// Shown small, to copy (#732): «37.64844, -2.07686».
					coords: p ? `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` : null
				}))
			: null,
		/** And how it talks to each one. */
		myStyle: { text: (await personVoiceStyle(k, locals.user!.id)) ?? '' },
		/** Whether the road mode keeps their trips (Viajes). */
		recordTrips: await recordsTrips(k),
		/** «Botón de llamar siempre a mano» (#330): everyone's, as any adult may set anyone's. */
		callButtons: await callButtons.all(locals.user!.id),
		/** Linked families (#464): any adult, with the links still waiting and their QR. */
		familyLinks:
			membership.role === 'peque'
				? null
				: await familyLinks.ofFamily(locals.user!.id).then(async ({ linked, waiting }) => ({
						linked,
						waiting: await Promise.all(
							waiting.map(async ({ token, ...w }) => {
								const link = linkAddress(token);
								return { ...w, link, qr: await QRCode.toDataURL(link, { margin: 1 }) };
							})
						)
					})),
		/** Their OwnTracks (#593): connected or not, and what last came. */
		owntracks: {
			...(await owntracks.status(locals.user!.id)),
			// Its places (phase 4): what the link takes to the phone.
			...(await owntracksRegions(k).then(({ regions, homeInexact }) => ({
				places: regions.map((r) => r.desc),
				homeInexact
			})))
		},
		/** Preguntar → Resumen: its card, and what it tells them. */
		summaryChoice: await summaryChoice(k, locals.user!.id),
		/** «Cargos que vienen»: their usual. */
		chargeNotices: await chargeNotices(k, locals.user!.id),
		/** What they weigh, by day, the last first: for the kcal of their walks. */
		weights: (await weight.list(locals.user!.id)).reverse(),
		/** The family's cars (#317), and theirs. */
		cars: (await listCars(k)).map(({ id, name, insurance }) => ({ id, name, insurance })),
		myCar: await myCarId(k),
		/** «Mi barra»: what the family has, and which of it they keep in their own bar. */
		mySections: mySectionList(
			await sectionReach(locals.user!.id),
			await familySections(k),
			await prayerModeOn(k),
			await mySections(locals.user!.id)
		),
		/** The AI's spending under the header (#193); null without the family's key. */
		spendLine: (await openRouterKey(k))
			? await withFamily(locals.user!.id, async (tx) => {
					const [me] = await tx
						.select({ on: familyMember.spendLine })
						.from(familyMember)
						.where(eq(familyMember.userId, locals.user!.id));
					return me?.on ?? false;
				})
			: null,
		/** «Cómo te aviso» (#331): the messages left for them, by email too. */
		inboxByEmail: await withFamily(locals.user!.id, async (tx) => {
			const [me] = await tx
				.select({ on: familyMember.inboxByEmail })
				.from(familyMember)
				.where(eq(familyMember.userId, locals.user!.id));
			return me?.on ?? false;
		}),
		/** How their subtitles look (Canales). */
		subtitleStyle: await subtitleStyleOf(k)
	};
};

/** A person's name, as written: none, not one. */
const personName = (form: FormData) =>
	String(form.get('name') ?? '')
		.trim()
		.slice(0, 40);
const drawing = (form: FormData) => (form.get('avatar') as string | null) || null;

/** Only the family's administrator connects its house. */
async function requireAdmin(userId: string, problem = 'houseProblem') {
	const admin = await withFamily(userId, async (_, m) => m.role === 'admin');
	if (!admin) return fail(403, { [problem]: 'Solo quien administra la familia' });
	return null;
}

/** The family's, if its administrator asks; a 403 otherwise. */
async function adminFamily(userId: string) {
	return withFamily(userId, async (_, m) => (m.role === 'admin' ? m.familyId : null));
}

/** A place as Open-Meteo found it, back from the page: only what a place has. */
function placeFrom(value: unknown): Place | null {
	try {
		const p = JSON.parse(String(value ?? ''));
		if (!Number.isFinite(p.lat) || !Number.isFinite(p.lon) || typeof p.name !== 'string')
			return null;
		return {
			name: p.name.slice(0, 100),
			region: typeof p.region === 'string' ? p.region.slice(0, 100) : null,
			country: typeof p.country === 'string' ? p.country.slice(0, 100) : null,
			lat: p.lat,
			lon: p.lon
		};
	} catch {
		return null;
	}
}

/** The storage's actions (#480): its administrator only, with the bucket the form sent if any. */
async function storageAction(
	locals: App.Locals,
	request: Request,
	work: (familyId: string, form: FormData) => Promise<string | null | { ok: string }>
) {
	const familyId = await adminFamily(locals.user!.id);
	if (!familyId) return fail(403, { storageProblem: 'Solo quien administra la familia' });
	const result = await work(familyId, await request.formData());
	if (typeof result === 'string') return fail(400, { storageProblem: result });
	return { storageOk: result?.ok ?? 'Hecho' };
}

const sentBucket = (form: FormData) => {
	const b = bucketFrom(form);
	return 'problem' in b ? b.problem : b;
};

/**
 * Closing sessions (#657) asks for the code of the second step, or the password: a fail to show,
 * or null if it is the owner.
 */
/** A code of the second step (#657): a fail to show, or null if it is right. */
async function secondStepConfirmed(request: Request, userId: string, form: FormData) {
	const done = await confirmSecondStep(request.headers, userId, String(form.get('code') ?? ''));
	if (done === 'ok') return null;
	return fail(done === 'locked' ? 429 : 400, {
		twoFactorProblem:
			done === 'locked'
				? 'Demasiados intentos: espera un cuarto de hora'
				: 'Ese código no vale: el de ahora en tu app, o uno de recuperación'
	});
}

async function sessionsConfirmed(
	request: Request,
	user: { id: string; twoFactorEnabled?: boolean | null },
	form: FormData
) {
	const done = await confirmOwner(request.headers, user, String(form.get('confirm') ?? ''));
	if (done === 'ok') return null;
	return fail(done === 'locked' ? 429 : 400, {
		sessionsProblem:
			done === 'locked'
				? 'Demasiados intentos: espera un cuarto de hora'
				: user.twoFactorEnabled
					? 'Ese código no vale: el de ahora en tu app, o uno de recuperación'
					: 'Esa no es tu contraseña'
	});
}

export const actions: Actions = {
	/**
	 * OwnTracks (#593): a new password, the old one stops working; shown once, in the link that
	 * configures the app, its QR (from a computer) and written out to put by hand.
	 */
	owntracksConnect: async ({ locals }) => {
		const [password, { regions }] = await Promise.all([
			owntracks.connect(locals.user!.id),
			kitchenOf(locals.user!.id).then(owntracksRegions)
		]);
		const config = owntracksConfig({ origin: ORIGIN, password, name: locals.user!.name, regions });
		const link = owntracksLink(config);
		return {
			owntracksMade: {
				link,
				qr: await QRCode.toDataURL(link, { margin: 1 }),
				url: config.url,
				username: config.username,
				password
			}
		};
	},
	/** Música en apps (#625): a new password for them, shown once; the old one stops working. */
	appPassword: async ({ locals }) => {
		const appPassword = await musicApps.make(locals.user!.id);
		return appPassword ? { appPassword } : fail(403);
	},
	revokeAppPassword: async ({ locals }) => {
		await musicApps.revoke(locals.user!.id);
	},
	owntracksDisconnect: async ({ locals }) => {
		await owntracks.disconnect(locals.user!.id);
	},
	owntracksForget: async ({ locals }) => {
		await owntracks.forget(locals.user!.id);
	},
	/** Resumen, theirs: its card, and the blocks ticked. */
	saveSummary: async ({ request, locals }) => {
		const form = await request.formData();
		const on = form.getAll('block');
		const k = await kitchenOf(locals.user!.id);
		const before = await summaryChoice(k, locals.user!.id);
		// «Avisarme» (#624, phase 4): turned on, both; then each as ticked. Both unticked, off.
		const views = form.getAll('noticeView').filter((v): v is NoticeView => isNoticeView(v));
		const notice =
			form.get('notice') !== 'on' ? [] : before.notice.length ? views : [...NOTICE_VIEWS];
		await setSummaryChoice(k, locals.user!.id, {
			card: form.get('card') === 'on',
			off: (Object.keys(SUMMARY_BLOCKS) as SummaryBlock[]).filter((b) => !on.includes(b)),
			notice
		});
	},
	/** «Cargos que vienen», theirs: off, the days stay as they were. */
	saveChargeNotices: async ({ request, locals }) => {
		const form = await request.formData();
		const k = await kitchenOf(locals.user!.id);
		const now = await chargeNotices(k, locals.user!.id);
		const days = (name: 'monthly' | 'yearly') => {
			const said = form.get(name);
			const n = said === null ? now[name] : Number(said);
			return isNoticeDays(n) ? n : now[name];
		};
		await setChargeNotices(k, locals.user!.id, {
			on: form.get('on') === 'on',
			monthly: days('monthly'),
			yearly: days('yearly')
		});
	},
	/** Their weight, as of today. */
	saveWeight: async ({ request, locals }) => {
		const kg = weightFromText(String((await request.formData()).get('kg') ?? ''));
		if (kg === null) return fail(400, { weightProblem: 'Pon tu peso en kg: 72 o 72,5' });
		await weight.save(locals.user!.id, { day: today(), kg });
		return { saved: 'weight' };
	},
	deleteWeight: async ({ request, locals }) => {
		const day = String((await request.formData()).get('day') ?? '');
		if (!isDay(day)) return fail(400, { weightProblem: 'Falta cuál' });
		await weight.remove(locals.user!.id, day);
	},
	/** «¿Sigues ahí?» (#77): theirs, or a child's (`kidId`) by who runs the family. Empty, never. */
	askAfter: async ({ request, locals }) => {
		const form = await request.formData();
		const value = String(form.get('askAfter') ?? '');
		const after = value === '' ? null : Number(value);
		const kidId = String(form.get('kidId') ?? '');
		if (after !== null && !(ASK_AFTER_OPTIONS as readonly number[]).includes(after))
			return fail(400, { askAfterProblem: 'Valor no válido', kidId });
		try {
			if (kidId) {
				const denied = await requireAdmin(locals.user!.id, 'askAfterProblem');
				if (denied) return denied;
				const k = await kitchenOf(locals.user!.id);
				if (!(await familyKids(k)).some((kid) => kid.id === kidId))
					return fail(400, { askAfterProblem: 'Ese peque no está', kidId });
				await setKidAskAfter(k, kidId, after);
			} else {
				const peque = await withFamily(locals.user!.id, async (_, m) => m.role === 'peque');
				if (peque) return fail(403, { askAfterProblem: 'Solo adultos', kidId });
				await setAskAfter({ id: locals.user!.id, email: locals.user!.email }, after);
			}
		} catch (err) {
			if (err instanceof HouseProblem) return fail(502, { askAfterProblem: err.message, kidId });
			throw err;
		}
		return { saved: 'askAfter', kidId };
	},
	/** «Probar»: the bucket as written, without moving anything. */
	storageTest: ({ locals, request }) =>
		storageAction(locals, request, async (_, form) => {
			const b = sentBucket(form);
			if (typeof b === 'string') return b;
			return (await testBucket(b)) ?? { ok: 'Funciona: se puede escribir, leer, listar y borrar' };
		}),
	/** «Pasar los ficheros»: to its own bucket, for good (or from one of its own to another). */
	storageMove: ({ locals, request }) =>
		storageAction(locals, request, async (familyId, form) => {
			if (form.get('confirm') !== 'on') return 'Marca que entiendes que no hay vuelta atrás';
			const b = sentBucket(form);
			if (typeof b === 'string') return b;
			return (await startMove(familyId, b)) ?? { ok: 'Empezado' };
		}),
	/** «Seguir» after a problem, with other keys for the same bucket if they were written. */
	storageContinue: ({ locals, request }) =>
		storageAction(locals, request, async (familyId, form) => {
			if (!form.get('accessKeyId')) return continueMove(familyId);
			const b = sentBucket(form);
			if (typeof b === 'string') return b;
			return continueMove(familyId, b);
		}),
	storageCancel: ({ locals, request }) =>
		storageAction(locals, request, async (familyId) => {
			await cancelMove(familyId);
			return { ok: 'Cancelado: los ficheros siguen donde estaban' };
		}),
	/** «Tu música» (#534): its bucket for Música, tried and saved; the index begins. */
	ownMusicSave: async ({ locals, request }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { ownMusicProblem: 'Solo quien administra la familia' });
		const b = bucketFrom(await request.formData(), { anyFolder: true });
		if ('problem' in b) return fail(400, { ownMusicProblem: b.problem });
		const problem = await saveSource(familyId, b);
		if (problem) return fail(400, { ownMusicProblem: problem });
		return { ownMusicOk: 'Guardado: buscando la música' };
	},
	/** «Volver a buscar»: what is new or changed in the bucket. */
	ownMusicIndex: async ({ locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { ownMusicProblem: 'Solo quien administra la familia' });
		void indexMusic(familyId);
		return { ownMusicOk: 'Buscando' };
	},
	/** «Quitar»: its index and keys go; the bucket stays as it is. */
	ownMusicRemove: async ({ locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { ownMusicProblem: 'Solo quien administra la familia' });
		await removeSource(familyId);
		return { ownMusicOk: 'Quitado. Vuestro almacenamiento sigue como estaba' };
	},
	/** «Tus juegos» (#564): its bucket for Juegos, tried and saved; the listing begins. */
	ownGamesSave: async ({ locals, request }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { ownGamesProblem: 'Solo quien administra la familia' });
		const b = bucketFrom(await request.formData(), { anyFolder: true });
		if ('problem' in b) return fail(400, { ownGamesProblem: b.problem });
		const problem = await ownGames.saveSource(familyId, b);
		if (problem) return fail(400, { ownGamesProblem: problem });
		return { ownGamesOk: 'Guardado: buscando los juegos' };
	},
	/** «Usar el de Tu música»: its bucket and keys, with the games in Juegos/. */
	ownGamesUseMusic: async ({ locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { ownGamesProblem: 'Solo quien administra la familia' });
		const problem = await ownGames.useMusicBucket(familyId);
		if (problem) return fail(400, { ownGamesProblem: problem });
		return { ownGamesOk: 'Guardado: buscando los juegos en Juegos/' };
	},
	ownGamesIndex: async ({ locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { ownGamesProblem: 'Solo quien administra la familia' });
		void ownGames.indexGames(familyId);
		return { ownGamesOk: 'Buscando' };
	},
	/** «Quitar»: its keys go; the partidas stay, for when it comes back; the bucket as it is. */
	ownGamesRemove: async ({ locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { ownGamesProblem: 'Solo quien administra la familia' });
		await ownGames.removeSource(familyId);
		return { ownGamesOk: 'Quitado. Vuestro almacenamiento sigue como estaba' };
	},
	/** Other keys for the bucket it is already in. */
	storageKeys: ({ locals, request }) =>
		storageAction(locals, request, async (familyId, form) => {
			const b = sentBucket(form);
			if (typeof b === 'string') return b;
			return (await changeKeys(familyId, b)) ?? { ok: 'Claves cambiadas' };
		}),
	/** «Dónde vivís»: the towns found by that name (places.ts), to choose one. */
	findPlace: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'placeProblem');
		if (denied) return denied;
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name) return fail(400, { placeProblem: 'Escribe el pueblo o la ciudad' });
		try {
			return { familyPlaces: await findPlacesFor(await kitchenOf(locals.user!.id), name) };
		} catch (err) {
			return fail(503, { placeProblem: err instanceof Error ? err.message : String(err) });
		}
	},
	savePlace: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'placeProblem');
		if (denied) return denied;
		const place = placeFrom((await request.formData()).get('place'));
		if (!place) return fail(400, { placeProblem: 'Sitio no válido' });
		await setFamilyPlace(await kitchenOf(locals.user!.id), place);
		return { saved: 'place' };
	},
	/**
	 * «Usar mi ubicación», pressed at home: the house's own point for the weather (Open-Meteo takes any
	 * point, its altitude too), the town's name kept.
	 */
	usePosition: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'placeProblem');
		if (denied) return denied;
		const form = await request.formData();
		const lat = Number(form.get('lat'));
		const lon = Number(form.get('lon'));
		if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
			return fail(400, { placeProblem: 'Ubicación no válida' });
		const k = await kitchenOf(locals.user!.id);
		const before = await familyPlace(k);
		await setFamilyPlace(k, {
			name: before?.name ?? 'Casa',
			region: before?.region ?? null,
			country: before?.country ?? null,
			lat: Math.round(lat * 10_000) / 10_000,
			lon: Math.round(lon * 10_000) / 10_000,
			exact: true
		});
		return { saved: 'place' };
	},
	clearPlace: async ({ locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'placeProblem');
		if (denied) return denied;
		await setFamilyPlace(await kitchenOf(locals.user!.id), null);
		return { saved: 'place' };
	},
	/** Their colours, in all their screens (comun/themes.ts). */
	theme: async ({ request, locals }) => {
		const theme = (await request.formData()).get('theme');
		if (!isTheme(theme)) return fail(400, { themeProblem: 'Tema no válido' });
		await withFamily(locals.user!.id, (tx) =>
			tx.update(familyMember).set({ theme }).where(eq(familyMember.userId, locals.user!.id))
		);
		return { saved: 'theme' };
	},
	/** «Botón de llamar siempre a mano» (#330): theirs or another's of the family, with its favorites. */
	/** A link for another family to accept (#464): any adult. */
	linkFamily: async ({ locals }) => {
		const made = await familyLinks.invite(locals.user!.id);
		if (!made.ok) return fail(403, { linkProblem: made.problem });
		return { saved: 'family-link', linkMade: linkAddress(made.token) };
	},
	/** A link removed, waiting or accepted: the other family stops being seen at once. */
	unlinkFamily: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const problem = await familyLinks.remove(locals.user!.id, id);
		if (problem) return fail(403, { linkProblem: problem.problem });
		return { saved: 'family-unlinked' };
	},
	callButton: async ({ request, locals }) => {
		const form = await request.formData();
		const problem = await callButtons.set(
			locals.user!.id,
			String(form.get('userId') ?? ''),
			form.get('on') === 'on',
			form.getAll('favorite').map(String)
		);
		if (problem) return fail(400, { callButtonProblem: problem.problem });
		return { saved: 'callButton' };
	},
	/** «Guardar mis viajes»: off deletes nothing already kept. */
	/** A device of theirs, lost or not used: out of their conversations at their next change (#551). */
	revokeMessageDevice: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		if (id) await messages.revokeDevice(locals.user!.id, id);
		return { saved: 'messageDevices' };
	},
	/** «De dónde sale tu música» (#534, phase 3): the house's or the family's own bucket. */
	musicSource: async ({ request, locals }) => {
		const kind = (await request.formData()).get('source');
		if (!isMusicSource(kind)) return fail(400, { musicSourceProblem: 'Elige de dónde' });
		await setMusicSource(locals.user!.id, kind);
		return { saved: 'musicSource' };
	},
	/** «Tus juegos, de dónde salen» (#564): the house's or the family's own bucket. */
	gameSource: async ({ request, locals }) => {
		const kind = (await request.formData()).get('source');
		if (!isGameSource(kind)) return fail(400, { gameSourceProblem: 'Elige de dónde' });
		await setGameSource(locals.user!.id, kind);
		return { saved: 'gameSource' };
	},
	recordTrips: async ({ request, locals }) => {
		const on = (await request.formData()).get('recordTrips') === 'on';
		await setRecordTrips(await kitchenOf(locals.user!.id), on);
		return { saved: 'recordTrips' };
	},
	/** A car (#317): a new one, or its new name; not one already there. */
	saveCar: async ({ request, locals }) => {
		const form = await request.formData();
		const k = await kitchenOf(locals.user!.id);
		const raw = form.get('id');
		const id = raw ? Number(raw) : null;
		if (id !== null && !Number.isInteger(id)) return fail(400, { carProblem: 'Coche no válido' });
		const name = String(form.get('name') ?? '')
			.trim()
			.replace(/\s+/g, ' ')
			.slice(0, MAX_CAR_NAME);
		if (!name) return fail(400, { carProblem: 'Falta el nombre del coche' });
		if ((await listCars(k)).some((c) => c.id !== id && fold(c.name) === fold(name)))
			return fail(400, { carProblem: `Ya hay uno que se llama «${name}»` });
		// Only the whole form has it: adding one asks just its name.
		const insurance = form.has('assistancePhone') ? parseInsurance(form) : undefined;
		if (insurance && 'problem' in insurance) return fail(400, { carProblem: insurance.problem });
		await saveCar(k, id, name, insurance);
	},
	deleteCar: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		if (!Number.isInteger(id)) return fail(400, { carProblem: 'Coche no válido' });
		await deleteCar(await kitchenOf(locals.user!.id), id);
	},
	/** Its next date (#798): the insurance's, a year after `until`; the ITV's, as written. */
	renewCar: async ({ request, locals }) => {
		const form = await request.formData();
		const id = Number(form.get('id'));
		const until = String(form.get('until') ?? '');
		if (!Number.isInteger(id)) return fail(400, { carProblem: 'Coche no válido' });
		if (!isDay(until)) return fail(400, { carProblem: 'Fecha no válida' });
		const k = await kitchenOf(locals.user!.id);
		if (form.get('kind') === 'itv') await setItv(k, id, until);
		else await renewInsurance(k, id, until);
	},
	/** «El tuyo»: the car their trips go in, and the one on their home page. */
	myCar: async ({ request, locals }) => {
		const raw = (await request.formData()).get('car');
		const id = raw ? Number(raw) : null;
		if (id !== null && !Number.isInteger(id)) return fail(400, { carProblem: 'Coche no válido' });
		await setMyCar(await kitchenOf(locals.user!.id), id);
		return { saved: 'myCar' };
	},
	/** «Mostrar el gasto en IA bajo la cabecera». */
	/** «Cómo te aviso» (#331): the messages left for them, by email too. */
	/** Noticias (#428, #638): their news reader, once it has let them in. */
	saveNews: async ({ request, locals }) => {
		const form = await request.formData();
		const newsUrl = String(form.get('url') ?? '').slice(0, 500);
		const newsUser = String(form.get('username') ?? '')
			.trim()
			.slice(0, 200);
		const password = String(form.get('password') ?? '').slice(0, 500);
		const newsProblem = await news.save(locals.user!.id, newsUrl, newsUser, password);
		return newsProblem ? fail(400, { newsProblem, newsUrl, newsUser }) : { saved: 'news' };
	},
	removeNews: async ({ locals }) => {
		await news.remove(locals.user!.id);
		return { saved: 'newsRemoved' };
	},
	inboxByEmail: async ({ request, locals }) => {
		const inboxByEmail = (await request.formData()).get('inboxByEmail') === 'on';
		await withFamily(locals.user!.id, (tx) =>
			tx.update(familyMember).set({ inboxByEmail }).where(eq(familyMember.userId, locals.user!.id))
		);
		return { saved: 'inboxByEmail' };
	},
	/** «Mi barra»: among those the form showed, the ticked ones in their bar; the rest as they were. */
	/** Accesos directos (#691): pinned with the header's 📌, renamed, moved and removed here. */
	renameShortcut: async ({ request, locals }) => {
		const form = await request.formData();
		await shortcuts.rename(locals.user!.id, Number(form.get('id')), String(form.get('name') ?? ''));
		return { saved: 'shortcuts' };
	},
	moveShortcut: async ({ request, locals }) => {
		const form = await request.formData();
		await shortcuts.move(locals.user!.id, Number(form.get('id')), form.get('by') === '-1' ? -1 : 1);
		return { saved: 'shortcuts' };
	},
	shortcutBar: async ({ request, locals }) => {
		const shortcutBar = (await request.formData()).get('shortcutBar') === 'on';
		await withFamily(locals.user!.id, (tx) =>
			tx.update(familyMember).set({ shortcutBar }).where(eq(familyMember.userId, locals.user!.id))
		);
		return { saved: 'shortcuts' };
	},
	removeShortcut: async ({ request, locals }) => {
		const form = await request.formData();
		await shortcuts.remove(locals.user!.id, Number(form.get('id')));
		return { saved: 'shortcuts' };
	},
	saveMySections: async ({ request, locals }) => {
		const form = await request.formData();
		const ticked = form.getAll('on').map(String);
		const sections = savedMine(
			await mySections(locals.user!.id),
			form.getAll('shown').map(String),
			ticked
		);
		await withFamily(locals.user!.id, (tx) =>
			tx.update(familyMember).set({ sections }).where(eq(familyMember.userId, locals.user!.id))
		);
		return { saved: 'mySections' };
	},
	spendLine: async ({ request, locals }) => {
		const spendLine = (await request.formData()).get('spendLine') === 'on';
		await withFamily(locals.user!.id, (tx) =>
			tx.update(familyMember).set({ spendLine }).where(eq(familyMember.userId, locals.user!.id))
		);
		return { saved: 'spendLine' };
	},
	/** The voice's model: «proveedor/modelo»; empty, the default. */
	saveVoiceModel: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'voiceProblem');
		if (denied) return denied;
		const form = await request.formData();
		const model = String(form.get('model') ?? '').trim();
		const conversation = String(form.get('conversation') ?? '').trim();
		for (const m of [model, conversation])
			if (m && !/^[\w.~-]+\/[\w.:~-]+$/.test(m))
				return fail(400, { voiceProblem: 'El modelo es como «proveedor/modelo»' });
		await setVoiceModel(await kitchenOf(locals.user!.id), model || null, conversation || null);
		return { saved: 'voiceModel' };
	},
	/** «Buscar en internet»: on or off, and where. */
	saveVoiceWeb: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'voiceProblem');
		if (denied) return denied;
		const form = await request.formData();
		await setWebSearch(await kitchenOf(locals.user!.id), {
			on: form.get('on') === 'on',
			hints: String(form.get('hints') ?? '')
		});
		return { saved: 'voiceWeb' };
	},
	/** «Aprender de lo que se habla» (#331), on or off. */
	saveVoiceLearn: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'voiceProblem');
		if (denied) return denied;
		const on = (await request.formData()).get('on') === 'on';
		await setVoiceLearn(await kitchenOf(locals.user!.id), on);
		return { saved: 'voiceLearn' };
	},
	/** «Quién oye lo que se dice»: the house's Whisper first, or OpenRouter always. */
	saveVoiceHear: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'voiceProblem');
		if (denied) return denied;
		const cloud = (await request.formData()).get('hear') === 'openrouter';
		const k = await kitchenOf(locals.user!.id);
		await setHearCloud(k, cloud);
		// They hear by the house directly (#430) or through here: told where now.
		await satellitesChanged(k.familyId);
		return { saved: 'voiceHear' };
	},
	/** «Avisos en las páginas» (#440): on or off, and each kind shown, ticked or not. */
	savePageNotices: async ({ request, locals }) => {
		const form = await request.formData();
		const k = await kitchenOf(locals.user!.id);
		await setPageNotices(k, form.get('on') === 'on');
		const ticked = form.getAll('kind').map(String);
		for (const kind of form.getAll('shown').map(String).filter(isPageNoticeKind))
			await setNoticeKind(k, kind, ticked.includes(kind));
		return { saved: 'pageNotices' };
	},
	/** The bar's sections, the ticked ones on; Oración (#339) with its own on or off. */
	saveSections: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'sectionsProblem');
		if (denied) return denied;
		const ticked = (await request.formData()).getAll('on').map(String);
		const k = await kitchenOf(locals.user!.id);
		await setPrayerMode(k, ticked.includes('/oracion'));
		await setFamilySections(
			k,
			savedSections(await sectionReach(locals.user!.id), await familySections(k), ticked)
		);
		return { saved: 'sections' };
	},
	/** «Compañía» (#469): on or off, whom, how often, when, and how many tries. */
	saveCompanion: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'companionProblem');
		if (denied) return denied;
		const form = await request.formData();
		const time = (name: string, or: string) => {
			const v = String(form.get(name) ?? '');
			return /^\d{2}:\d{2}$/.test(v) ? v : or;
		};
		const number = (name: keyof typeof COMPANION_LIMITS, or: number) => {
			const n = Math.round(Number(form.get(name)));
			const { min, max } = COMPANION_LIMITS[name];
			return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : or;
		};
		const fromTime = time('fromTime', '09:00');
		const toTime = time('toTime', '22:00');
		if (fromTime === toTime)
			return fail(400, {
				companionProblem: 'Las horas de empezar y acabar no pueden ser la misma'
			});
		await saveCompanion(locals.user!.id, {
			on: form.get('on') === 'on',
			name: String(form.get('name') ?? ''),
			satelliteIds: await onlyOwnSatellites(locals.user!.id, form.getAll('satellite').map(String)),
			everyMinutes: number('everyMinutes', 30),
			fromTime,
			toTime,
			retries: number('retries', 2),
			retryMinutes: number('retryMinutes', 2)
		});
		return { saved: 'companion' };
	},
	/** «Preguntar ahora», to try it. */
	askCompanionNow: async ({ locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'companionProblem');
		if (denied) return denied;
		await askSoon(locals.user!.id);
		return { saved: 'companionAsk' };
	},
	/** «Horas de silencio»: both times, or none (`off`). */
	saveVoiceQuiet: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'voiceProblem');
		if (denied) return denied;
		const form = await request.formData();
		const from = String(form.get('from') ?? '');
		const to = String(form.get('to') ?? '');
		await setQuietHours(
			await kitchenOf(locals.user!.id),
			form.get('off') || !from || !to ? null : { from, to }
		);
		return { saved: 'voiceQuiet' };
	},
	/** «Cómo es la voz de la casa»: free text in the voice's instructions; empty, none. */
	saveHouseStyle: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'voiceProblem');
		if (denied) return denied;
		const text = String((await request.formData()).get('style') ?? '');
		await setVoiceStyle(await kitchenOf(locals.user!.id), text);
		return { saved: 'houseStyle' };
	},
	/** «Cómo quieres que te hable»: theirs, with each order of theirs. */
	saveMyStyle: async ({ request, locals }) => {
		const text = String((await request.formData()).get('style') ?? '');
		await setPersonVoiceStyle(await kitchenOf(locals.user!.id), locals.user!.id, text);
		return { saved: 'myStyle' };
	},
	/** Someone into the family, by an email with its link (invitations.ts). */
	invite: async ({ request, locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { inviteProblem: 'Solo quien administra la familia' });
		const form = await request.formData();
		const email = String(form.get('email') ?? '')
			.trim()
			.slice(0, 200);
		if (!EMAIL.test(email)) return fail(400, { inviteProblem: 'Ese email no parece válido' });
		const familyName = await withFamily(locals.user!.id, async (tx) => {
			const [f] = await tx
				.select({ name: family.name })
				.from(family)
				.where(eq(family.id, familyId));
			return f.name;
		});
		const done = await inviteAndSend({
			email,
			familyId,
			familyName,
			role: form.get('admin') === 'on' ? 'admin' : 'member',
			inviter: locals.user!
		});
		if (!done.ok) return fail(400, { inviteProblem: done.problem });
		return { invited: { email, sent: done.sent, link: done.link } };
	},
	cancelInvitation: async ({ request, locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { inviteProblem: 'Solo quien administra la familia' });
		await invitations.cancel(String((await request.formData()).get('id') ?? ''), familyId);
		return { saved: 'invitation-cancelled' };
	},
	/** The family's administration, to another of its adults (#315); they are told by email. */
	handOverAdmin: async ({ request, locals }) => {
		const to = String((await request.formData()).get('to') ?? '');
		const done = await handOverAdmin(withFamily, locals.user!.id, to);
		if (!done.ok) return fail(400, { handOverProblem: done.problem });
		const sent = await sendAdminHandedOver({
			to: done.email,
			fromName: done.fromName,
			familyName: done.familyName
		}).then(
			() => true,
			(error) => {
				console.error('[familia] El correo de la administración no salió:', error);
				return false;
			}
		);
		return { handedOver: { name: done.name, sent } };
	},
	renameFamily: async ({ request, locals }) => {
		const name = String((await request.formData()).get('name') ?? '');
		const done = await renameFamily(withFamily, locals.user!.id, name);
		if (!done.ok) return fail(400, { handOverProblem: done.problem });
		return { saved: 'family-name' };
	},
	stepDownAdmin: async ({ locals }) => {
		const done = await stepDownAdmin(withFamily, locals.user!.id);
		if (!done.ok) return fail(400, { handOverProblem: done.problem });
		return { saved: 'stepped-down' };
	},
	/** Out of the family, with what is theirs (#315): themselves, or someone else by its admin. */
	leaveFamily: async ({ locals }) => {
		const done = await leaveFamily(locals.user!.id, locals.user!.id);
		if (!done.ok) return fail(400, { leaveProblem: done.problem });
		return { left: { family: done.familyName } };
	},
	unlinkMember: async ({ request, locals }) => {
		const userId = String((await request.formData()).get('userId') ?? '');
		const done = await leaveFamily(locals.user!.id, userId);
		if (!done.ok) return fail(400, { personProblem: done.problem });
		return { unlinked: { name: done.name } };
	},
	/** «Eliminar mi cuenta» (#315): an email with the link to its page (/cuenta/eliminar). */
	requestDeletion: async ({ request, locals }) => {
		if (isServiceAdmin(locals.user!.email))
			return fail(400, { deletionProblem: 'Eres quien administra el servicio' });
		const state = await accountDeletion.stateOf(locals.user!.id);
		if (state.kind === 'kid')
			return fail(403, { deletionProblem: 'Las cuentas de peque las quitan sus adultos' });
		if (state.kind === 'handOverFirst')
			return fail(400, { deletionProblem: 'Antes, pasa la administración a otro adulto' });
		try {
			await auth.api.deleteUser({ body: {}, headers: request.headers });
		} catch (error) {
			console.error('[cuentas] El correo para eliminar la cuenta no salió:', error);
			return fail(500, { deletionProblem: 'No se pudo mandar el correo. Prueba otra vez' });
		}
		return { deletionAsked: true };
	},
	/** One of the family without an account (a child), for the agenda and the alarms. */
	addPerson: async ({ request, locals }) => {
		const form = await request.formData();
		const name = personName(form);
		if (!name) return fail(400, { personProblem: 'Falta el nombre' });
		await addPerson(await kitchenOf(locals.user!.id), name, drawing(form));
	},
	updatePerson: async ({ request, locals }) => {
		const form = await request.formData();
		const name = personName(form);
		if (!name) return fail(400, { personProblem: 'Falta el nombre' });
		await updatePerson(
			await kitchenOf(locals.user!.id),
			Number(form.get('id')),
			name,
			drawing(form)
		);
	},
	deletePerson: async ({ request, locals }) => {
		const id = Number((await request.formData()).get('id'));
		await deletePerson(await kitchenOf(locals.user!.id), id);
	},
	/** A person without an account, a child's (#303): who lets it in, the adults ticked. */
	giveKidAccount: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'personProblem');
		if (denied) return denied;
		const form = await request.formData();
		const done = await giveKidAccount(
			await kitchenOf(locals.user!.id),
			Number(form.get('id')),
			form.getAll('guardian').map(String)
		);
		if (!done) return fail(400, { personProblem: 'Esa persona ya tiene cuenta o no está' });
		return { saved: 'kid' };
	},
	saveGuardians: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'personProblem');
		if (denied) return denied;
		const form = await request.formData();
		const done = await setGuardians(
			await kitchenOf(locals.user!.id),
			String(form.get('kidId') ?? ''),
			form.getAll('guardian').map(String)
		);
		if (!done) return fail(400, { personProblem: 'Ese peque no está' });
		return { saved: 'kid' };
	},
	/** This device, the children's (#303): «¿Quién eres?» on entering, from now on. */
	trustKidDevice: async ({ request, locals, cookies }) => {
		const denied = await requireAdmin(locals.user!.id, 'kidDeviceProblem');
		if (denied) return denied;
		const name = String((await request.formData()).get('name') ?? '')
			.trim()
			.slice(0, 40);
		if (!name) return fail(400, { kidDeviceProblem: 'Ponle un nombre' });
		await trustDevice(await kitchenOf(locals.user!.id), cookies, name);
		return { saved: 'kidDevice' };
	},
	untrustKidDevice: async ({ locals, cookies }) => {
		const denied = await requireAdmin(locals.user!.id, 'kidDeviceProblem');
		if (denied) return denied;
		await untrustThisDevice(await kitchenOf(locals.user!.id), cookies);
		return { saved: 'kidDevice' };
	},
	forgetKidDevice: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'kidDeviceProblem');
		if (denied) return denied;
		const id = Number((await request.formData()).get('id'));
		await forgetDevice(await kitchenOf(locals.user!.id), id);
		return { saved: 'kidDevice' };
	},
	/** Back to a person without an account: its name, drawing and agenda stay. */
	takeKidAccount: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'personProblem');
		if (denied) return denied;
		const kidId = String((await request.formData()).get('kidId') ?? '');
		if (!(await takeKidAccount(await kitchenOf(locals.user!.id), kidId)))
			return fail(400, { personProblem: 'Ese peque no está' });
		return { saved: 'kid' };
	},
	/** Its address (jellycartoon's MEDIA_HOST) and the key made in its Ajustes → Casa → «La nube». */
	saveHouse: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id);
		if (denied) return denied;
		const form = await request.formData();
		const url = houseUrl(String(form.get('url') ?? ''));
		if (!url) return fail(400, { houseProblem: 'La dirección, con https://, sin nada detrás' });
		const key = String(form.get('key') ?? '').trim() || null;
		// jellycartoon's keys: not something else (a password the browser filled in by itself).
		if (key && !/^casita_\w{20,}$/.test(key))
			return fail(400, {
				houseProblem:
					'Esa no es una clave de jellycartoon: empiezan por casita_ (Ajustes → Casa → «Seilide»)'
			});
		const webValue = String(form.get('webUrl') ?? '').trim();
		const webUrl = webValue ? houseUrl(webValue) : null;
		if (webValue && !webUrl)
			return fail(400, {
				houseProblem: 'La dirección de jellycartoon, con https://, sin nada detrás'
			});
		if (!key && !(await houseLink(locals.user!.id)))
			return fail(400, { houseProblem: 'Falta la clave' });
		await saveHouse(locals.user!.id, url, key, webUrl);
		return { saved: 'house' };
	},
	forgetHouse: async ({ locals }) => {
		const denied = await requireAdmin(locals.user!.id);
		if (denied) return denied;
		await forgetHouse(locals.user!.id);
		return { saved: 'house' };
	},
	/**
	 * The music house (#762): its address in the home's network, the snapserver it feeds (as its
	 * satellites have it) and the key made in its Ajustes → Casa → «Seilide».
	 */
	saveMusicHouse: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'musicHouseProblem');
		if (denied) return denied;
		const form = await request.formData();
		const url = houseUrl(String(form.get('url') ?? ''));
		if (!url)
			return fail(400, { musicHouseProblem: 'La dirección, con https://, sin nada detrás' });
		const snapserver = parseSnapserver(String(form.get('snapserver') ?? ''));
		if (!snapserver)
			return fail(400, {
				musicHouseProblem: 'Su snapserver, como lo tienen sus satélites: una IP o un nombre'
			});
		const key = String(form.get('key') ?? '').trim() || null;
		if (key && !/^casita_\w{20,}$/.test(key))
			return fail(400, {
				musicHouseProblem:
					'Esa no es una clave de jellycartoon: empiezan por casita_ (Ajustes → Casa → «Seilide»)'
			});
		if (!key && !(await musicHouseLink(locals.user!.id)))
			return fail(400, { musicHouseProblem: 'Falta la clave' });
		await saveMusicHouse(locals.user!.id, { url, snapserver, key });
		return { saved: 'musicHouse' };
	},
	forgetMusicHouse: async ({ locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'musicHouseProblem');
		if (denied) return denied;
		await forgetMusicHouse(locals.user!.id);
		return { saved: 'musicHouse' };
	},
	/** The music house asked through a satellite: its albums, as an alarm's song will be looked for. */
	testMusicHouse: async ({ locals }) => {
		const k = await kitchenOf(locals.user!.id);
		try {
			const { albums } = await tellMusicHouse<{ albums: unknown[] }>(
				k.familyId,
				'/musica/catalogo',
				{
					method: 'GET',
					person: { userId: locals.user!.id, email: locals.user!.email },
					timeoutMs: 25_000
				}
			);
			return { musicHouseOk: `La casa de música contesta: ${albums.length} discos` };
		} catch (error) {
			if (error instanceof HouseProblem) return fail(502, { musicHouseProblem: error.message });
			throw error;
		}
	},
	/** The house asked in this person's name: its series, as the road mode will. */
	testHouse: async ({ locals }) => {
		try {
			const { series } = await askHouse<{ series: unknown[] }>(
				locals.user!.id,
				locals.user!.email,
				'/series'
			);
			return { houseOk: `La casa contesta: ${series.length} series para ti` };
		} catch (error) {
			if (error instanceof HouseProblem) return fail(502, { houseProblem: error.message });
			throw error;
		}
	},
	/**
	 * «Entrar con la nube» (#279): a client of the cloud's OpenID provider for the house, at its
	 * address; its secret shown once, to go into the house's .env.
	 */
	createHouseClient: async ({ request, locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { clientProblem: 'Solo quien administra la familia' });
		let houseUrl: URL;
		try {
			houseUrl = new URL(String((await request.formData()).get('url') ?? '').trim());
		} catch {
			return fail(400, { clientProblem: 'Escribe la dirección completa, con https://' });
		}
		try {
			return { houseClient: await createHouseClient(request.headers, houseUrl.origin, familyId) };
		} catch (error) {
			// Its address, refused by the provider: https, unless on this same machine.
			if (refusedByProvider(error))
				return fail(400, { clientProblem: 'La dirección de la casa, con https://' });
			throw error;
		}
	},
	deleteHouseClient: async ({ request, locals }) => {
		const familyId = await adminFamily(locals.user!.id);
		if (!familyId) return fail(403, { clientProblem: 'Solo quien administra la familia' });
		await deleteHouseClient(request.headers, String((await request.formData()).get('id') ?? ''));
		return { saved: 'house-client-out' };
	},
	/** A key for the house (jellycartoon) to use the family's fridge and recipes: shown once. */
	createHouseKey: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'houseKeyProblem');
		if (denied) return denied;
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name || name.length > 32)
			return fail(400, { houseKeyProblem: 'Ponle un nombre de hasta 32 letras' });
		return { houseKey: await createHouseKey(locals.user!.id, name), houseKeyName: name };
	},
	/** A voice satellite of Seilide's (#296): its key, shown once. */
	createSatellite: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'satelliteProblem');
		if (denied) return denied;
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		if (!name) return fail(400, { satelliteProblem: 'Ponle un nombre: «dormitorio»' });
		if (name.length > MAX_SATELLITE_NAME)
			return fail(400, { satelliteProblem: `Hasta ${MAX_SATELLITE_NAME} letras` });
		return {
			satelliteKey: await createSatellite(locals.user!.id, name),
			satelliteName: name
		};
	},
	/** «Voz de los satélites»: the voice, its tone and the phrases; their recordings, made now. */
	saveSatelliteVoice: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'satelliteVoiceProblem');
		if (denied) return denied;
		const form = await request.formData();
		const k = await kitchenOf(locals.user!.id);
		await setSatelliteVoice(k, await openRouterKey(k), {
			voice: String(form.get('voice') ?? ''),
			tone: String(form.get('tone') ?? ''),
			fillers: String(form.get('fillers') ?? ''),
			searching: String(form.get('searching') ?? ''),
			greet: form.get('greet') === 'on',
			greetings: String(form.get('greetings') ?? ''),
			wakeWord: String(form.get('wakeWord') ?? ''),
			name: String(form.get('name') ?? ''),
			// Each other language shown (#647): its voice and its phrases.
			others: Object.fromEntries(
				OTHER_LANGUAGES.filter((l) => form.has(`voice-${l}`)).map((l) => [
					l,
					{
						voice: String(form.get(`voice-${l}`) ?? ''),
						fillers: String(form.get(`fillers-${l}`) ?? ''),
						searching: String(form.get(`searching-${l}`) ?? '')
					}
				])
			)
		});
		return { saved: 'satelliteVoice' };
	},
	/** Its snapserver (the house's music in its room), or none: told to it at once. */
	saveSnapserver: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'satelliteProblem');
		if (denied) return denied;
		const form = await request.formData();
		const snapserver = parseSnapserver(String(form.get('snapserver') ?? ''));
		if (snapserver === undefined)
			return fail(400, {
				satelliteProblem: 'El snapserver es una IP o un nombre, con su puerto si no es 1704'
			});
		await setSnapserver(locals.user!.id, String(form.get('id') ?? ''), snapserver);
		return { saved: 'snapserver' };
	},
	/** «Modo conversación» (#361): it listens after each answer, without the word. */
	saveConversation: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'satelliteProblem');
		if (denied) return denied;
		const form = await request.formData();
		await setConversation(
			locals.user!.id,
			String(form.get('id') ?? ''),
			form.get('conversation') === 'on'
		);
		return { saved: 'conversation' };
	},
	/** The languages it is spoken to in, and the one it answers in (#647). */
	saveSatelliteLanguages: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'satelliteProblem');
		if (denied) return denied;
		const form = await request.formData();
		await setLanguages(
			locals.user!.id,
			String(form.get('id') ?? ''),
			form.getAll('language'),
			form.get('answer')
		);
		return { saved: 'satelliteLanguages' };
	},
	deleteSatellite: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'satelliteProblem');
		if (denied) return denied;
		await deleteSatellite(locals.user!.id, String((await request.formData()).get('id') ?? ''));
		return { saved: 'satellites' };
	},
	deleteHouseKey: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'houseKeyProblem');
		if (denied) return denied;
		await deleteHouseKey(locals.user!.id, String((await request.formData()).get('id') ?? ''));
		return { saved: 'houseKeys' };
	},
	/** The family's OpenRouter key (https://openrouter.ai/keys), for the AI; empty, none. */
	/** «Ya la he borrado»: the key before, deleted in openrouter.ai/keys. */
	forgetOldOpenRouter: async ({ locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'openRouterProblem');
		if (denied) return denied;
		await forgetOldOpenRouterKey(await kitchenOf(locals.user!.id));
		return { saved: 'openRouterOld' };
	},
	saveOpenRouter: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'openRouterProblem');
		if (denied) return denied;
		const key = String((await request.formData()).get('key') ?? '').trim();
		if (key && !key.startsWith('sk-or-'))
			return fail(400, { openRouterProblem: 'Las claves de OpenRouter empiezan por sk-or-' });
		await setOpenRouterKey(await kitchenOf(locals.user!.id), key || null);
		return { saved: 'openRouter' };
	},
	/**
	 * «Conectar con OpenRouter» (OAuth with PKCE, comun/openrouter-oauth.ts): off to OpenRouter, which
	 * sends the browser back to ajustes/openrouter with a code for a key of the family's own.
	 */
	connectOpenRouter: async ({ locals, cookies }) => {
		const denied = await requireAdmin(locals.user!.id, 'openRouterProblem');
		if (denied) return denied;
		// Its name in openrouter.ai/keys: whose and since when, to tell it from the one before.
		const name = await withFamily(locals.user!.id, async (tx, m) => {
			const [f] = await tx
				.select({ name: family.name })
				.from(family)
				.where(eq(family.id, m.familyId));
			return f?.name ?? '';
		});
		const auth = openRouterAuth(
			`${ORIGIN}/ajustes/openrouter`,
			['Seilide', name, new Date().toLocaleDateString('es-ES')].filter(Boolean).join(' · ')
		);
		cookies.set(OAUTH_COOKIE, JSON.stringify({ verifier: auth.verifier, state: auth.state }), {
			path: '/ajustes',
			httpOnly: true,
			// Sent when OpenRouter's page sends the browser back here.
			sameSite: 'lax',
			maxAge: 600
		});
		// Kit only goes to another site when told which one.
		redirect(303, auth.url, { external: ['https://openrouter.ai'] });
	},
	/** openrouteservice's key (#78), for the road mode's routes: the family's administrator. */
	saveOrs: async ({ request, locals }) => {
		const denied = await requireAdmin(locals.user!.id, 'orsProblem');
		if (denied) return denied;
		const key = String((await request.formData()).get('key') ?? '').trim();
		// Not a password the browser filled in by itself: openrouteservice's are long, without spaces.
		if (key && !/^[\w=+/-]{30,}$/.test(key))
			return fail(400, { orsProblem: 'Esa no parece una clave de openrouteservice' });
		await setOrsKey(await kitchenOf(locals.user!.id), key || null);
		return { saved: 'ors' };
	},
	/** The second step: the password, then its QR and recovery codes, then a code to turn it on. */
	/** Another password: every other session ends, and this one goes on (its cookie is new). */
	/** One of one's sessions closed (#657): a phone lost or stolen. Not this one. */
	closeSession: async ({ request, locals }) => {
		const form = await request.formData();
		const problem = await sessionsConfirmed(request, locals.user!, form);
		if (problem) return problem;
		const id = String(form.get('id') ?? '');
		if (!(await closeSession(request.headers, id, locals.session!.id, locals.user!.id)))
			return fail(400, { sessionsProblem: 'Esa sesión ya no está abierta' });
		return { saved: 'session' };
	},
	/** All but this one (#657), without changing the password. */
	closeOtherSessions: async ({ request, locals }) => {
		const problem = await sessionsConfirmed(request, locals.user!, await request.formData());
		if (problem) return problem;
		await closeOtherSessions(request.headers, locals.user!.id);
		return { saved: 'sessions' };
	},
	changePassword: async ({ request, locals }) => {
		const form = await request.formData();
		try {
			await auth.api.changePassword({
				body: {
					currentPassword: String(form.get('current') ?? ''),
					newPassword: String(form.get('password') ?? ''),
					revokeOtherSessions: true
				},
				headers: request.headers
			});
			// The other sessions are closed: their «no volver a pedir el código», too (#657).
			await forgetTrustedDevices(locals.user!.id);
		} catch (error) {
			if (!(error instanceof APIError)) throw error;
			const code = String(error.body?.code ?? '');
			return fail(400, {
				passwordProblem:
					code === 'PASSWORD_TOO_SHORT'
						? 'La nueva, de 10 caracteres por lo menos'
						: code === 'PASSWORD_TOO_LONG'
							? 'La nueva es demasiado larga'
							: 'Esa no es tu contraseña de ahora'
			});
		}
		void sendPasswordChanged(locals.user!.email).catch((e) =>
			console.error('[cuentas] No se pudo avisar del cambio de contraseña', e)
		);
		return { saved: 'password' };
	},
	enableTwoFactor: async ({ request }) => {
		const password = String((await request.formData()).get('password') ?? '');
		try {
			const result = await auth.api.enableTwoFactor({
				body: { password },
				headers: request.headers
			});
			// Codes by an app (TOTP): the plugin's default, as configured in auth.ts.
			if (result.method !== 'totp') throw new Error('Se esperaba TOTP');
			const { totpURI, backupCodes } = result;
			return { totpQr: await QRCode.toDataURL(totpURI), totpURI, backupCodes };
		} catch (error) {
			if (error instanceof APIError)
				return fail(400, { twoFactorProblem: 'Contraseña incorrecta' });
			throw error;
		}
	},
	confirmTwoFactor: async ({ request }) => {
		const code = String((await request.formData()).get('code') ?? '').replace(/\s+/g, '');
		try {
			await auth.api.verifyTOTP({ body: { code }, headers: request.headers });
		} catch (error) {
			if (error instanceof APIError)
				return fail(400, { twoFactorProblem: 'Ese código no vale: mira el de ahora en tu app' });
			throw error;
		}
		return { saved: 'twoFactor' };
	},
	/**
	 * New recovery codes (#657), the old ones no longer valid: with the password and a code, so that
	 * a thief with the session and the password cannot keep them.
	 */
	newBackupCodes: async ({ request, locals }) => {
		const form = await request.formData();
		const problem = await secondStepConfirmed(request, locals.user!.id, form);
		if (problem) return problem;
		try {
			const { backupCodes } = await auth.api.generateBackupCodes({
				body: { password: String(form.get('password') ?? '') },
				headers: request.headers
			});
			return { newBackupCodes: backupCodes };
		} catch (error) {
			if (error instanceof APIError)
				return fail(400, { twoFactorProblem: 'Contraseña incorrecta' });
			throw error;
		}
	},
	/** With the password and a code (#657): with the password alone, a thief could take it away. */
	disableTwoFactor: async ({ request, locals }) => {
		const form = await request.formData();
		const problem = await secondStepConfirmed(request, locals.user!.id, form);
		if (problem) return problem;
		const password = String(form.get('password') ?? '');
		try {
			await auth.api.disableTwoFactor({ body: { password }, headers: request.headers });
		} catch (error) {
			if (error instanceof APIError)
				return fail(400, { twoFactorProblem: 'Contraseña incorrecta' });
			throw error;
		}
		return { saved: 'twoFactor' };
	}
};
