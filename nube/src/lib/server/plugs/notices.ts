import { eq } from 'drizzle-orm';
import { parseClock } from 'comun/clock.ts';
import { localTime } from 'comun/agenda.ts';
import { plug } from '../db/schema.ts';
import { asFamily } from '../family.ts';
import { houseKitchen } from '../fridge.ts';
import { tell } from '../inbox.ts';
import { familyAdults } from '../kids.ts';
import { familySatellites, sayOnSatellites } from '../satellites.ts';
import { inQuietHours } from '../voice/quiet-check.ts';
import { voiceSettings } from '../voice/settings.ts';
import { ruleEvent } from '../rule-events.ts';
import { isPlugKind, PLUG_KINDS, type PlugKind } from '#lib/plugs.ts';
import type { SatelliteLanguage } from '#lib/satellite-language.ts';
import { setPlugWatcher } from './plugs.ts';
import { isSensorDevice } from './shelly.ts';
import { PlugWatch, SENSOR_SILENT_MS, type CycleEvent, type WatchEvent } from './watch.ts';

/**
 * The plugs' notices (#396, phase 3): what watch.ts reads in their watts, told to the family's
 * adults (their «Buzón» and phones) and, if chosen, said by the satellites, except in the «Horas de
 * silencio» (a fridge stopped, even then). Loaded by hooks.server.ts, so that plugs.ts need not
 * bring the inbox along. Only plugs seen since Seilide started are watched: one that never
 * connects again after a restart is not told about. Every plug is watched, for the rules too
 * (#528): a cycle that starts or ends goes to them (rule-events.ts), whatever its notices; not a
 * fridge's, whose motor starts and stops all day.
 */

interface Watched {
	familyId: string;
	name: string;
	kind: PlugKind;
	hours: number | null;
	aloud: boolean;
	/** A sensor (#508): only «sin noticias», after hours asleep, and no cycles. */
	sensor: boolean;
	watch: PlugWatch;
}

const watched = new Map<string, Watched>();

/** Said by the satellites in each one's language (#647); the name, as given. */
type SaidIn = (language: SatelliteLanguage) => string;
const saidIn =
	(by: Record<SatelliteLanguage, string>): SaidIn =>
	(language) =>
		by[language];

const NOTICES: Record<
	WatchEvent,
	(w: Watched) => { title: string; body: string; said: SaidIn; urgent?: boolean }
> = {
	done: (w) => ({
		title: `Ha terminado: ${w.name}`,
		body: `${w.name} ha acabado.`,
		said: saidIn({
			es: `${w.name} ha terminado.`,
			en: `${w.name} has finished.`,
			fr: `${w.name} a terminé.`,
			it: `${w.name} ha finito.`
		})
	}),
	stopped: (w) => ({
		title: `${w.name} no funciona`,
		body: `Lleva 3 horas sin gastar nada. Mira si sigue enfriando.`,
		said: saidIn({
			es: `Atención: ${w.name} lleva tres horas sin funcionar.`,
			en: `Attention: ${w.name} hasn't been working for three hours.`,
			fr: `Attention : ${w.name} ne fonctionne plus depuis trois heures.`,
			it: `Attenzione: ${w.name} non funziona da tre ore.`
		}),
		urgent: true
	}),
	offline: (w) =>
		w.sensor
			? {
					title: `${w.name}, sin noticias`,
					body: 'Lleva más de dos horas sin mandar la temperatura: puede que se haya quedado sin pilas o sin wifi.',
					said: saidIn({
						es: `${w.name} lleva dos horas sin mandar la temperatura.`,
						en: `${w.name} hasn't sent the temperature for two hours.`,
						fr: `${w.name} n'a pas envoyé la température depuis deux heures.`,
						it: `${w.name} non manda la temperatura da due ore.`
					})
				}
			: {
					title: `${w.name}, sin conexión`,
					body: 'Lleva media hora sin conectar: puede que se haya ido la luz o la wifi en casa.',
					said: saidIn({
						es: `${w.name} lleva media hora sin conexión.`,
						en: `${w.name} has been offline for half an hour.`,
						fr: `${w.name} est hors ligne depuis une demi-heure.`,
						it: `${w.name} è offline da mezz'ora.`
					})
				},
	longOn: (w) => ({
		title: `${w.name} sigue encendido`,
		body: `Lleva más de ${w.hours === 1 ? 'una hora' : `${w.hours} horas`} encendido.`,
		said: saidIn({
			es: `${w.name} lleva mucho rato encendido.`,
			en: `${w.name} has been on for a long time.`,
			fr: `${w.name} est allumé depuis longtemps.`,
			it: `${w.name} è acceso da molto tempo.`
		})
	})
};

