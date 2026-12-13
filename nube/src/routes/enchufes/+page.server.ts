import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { PlugOffline, PlugRefused, type SignedOrder } from '#lib/server/plugs/hub.ts';
import { kitchenOf } from '#lib/server/fridge.ts';
import { satellitePage } from '#lib/server/satellites.ts';
import {
	addSchedule,
	createPlug,
	deleteSchedule,
	deletePlug,
	kwhPrice,
	listPlugs,
	LOCKED_PROBLEM,
	manualKwhPrice,
	MAX_KWH_PRICE,
	renewPlugToken,
	setKwhPrice,
	setLocked,
	setNotices,
	setPaused,
	setSkipIn,
	applySignedSchedules,
	applySignedPowerOn,
	permitPlug,
	setPowerOn,
	scheduleTarget,
	switchPlug,
	updatePlug
} from '#lib/server/plugs/plugs.ts';
import {
	addFoundPlug,
	enrolDevice,
	enrolmentOf,
	forgetDevice,
	moveToSatellite,
	satellitesOf,
	searchPlugs
} from '#lib/server/plugs/setup.ts';
import { offerSignedRules, satelliteRulesState } from '#lib/server/plugs/satellite-rules.ts';
import {
	isPlugKind,
	isPowerOn,
	MAX_ON_HOURS,
	MAX_PLUG_NAME,
	plugAddress,
	TIMER_MINUTES
} from '#lib/plugs.ts';

/** Enchufes (#396): the family's smart plugs, on and off, and what they use. */
export const load: PageServerLoad = async ({ locals }) => {
	const satellites = await satellitesOf(locals.user!.id);
	return {
		plugs: await listPlugs(locals.user!.id),
		price: await kwhPrice(locals.user!.id),
		/** Written by hand: it wins over the bill's. */
		manual: await manualKwhPrice(locals.user!.id),
		/** With any, plugs are found and set up by them (#396). */
		satellites: satellites.length,
		/** «Añade un aparato» said to a satellite (#643): its page, while open. */
		enrolment: enrolmentOf((await kitchenOf(locals.user!.id)).familyId),
		/** Each satellite's page of devices, as its last beat said: always linked. */
		pages: satellites.flatMap((s) => {
			const url = satellitePage(s.id);
			return url ? [{ satellite: s.name, url }] : [];
		}),
		/** The plug rules each satellite can do by itself (#651), and what to sign for it. */
		satelliteRules: satellites.length
			? await satelliteRulesState(await kitchenOf(locals.user!.id))
			: []
	};
};

/** A device's signed order (#643), as its page sent it; null without one. */
function signedOf(form: FormData): SignedOrder | null {
	try {
		const o = JSON.parse(String(form.get('signed') ?? '')) as Record<string, unknown>;
		return typeof o.envelope === 'string' &&
			typeof o.sig === 'string' &&
			o.envelope.length < 2000 &&
			o.sig.length < 200
			? { envelope: o.envelope, sig: o.sig }
			: null;
	} catch {
		return null;
	}
}

/**
 * After a schedule or a pause changed (#643): what this device is to sign for its satellite to do
 * it, if Seilide may not do it alone; null, Seilide did it.
 */
const signFor = async (userId: string, id: string) =>
	scheduleTarget((await kitchenOf(userId)).familyId, id);

/** Refused by its satellite (#643): its reason, for the page. */
const refusedProblem = (e: PlugRefused) => e.message;

const nameAndKind = (form: FormData) => {
	const name = String(form.get('name') ?? '').trim();
	const kind = form.get('kind');
	if (!isPlugKind(kind)) return { problem: 'Elige qué hay enchufado' } as const;
	if (name.length > MAX_PLUG_NAME) return { problem: `Hasta ${MAX_PLUG_NAME} letras` } as const;
	return { name, kind } as const;
};

