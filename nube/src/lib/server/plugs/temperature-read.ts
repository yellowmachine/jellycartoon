import { and, asc, desc, gte, inArray, lt } from 'drizzle-orm';
import { addDays } from 'comun/agenda.ts';
import { plug, plugReading } from '../db/schema.ts';
import type { Kitchen } from '../fridge.ts';
import { localAt } from './sensors.ts';
import { isSensorDevice } from './shelly.ts';
import { dayStart } from './stats.ts';
import { SENSOR_SILENT_MS } from './watch.ts';

/**
 * Preguntar's «read_temperature» (#675): what the family's temperature sensors (#508, plug_reading,
 * never deleted) read, day by day: lowest and highest with their hour, the mean, and the humidity.
 * With `detail: 'horas'`, also hour by hour (a few days) or the usual day (more); with `'subidas'`,
 * the quick rises a heater makes (a butane stove switched on: heatRuns). To cross with the
 * weather outside (read_weather) and what the plugs used (read_plug_energy): how well the house
 * keeps the heat, whether a radiator warms a room.
 *
 * Means are of each hour's mean, not of the readings: on batteries a sensor sends only when the
 * temperature changes, so an hour of changes would weigh more than a quiet night.
 */

/** Days at once, at most: as read_weather and read_plug_energy, so the three cover the same days. */
export const TEMPERATURE_DAYS = 92;
/** Hour by hour up to these sensor-days (24 figures each). Then, the usual day. */
export const TEMPERATURE_HOURS_DAYS = 7;
/** A gap longer than this between two readings is said. */
const GAP_MS = 3 * 3_600_000;

const isDay = (v: unknown): v is string =>
	typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const daysBetween = (from: string, to: string) =>
	Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const n1 = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const hourOf = (local: string) => Number(local.slice(11, 13));

/**
 * A heater switched on (heatRuns), tuned with a real butane stove (#675, a Shelly H&T on batteries,
 * which sends when the temperature changes about 0,5 °C, or every 2 h): at least HEAT_STEPS rises in
 * a row of HEAT_STEP_C or more, each at most HEAT_GAP_MS after the one before (the first may come
 * after the 2 h of a quiet sensor). The sun at noon gives one step in an hour or two; the stove,
 * one every 3–15 minutes.
 */
export const HEAT_STEP_C = 0.4;
export const HEAT_STEPS = 3;
export const HEAT_GAP_MS = 20 * 60_000;
/** Switched on about this long before the first rise: what a stove takes to raise 0,5 °C. */
export const HEAT_LEAD_MS = 5 * 60_000;
/** Switched off after the highest, at most this long: half the way to the next reading. */
export const HEAT_TAIL_MS = 10 * 60_000;

export interface HeatRun {
	start: Date;
	end: Date;
	fromC: number;
	toC: number;
	/** The highest is the last reading: it may be on still. */
	open: boolean;
}

/** The heater's runs in a sensor's readings (in order): when it was on, from the quick rises. */
export function heatRuns(readings: { at: Date; tempC: number | null }[]): HeatRun[] {
	const r = readings.filter((x): x is { at: Date; tempC: number } => x.tempC !== null);
	const runs: HeatRun[] = [];
	let i = 0;
	while (i < r.length - 1) {
		let j = i;
		while (
			j + 1 < r.length &&
			r[j + 1]!.tempC - r[j]!.tempC >= HEAT_STEP_C - 1e-9 &&
			(j === i || r[j + 1]!.at.getTime() - r[j]!.at.getTime() <= HEAT_GAP_MS)
		)
			j++;
		if (j - i < HEAT_STEPS) {
			i++;
			continue;
		}
		const peak = r[j]!.at.getTime();
		const next = r[j + 1]?.at.getTime();
		runs.push({
			start: new Date(r[i + 1]!.at.getTime() - HEAT_LEAD_MS),
			end: new Date(next === undefined ? peak : peak + Math.min((next - peak) / 2, HEAT_TAIL_MS)),
			fromC: r[i]!.tempC,
			toC: r[j]!.tempC,
			open: next === undefined
		});
		i = j;
	}
	return runs;
}

/** «1 h 3 min», «50 min». */
const lengthText = (ms: number) => {
	const min = Math.round(ms / 60_000);
	const h = Math.floor(min / 60);
	return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
};

/** The runs said in lines: each one, and the total. */
function heatLines(tag: string, runs: HeatRun[]) {
	if (!runs.length) return [`${tag}subidas rápidas (calefacción encendida): ninguna.`];
	const total = runs.reduce((s, x) => s + x.end.getTime() - x.start.getTime(), 0);
	const days = new Set(runs.map((x) => localAt(x.start).slice(0, 10))).size;
	return [
		`${tag}subidas rápidas, una estufa o calefacción encendida (inicio y fin estimados):`,
		...runs.map(
			(x) =>
				`${tag}${localAt(x.start).replace('T', ' ')} → ${localAt(x.end).slice(11)} (${lengthText(x.end.getTime() - x.start.getTime())}), de ${n1(x.fromC)} a ${n1(x.toC)} °C${x.open ? ', quizá sigue encendida' : ''}`
		),
		`${tag}en total: ${runs.length} ${runs.length === 1 ? 'vez' : 'veces'}, ${lengthText(total)}, en ${days} ${days === 1 ? 'día' : 'días'}.`
	];
}