async function notify(plugId: string, w: Watched, event: WatchEvent) {
	const n = NOTICES[event](w);
	const k = houseKitchen(w.familyId);
	const adults = await familyAdults(k);
	await tell(
		w.familyId,
		adults.map((a) => a.id),
		{
			kind: 'enchufe',
			level: n.urgent ? 'urgente' : 'normal',
			title: n.title,
			body: n.body,
			tag: `enchufe-${plugId}-${event}`,
			url: '/enchufes',
			ttl: 6 * 3600
		}
	);
	// Offline, the satellites may be without power too; they say it when they can.
	if (!w.aloud) return;
	const [satellites, settings] = await Promise.all([
		familySatellites(w.familyId),
		voiceSettings(k)
	]);
	const quiet =
		!n.urgent && settings.quiet && inQuietHours(settings.quiet, parseClock(localTime())!);
	if (satellites.length && !quiet)
		sayOnSatellites(
			satellites.map((s) => s.id),
			n.said
		);
}

const CYCLE: Record<CycleEvent, 'empieza' | 'termina'> = {
	started: 'empieza',
	finished: 'termina'
};
const isCycle = (event: WatchEvent | CycleEvent): event is CycleEvent => event in CYCLE;

function emit(plugId: string, w: Watched, events: (WatchEvent | CycleEvent)[]) {
	for (const event of events)
		if (isCycle(event)) {
			if (w.kind !== 'nevera' && !w.sensor)
				ruleEvent(houseKitchen(w.familyId), 'enchufe', w.name, null, [], undefined, {
					plugId,
					name: w.name,
					kindLabel: PLUG_KINDS[w.kind].label,
					moment: CYCLE[event]
				});
		} else
			notify(plugId, w, event).catch((error) =>
				console.error('[enchufes] Aviso no mandado', { plugId, event, error })
			);
}

/** Its notices as saved, keeping what it was counting. */
async function load(familyId: string, plugId: string) {
	const [row] = await asFamily(familyId, (tx) =>
		tx
			.select({
				name: plug.name,
				kind: plug.kind,
				done: plug.notifyDone,
				stopped: plug.notifyStopped,
				offline: plug.notifyOffline,
				onHours: plug.notifyOnHours,
				aloud: plug.notifyAloud,
				deviceId: plug.deviceId
			})
			.from(plug)
			.where(eq(plug.id, plugId))
	);
	if (!row) {
		watched.delete(plugId);
		return;
	}
	const sensor = isSensorDevice(row.deviceId);
	const settings = sensor
		? { done: false, stopped: false, offline: true, onHours: null, offlineMs: SENSOR_SILENT_MS }
		: { done: row.done, stopped: row.stopped, offline: row.offline, onHours: row.onHours };
	const before = watched.get(plugId);
	if (before) before.watch.settings = settings;
	watched.set(plugId, {
		familyId,
		name: row.name,
		kind: isPlugKind(row.kind) ? row.kind : 'otro',
		hours: row.onHours,
		aloud: row.aloud,
		sensor,
		watch: before?.watch ?? new PlugWatch(settings, Date.now())
	});
}

setPlugWatcher({
	load(familyId, plugId) {
		load(familyId, plugId).catch((error) =>
			console.error('[enchufes] Avisos sin cargar', { plugId, error })
		);
	},
	live(_familyId, plugId, power, output) {
		const w = watched.get(plugId);
		if (w) emit(plugId, w, w.watch.seen(power, output, Date.now()));
	},
	gone(_familyId, plugId) {
		watched.get(plugId)?.watch.gone(Date.now());
	},
	tick() {
		const now = Date.now();
		for (const [plugId, w] of watched) emit(plugId, w, w.watch.tick(now));
	},
	forget(plugId) {
		watched.delete(plugId);
	}
});