export const actions: Actions = {
	/** A new plug: its address, with its token, shown once. */
	add: async ({ request, locals, url }) => {
		const got = nameAndKind(await request.formData());
		if ('problem' in got) return fail(400, { problem: got.problem });
		const { id, token } = await createPlug(locals.user!.id, got.name, got.kind);
		return { address: { id, kind: got.kind, url: plugAddress(url.origin, token) } };
	},
	/** The Shelly the family's satellites see in the home's network. */
	search: async ({ locals, url }) => ({ search: await searchPlugs(locals.user!.id, url.origin) }),
	/** One of them, added and pointed at Seilide by the satellite that saw it. */
	addFound: async ({ request, locals, url }) => {
		const form = await request.formData();
		const got = nameAndKind(form);
		if ('problem' in got) return fail(400, { problem: got.problem });
		const done = await addFoundPlug(locals.user!.id, url.origin, {
			satelliteId: String(form.get('satelliteId') ?? ''),
			deviceId: String(form.get('deviceId') ?? ''),
			ip: String(form.get('ip') ?? ''),
			...got
		});
		if ('problem' in done) return fail(409, { problem: done.problem });
		return { connecting: done.id };
	},
	/** On or off. Not connected, it says so. */
	switch: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		try {
			const done = await switchPlug(
				locals.user!.id,
				id,
				form.get('on') === 'true',
				undefined,
				signedOf(form) ?? undefined
			);
			if (!done) return fail(404, { problem: 'Ese enchufe ya no está' });
			if (done === 'locked') return fail(409, { switchProblem: id, problem: LOCKED_PROBLEM });
			if (done === 'paused')
				return fail(409, { switchProblem: id, problem: 'Está en pausa: quítale la pausa antes' });
			if (done === 'mismatch')
				return fail(400, { switchProblem: id, problem: 'La firma no es de esta orden' });
		} catch (e) {
			if (e instanceof PlugOffline)
				return fail(409, { switchProblem: id, problem: 'El enchufe no está conectado' });
			if (e instanceof PlugRefused)
				return fail(403, { switchProblem: id, problem: refusedProblem(e) });
			throw e;
		}
		return { switched: id };
	},
	/**
	 * Whether Seilide may switch it by itself (#643): its schedules, rules, the voice. Only signed by
	 * a device given to its satellite, which keeps it.
	 */
	permit: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const signed = signedOf(form);
		if (!signed)
			return fail(400, { permitProblem: id, problem: 'Hace falta este aparato dado de alta' });
		try {
			if (!(await permitPlug(locals.user!.id, id, signed)))
				return fail(404, { problem: 'Ese enchufe ya no está' });
		} catch (e) {
			if (e instanceof PlugOffline)
				return fail(409, { permitProblem: id, problem: 'El enchufe no está conectado' });
			if (e instanceof PlugRefused)
				return fail(403, { permitProblem: id, problem: refusedProblem(e) });
			throw e;
		}
		return { permitted: id };
	},
	/**
	 * This device given to the family's satellite (#643): its key, its name and the MAC made with
	 * the code from the satellite's page. What the satellite answers goes back for the device to
	 * check.
	 */
	/** This device leaves its satellite (#643): its own signed order, carried as it is. */
	forget: async ({ request, locals }) => {
		const form = await request.formData();
		const envelope = String(form.get('envelope') ?? '').slice(0, 2000);
		const sig = String(form.get('sig') ?? '').slice(0, 200);
		if (!envelope || !sig) return fail(400, { forgetProblem: 'Falta la firma' });
		const done = await forgetDevice(locals.user!.id, { envelope, sig });
		if ('problem' in done) return fail(400, { forgetProblem: done.problem });
		return { forgotten: true };
	},
	enrol: async ({ request, locals }) => {
		const form = await request.formData();
		const field = (name: string, max: number) => String(form.get(name) ?? '').slice(0, max);
		const publicKey = field('publicKey', 300);
		const name = field('name', 40);
		const mac = field('mac', 100);
		if (!publicKey || !mac)
			return fail(400, { enrolProblem: 'Pega el código de la página del satélite' });
		const done = await enrolDevice(locals.user!.id, { publicKey, name, mac });
		if ('problem' in done) return fail(400, { enrolProblem: done.problem });
		return { enrolled: done.enrolled, satelliteName: done.name };
	},
	/**
	 * Its timer (#396): on now and back off after `minutes` («Encender durante» from off, «Apagar
	 * dentro de» from on, the same order), by the plug's own timer. Without `minutes`, «Quitar»:
	 * switched as it is, which ends the timer.
	 */
	timer: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const raw = form.get('minutes');
		const minutes = raw === null ? null : Number(raw);
		if (minutes !== null && !TIMER_MINUTES.includes(minutes as never))
			return fail(400, { switchProblem: id, problem: 'Elige uno de los botones' });
		try {
			const signed = signedOf(form) ?? undefined;
			const done = minutes
				? await switchPlug(locals.user!.id, id, true, minutes * 60, signed)
				: await switchPlug(locals.user!.id, id, form.get('on') === 'true', undefined, signed);
			if (!done) return fail(404, { problem: 'Ese enchufe ya no está' });
			if (done === 'locked') return fail(409, { switchProblem: id, problem: LOCKED_PROBLEM });
			if (done === 'paused')
				return fail(409, { switchProblem: id, problem: 'Está en pausa: quítale la pausa antes' });
			if (done === 'heating')
				return fail(409, {
					switchProblem: id,
					problem: 'Está calentando largo tras la pausa: ahora no lleva temporizador'
				});
			if (done === 'mismatch')
				return fail(400, { switchProblem: id, problem: 'La firma no es de esta orden' });
		} catch (e) {
			if (e instanceof PlugOffline)
				return fail(409, { switchProblem: id, problem: 'El enchufe no está conectado' });
			if (e instanceof PlugRefused)
				return fail(403, { switchProblem: id, problem: refusedProblem(e) });
			throw e;
		}
		return { switched: id };
	},
	save: async ({ request, locals }) => {
		const form = await request.formData();
		const got = nameAndKind(form);
		if ('problem' in got) return fail(400, { problem: got.problem });
		await updatePlug(locals.user!.id, String(form.get('id') ?? ''), got.name, got.kind);
		return { saved: true };
	},
	/** A new address, the old one no longer valid. */
	renew: async ({ request, locals, url }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const token = await renewPlugToken(locals.user!.id, id);
		if (!token) return fail(404, { problem: 'Ese enchufe ya no está' });
		const kind = form.get('kind');
		return {
			address: { id, kind: isPlugKind(kind) ? kind : 'otro', url: plugAddress(url.origin, token) }
		};
	},
	/** A schedule more for a plug (#396): days, and from when to when. */
	schedule: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const done = await addSchedule(locals.user!.id, id, {
			days: form.getAll('days').map(Number),
			start: String(form.get('start') ?? ''),
			end: String(form.get('end') ?? '')
		});
		if ('problem' in done) return fail(400, { scheduleProblem: id, problem: done.problem });
		return { scheduled: id, sign: await signFor(locals.user!.id, id) };
	},
	unschedule: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		await deleteSchedule(locals.user!.id, id, Number(form.get('scheduleId')));
		return { unscheduled: true, sign: await signFor(locals.user!.id, id) };
	},
	/** The schedules a device signed (#643), done by its satellite. */
	/** A satellite's plug rules, signed by this device (#651): offered to it at once. */
	signRules: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		let signed: { envelope?: unknown; sig?: unknown };
		try {
			signed = JSON.parse(String(form.get('signed') ?? ''));
		} catch {
			signed = {};
		}
		// A whole list: larger than one order (up to MAX_SATELLITE_RULES rules).
		if (
			typeof signed.envelope !== 'string' ||
			typeof signed.sig !== 'string' ||
			signed.envelope.length > 64_000 ||
			signed.sig.length > 200
		)
			return fail(400, { rulesProblem: id, problem: 'Falta la firma' });
		const problem = await offerSignedRules(
			(await kitchenOf(locals.user!.id)).familyId,
			id,
			signed.envelope,
			signed.sig
		);
		if (problem) return fail(409, { rulesProblem: id, problem });
		return { rulesSigned: id };
	},
	applySchedules: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const signed = signedOf(form);
		if (!signed) return fail(400, { scheduleProblem: id, problem: 'Falta la firma' });
		try {
			if (!(await applySignedSchedules(locals.user!.id, id, signed)))
				return fail(404, { scheduleProblem: id, problem: 'Ese enchufe ya no está' });
		} catch (e) {
			if (e instanceof PlugOffline)
				return fail(409, { scheduleProblem: id, problem: 'El enchufe no está conectado' });
			if (e instanceof PlugRefused)
				return fail(403, { scheduleProblem: id, problem: refusedProblem(e) });
			return fail(500, {
				scheduleProblem: id,
				problem: e instanceof Error ? e.message : 'No se pudo'
			});
		}
		return { applied: id };
	},
	/** «En pausa», or back: out of a long pause a water heater heats long first. */
	pause: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const { heats, locked } = await setPaused(locals.user!.id, id, form.get('paused') === 'true');
		if (locked) return fail(409, { switchProblem: id, problem: LOCKED_PROBLEM });
		return { pausedId: id, heats, sign: await signFor(locals.user!.id, id) };
	},
	/** A skip taken off (#557): its schedules switch it on again from now. */
	unskip: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const { locked } = await setSkipIn(await kitchenOf(locals.user!.id), id, null, null);
		if (locked) return fail(409, { switchProblem: id, problem: LOCKED_PROBLEM });
		return { sign: await signFor(locals.user!.id, id) };
	},
	/** «Con candado» or without (any adult), against switching it off by a slip. */
	lock: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (!(await setLocked(locals.user!.id, id, form.get('locked') === 'true')))
			return fail(404, { problem: 'Ese enchufe ya no está' });
		return { lockedId: id };
	},
	/** Its notices (#396, phase 3): which, and out loud or not. */
	notices: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const hours = form.get('longOn') === 'on' ? Number(form.get('onHours')) : null;
		if (hours !== null && !(Number.isInteger(hours) && hours >= 1 && hours <= MAX_ON_HOURS))
			return fail(400, { noticesProblem: id, problem: `Entre 1 y ${MAX_ON_HOURS} horas` });
		await setNotices(locals.user!.id, id, {
			done: form.get('done') === 'on',
			stopped: form.get('stopped') === 'on',
			offline: form.get('offline') === 'on',
			onHours: hours,
			aloud: form.get('aloud') === 'on'
		});
		return { noticesSaved: id };
	},
	/**
	 * «Al volver la luz»: saved, and written to the plug; through a satellite that lets nothing
	 * unsigned down, what this device is to sign (`signPowerOn`). The same again writes it again: a
	 * plug that has something else.
	 */
	powerOn: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const choice = form.get('powerOn');
		if (!isPowerOn(choice))
			return fail(400, { powerOnProblem: id, problem: 'Elige qué hace al volver la luz' });
		try {
			const done = await setPowerOn(locals.user!.id, id, choice);
			if (done === false) return fail(404, { problem: 'Ese enchufe ya no está' });
			return { powerOnSaved: id, signPowerOn: done };
		} catch (e) {
			if (e instanceof PlugRefused)
				return fail(403, { powerOnProblem: id, problem: refusedProblem(e) });
			return fail(500, {
				powerOnProblem: id,
				problem: e instanceof Error ? e.message : 'No se pudo'
			});
		}
	},
	/** «Al volver la luz», signed by this device (#643): done by its satellite. */
	applyPowerOn: async ({ request, locals }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const signed = signedOf(form);
		if (!signed) return fail(400, { powerOnProblem: id, problem: 'Falta la firma' });
		try {
			if (!(await applySignedPowerOn(locals.user!.id, id, signed)))
				return fail(400, { powerOnProblem: id, problem: 'La firma no es de esta orden' });
		} catch (e) {
			if (e instanceof PlugOffline)
				return fail(409, { powerOnProblem: id, problem: 'El enchufe no está conectado' });
			if (e instanceof PlugRefused)
				return fail(403, { powerOnProblem: id, problem: refusedProblem(e) });
			return fail(500, {
				powerOnProblem: id,
				problem: e instanceof Error ? e.message : 'No se pudo'
			});
		}
		return { powerOnSaved: id };
	},
	/** What a kWh costs, «0,15»; empty, unknown. */
	price: async ({ request, locals }) => {
		const raw = String((await request.formData()).get('price') ?? '')
			.trim()
			.replace(',', '.');
		const price = raw === '' ? null : Number(raw);
		if (price !== null && !(Number.isFinite(price) && price > 0 && price <= MAX_KWH_PRICE))
			return fail(400, { problem: 'Pon el precio en euros, como 0,15' });
		await setKwhPrice(locals.user!.id, price);
		return { priced: true };
	},
	/** Straight to Seilide until now (#643): through a satellite from now on. */
	toSatellite: async ({ request, locals, url }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const done = await moveToSatellite(locals.user!.id, url.origin, id);
		if ('problem' in done) return fail(400, { moveProblem: id, problem: done.problem });
		return { moved: id };
	},
	remove: async ({ request, locals }) => {
		await deletePlug(locals.user!.id, String((await request.formData()).get('id') ?? ''));
		return { removed: true };
	}
};