type Reading = { at: Date; tempC: number | null; humidity: number | null };
/** One local hour's readings: `YYYY-MM-DDTHH`. */
type Hour = { temps: number[]; hums: number[] };

function hoursOf(readings: Reading[]) {
	const hours = new Map<string, Hour>();
	for (const r of readings) {
		const key = localAt(r.at).slice(0, 13);
		const h = hours.get(key) ?? { temps: [], hums: [] };
		if (r.tempC !== null) h.temps.push(r.tempC);
		if (r.humidity !== null) h.hums.push(r.humidity);
		hours.set(key, h);
	}
	return hours;
}

/** «18,1 °C 60 %», an hour's means; «–», nothing read. */
function hourText(h: Hour | undefined) {
	if (!h || (!h.temps.length && !h.hums.length)) return '–';
	return [
		h.temps.length ? `${n1(mean(h.temps))} °C` : '',
		h.hums.length ? `${Math.round(mean(h.hums))} %` : ''
	]
		.filter(Boolean)
		.join(' ');
}

/** A day's line: its lowest and highest with their hour, the mean of its hours and the humidity. */
function dayLine(day: string, readings: Reading[], hours: Map<string, Hour>) {
	const temps = readings.filter((r) => r.tempC !== null);
	const hums = readings.filter((r) => r.humidity !== null).map((r) => r.humidity!);
	if (!temps.length && !hums.length) return `${day}: sin lecturas`;
	const parts: string[] = [];
	if (temps.length) {
		const low = temps.reduce((a, b) => (b.tempC! < a.tempC! ? b : a));
		const high = temps.reduce((a, b) => (b.tempC! > a.tempC! ? b : a));
		const hourMeans = [...hours]
			.filter(([k, h]) => k.startsWith(day) && h.temps.length)
			.map(([, h]) => mean(h.temps));
		parts.push(
			`${n1(low.tempC!)} a ${n1(high.tempC!)} °C (media ${n1(mean(hourMeans))}; mínima a las ${localAt(low.at).slice(11)}, máxima a las ${localAt(high.at).slice(11)})`
		);
	}
	if (hums.length) {
		const hourMeans = [...hours]
			.filter(([k, h]) => k.startsWith(day) && h.hums.length)
			.map(([, h]) => mean(h.hums));
		parts.push(
			`humedad ${Math.round(Math.min(...hums))} a ${Math.round(Math.max(...hums))} % (media ${Math.round(mean(hourMeans))})`
		);
	}
	return `${day}: ${parts.join(', ')}`;
}

/** The usual day: each local hour's mean over all the days, temperature and humidity. */
function profileLine(hours: Map<string, Hour>) {
	const byHour = Array.from({ length: 24 }, (): Hour => ({ temps: [], hums: [] }));
	for (const [k, h] of hours) {
		const slot = byHour[hourOf(k)]!;
		if (h.temps.length) slot.temps.push(mean(h.temps));
		if (h.hums.length) slot.hums.push(mean(h.hums));
	}
	return byHour.map((h, i) => `${i}h ${hourText(h)}`).join(' · ');
}

/** The gaps longer than GAP_MS between readings, in local hours: «del … al …, 5 h». */
function gapsOf(readings: Reading[]) {
	const gaps: string[] = [];
	for (let i = 1; i < readings.length; i++) {
		const ms = readings[i]!.at.getTime() - readings[i - 1]!.at.getTime();
		if (ms > GAP_MS)
			gaps.push(
				`del ${localAt(readings[i - 1]!.at).replace('T', ' ')} al ${localAt(readings[i]!.at).replace('T', ' ')} (${n1(ms / 3_600_000)} h)`
			);
	}
	return gaps;
}

