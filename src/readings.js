// -----------------------------------------------------------------------------
// Turn Enedis readings into the consumption intervals Gladys stores
// (`publishEnergyConsumption`): kWh per local day, or kWh per 30-minute slot.
// -----------------------------------------------------------------------------

import { SLOT_MS, parisLocalToInstants } from './time.js';

const UNIT_TO_KWH = { Wh: 1 / 1000, kWh: 1 };

/**
 * Daily readings → `[{ date, kwh }]`. Only the days before `today` (French
 * date) are kept: a day must be over before Gladys accepts it.
 * @param {{ unit: string|null, points: Array<{ v: string|null, d: string }> }} reading
 * @param {string} today
 */
export function dailyIntervals({ unit, points }, today) {
  const factor = UNIT_TO_KWH[unit ?? 'Wh'] ?? UNIT_TO_KWH.Wh;
  const intervals = [];
  for (const point of points) {
    const date = String(point.d).slice(0, 10);
    const value = Number(point.v);
    if (point.v === null || point.v === '' || !Number.isFinite(value) || value < 0) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date >= today) continue;
    intervals.push({ date, kwh: round(value * factor) });
  }
  return intervals;
}

/** ISO 8601 duration of a load-curve step (`PT30M`, `PT10M`, `PT1H`) in ms. */
function stepMs(p) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(p ?? 'PT30M');
  if (!match) return SLOT_MS;
  const ms = (Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0)) * 60 * 1000;
  return ms > 0 ? ms : SLOT_MS;
}

/**
 * Load-curve readings → `[{ starts_at, kwh }]` on 30-minute slots.
 *
 * Each point is the AVERAGE power (W) over the step that ENDS at `d`, in
 * French local time. Its energy is spread over the 30-minute slots it covers,
 * so a meter on 10-minute or hourly steps lands on the same grid. Only
 * complete, elapsed slots are returned.
 * @param {{ unit: string|null, points: Array<{ v: string|null, d: string, p?: string }> }} reading
 * @param {number} nowMs
 */
export function loadCurveIntervals({ unit, points }, nowMs = Date.now()) {
  const toWatts = unit === 'kW' ? 1000 : 1;
  const slots = new Map(); // slot start (ms) -> { kwh, coveredMs }
  let previousEnd = -Infinity;
  for (const point of points) {
    const watts = Number(point.v) * toWatts;
    // In the repeated autumn hour the same local time comes twice: the
    // readings are chronological, so take the first instant after the last one.
    const end = parisLocalToInstants(String(point.d)).find((ms) => ms > previousEnd);
    if (end === undefined) continue;
    previousEnd = end;
    if (point.v === null || point.v === '' || !Number.isFinite(watts) || watts < 0) continue;
    const duration = stepMs(point.p);
    const start = end - duration;
    const kwh = (watts / 1000) * (duration / 3_600_000);
    for (let slot = Math.floor(start / SLOT_MS) * SLOT_MS; slot < end; slot += SLOT_MS) {
      const overlap = Math.min(end, slot + SLOT_MS) - Math.max(start, slot);
      if (overlap <= 0) continue;
      const entry = slots.get(slot) ?? { kwh: 0, coveredMs: 0 };
      entry.kwh += kwh * (overlap / duration);
      entry.coveredMs += overlap;
      slots.set(slot, entry);
    }
  }
  return [...slots.entries()]
    .filter(([slot, entry]) => entry.coveredMs >= SLOT_MS && slot + SLOT_MS <= nowMs)
    .sort(([a], [b]) => a - b)
    .map(([slot, entry]) => ({ starts_at: new Date(slot).toISOString(), kwh: round(entry.kwh) }));
}

function round(kwh) {
  return Math.round(kwh * 1e6) / 1e6;
}
