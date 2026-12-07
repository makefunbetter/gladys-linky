// -----------------------------------------------------------------------------
// Date helpers. Enedis dates every reading in French local time
// (Europe/Paris), with no offset: these helpers turn them into real instants
// and handle the two daylight-saving changes of the year.
// -----------------------------------------------------------------------------

export const ENEDIS_TIMEZONE = 'Europe/Paris';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
export const SLOT_MS = 30 * MINUTE_MS;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ENEDIS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ENEDIS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function parts(formatter, date) {
  const out = {};
  for (const { type, value } of formatter.formatToParts(date)) {
    out[type] = value;
  }
  return out;
}

/** French calendar date (`YYYY-MM-DD`) of an instant. */
export function parisDate(date = new Date()) {
  const p = parts(dateFormatter, date);
  return `${p.year}-${p.month}-${p.day}`;
}

/** French local hour (0-23) and minute of an instant. */
export function parisClock(date = new Date()) {
  const p = parts(dateTimeFormatter, date);
  return { hour: Number(p.hour), minute: Number(p.minute) };
}

/** `YYYY-MM-DD` + n days (pure calendar arithmetic). */
export function addDays(ymd, days) {
  const ms = Date.parse(`${ymd}T00:00:00Z`) + days * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Number of calendar days from `a` to `b` (`b - a`). */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

function formatLocal(date) {
  const p = parts(dateTimeFormatter, date);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/**
 * Every instant whose French local time reads `local` (`YYYY-MM-DD HH:mm:ss`),
 * sorted: one most of the year, two in the repeated hour of the autumn change,
 * none in the skipped hour of the spring change.
 */
export function parisLocalToInstants(local) {
  const naive = Date.parse(`${local.replace(' ', 'T')}Z`);
  if (Number.isNaN(naive)) return [];
  // France is UTC+1 in winter, UTC+2 in summer.
  return [2, 1]
    .map((offsetHours) => naive - offsetHours * 60 * MINUTE_MS)
    .filter((ms) => formatLocal(new Date(ms)) === local)
    .sort((a, b) => a - b);
}
