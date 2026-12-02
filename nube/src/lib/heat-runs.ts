/**
 * A heater switched on, seen by a temperature sensor (#675, #677): Preguntar's read_temperature and
 * Energía → Butano's stove hours. Only the readings: no server, so a card can say its lengths too.
 */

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

/** A length, as said: «1 h 3 min», «50 min». */
export const heatLength = (ms: number) => {
	const min = Math.round(ms / 60_000);
	const h = Math.floor(min / 60);
	return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
};