export async function describeTemperature(
	k: Kitchen,
	args: Record<string, unknown>,
	now = new Date()
) {
	const from = args.from_day;
	const to = args.to_day ?? from;
	if (!isDay(from) || !isDay(to)) return 'Faltan los días, AAAA-MM-DD.';
	const [first, last] = from <= to ? [from, to] : [to, from];
	if (daysBetween(first, last) > TEMPERATURE_DAYS)
		return `Como mucho ${TEMPERATURE_DAYS} días de una vez: pide el periodo por partes.`;

	return k.run(async (tx) => {
		const sensors = (
			await tx
				.select({
					id: plug.id,
					name: plug.name,
					deviceId: plug.deviceId,
					home: plug.home,
					createdAt: plug.createdAt
				})
				.from(plug)
				.orderBy(asc(plug.createdAt))
		).filter((p) => isSensorDevice(p.deviceId));
		if (!sensors.length)
			return 'La familia no tiene sensores de temperatura (se añaden en Enchufes → Temperatura).';
		const asked = typeof args.sensor === 'string' ? plain(args.sensor.trim()) : '';
		const chosen = asked ? sensors.filter((s) => plain(s.name).includes(asked)) : sensors;
		if (!chosen.length)
			return `Ningún sensor se llama así. Los de la familia: ${sensors.map((s) => s.name).join(', ')}.`;

		const ids = chosen.map((s) => s.id);
		const [rows, last1] = await Promise.all([
			tx
				.select({
					plugId: plugReading.plugId,
					at: plugReading.at,
					tempC: plugReading.tempC,
					humidity: plugReading.humidity
				})
				.from(plugReading)
				.where(
					and(
						inArray(plugReading.plugId, ids),
						gte(plugReading.at, dayStart(first)),
						lt(plugReading.at, dayStart(addDays(last, 1)))
					)
				)
				.orderBy(asc(plugReading.at)),
			tx
				.selectDistinctOn([plugReading.plugId])
				.from(plugReading)
				.where(inArray(plugReading.plugId, ids))
				.orderBy(plugReading.plugId, desc(plugReading.at))
		]);

		const homeOf = (s: (typeof sensors)[number]) => s.home || sensors.length === 1;
		const oneByOne = daysBetween(first, last) * chosen.length <= TEMPERATURE_HOURS_DAYS;
		const lines: string[] = [];
		for (const s of chosen) {
			const readings = rows.filter((r) => r.plugId === s.id);
			const hours = hoursOf(readings);
			const tag = chosen.length > 1 ? `${s.name}, ` : '';
			lines.push(
				`Sensor «${s.name}»${homeOf(s) ? ' (el de la casa)' : ''}, del ${first} al ${last}, día a día:`
			);
			const since = localAt(s.createdAt).slice(0, 10);
			if (since > last) {
				lines.push(`Esos días aún no estaba: está desde el ${since}.`);
				continue;
			}
			const byDay = Map.groupBy(readings, (r) => localAt(r.at).slice(0, 10));
			for (let day = first < since ? since : first; day <= last; day = addDays(day, 1))
				lines.push(dayLine(day, byDay.get(day) ?? [], hours));
			if (since > first) lines.push(`Está desde el ${since}; antes no hay datos suyos.`);

			if (args.detail === 'horas' && readings.length) {
				if (oneByOne) {
					lines.push(`${tag}por horas (media de cada hora; «–», sin lecturas):`);
					for (const [day] of byDay) {
						const nowLocal = localAt(now).slice(0, 13);
						const those = Array.from({ length: 24 }, (_, i) => i)
							.map((i) => `${day}T${String(i).padStart(2, '0')}`)
							.filter((key) => key <= nowLocal);
						lines.push(
							`${tag}${day}: ${those.map((key) => `${hourOf(key)}h ${hourText(hours.get(key))}`).join(' · ')}`
						);
					}
				} else
					lines.push(
						`${tag}el día típico (media de cada hora en esos días; hora a hora, hasta ${TEMPERATURE_HOURS_DAYS} días de un sensor): ${profileLine(hours)}`
					);
			}

			if (args.detail === 'subidas') lines.push(...heatLines(tag, heatRuns(readings)));

			const gaps = gapsOf(readings);
			if (gaps.length)
				lines.push(
					`${tag}huecos de más de ${GAP_MS / 3_600_000} h sin lecturas: ${gaps.slice(0, 10).join('; ')}${gaps.length > 10 ? ` y ${gaps.length - 10} más` : ''}.`
				);
			const l = last1.find((r) => r.plugId === s.id);
			if (l)
				lines.push(
					`${tag}última lectura: ${localAt(l.at).replace('T', ' ')}${l.tempC !== null ? `, ${n1(l.tempC)} °C` : ''}${l.humidity !== null ? `, ${Math.round(l.humidity)} %` : ''}${l.battery !== null ? `, batería ${l.battery} %` : ''}${now.getTime() - l.at.getTime() > SENSOR_SILENT_MS ? ' (lleva tiempo sin dar noticias: ¿pilas o wifi?)' : ''}.`
				);
		}
		if (args.detail === 'subidas')
			lines.push(
				`Las subidas rápidas son ${HEAT_STEPS} o más subidas seguidas de unos 0,5 °C, cada una a menos de ${HEAT_GAP_MS / 60_000} min de la anterior: así sube una estufa, no el sol. Inicio, ${HEAT_LEAD_MS / 60_000} min antes de la primera; fin, poco después del máximo, antes de que empiece a bajar: es una estimación, no lo que estuvo encendida al minuto. Una estufa que solo mantiene la temperatura, sin subirla, no se ve. Si en esas horas había un radiador encendido (read_plug_energy), puede ser él.`
			);
		lines.push(
			'Las medias son de las medias de cada hora. Con pilas, el sensor envía solo cuando cambia la temperatura: un hueco de horas puede ser que no cambió, no que fallara. Es la temperatura de dentro de casa; la de fuera, read_weather.'
		);
		return lines.join('\n');
	});
}
