// Shared test helpers: tokens, fake Conso API, temporary state store.
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStateStore } from '../src/stateStore.js';
import { addDays } from '../src/time.js';

export const PRM = '12345678901234';
export const OTHER_PRM = '98765432109876';

/** An unsigned JWT shaped like a Conso API token. */
export function makeToken({ sub = [PRM], exp } = {}) {
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub, ...(exp ? { exp } : {}) })}.signature`;
}

export async function tempStore() {
  return createStateStore(await mkdtemp(path.join(tmpdir(), 'linky-')));
}

/**
 * Fake Conso API client: a daily reading of `wh(date)` Wh for every day of the
 * requested range up to `lastDay`; a flat 30-minute load curve of `watts` W.
 * `fail({ start, end })` may return an error to throw for that call.
 */
export function fakeClient({ lastDay, wh = () => 10_000, watts = 500, fail } = {}) {
  const calls = [];
  return {
    calls,
    async getDailyConsumption(prm, start, end) {
      calls.push({ type: 'daily', prm, start, end });
      const error = fail?.({ start, end });
      if (error) throw error;
      const points = [];
      for (let d = start; d < end && d <= lastDay; d = addDays(d, 1)) {
        points.push({ v: String(wh(d)), d });
      }
      return { unit: 'Wh', points };
    },
    async getLoadCurve(prm, start, end) {
      calls.push({ type: 'curve', prm, start, end });
      const error = fail?.({ start, end });
      if (error) throw error;
      const points = [];
      for (let d = start; d < end && d <= lastDay; d = addDays(d, 1)) {
        for (let half = 1; half <= 48; half += 1) {
          const minutes = half * 30;
          const day = minutes === 1440 ? addDays(d, 1) : d;
          const hh = String(Math.floor((minutes % 1440) / 60)).padStart(2, '0');
          const mm = String(minutes % 60).padStart(2, '0');
          points.push({ v: String(watts), d: `${day} ${hh}:${mm}:00`, p: 'PT30M' });
        }
      }
      return { unit: 'W', points };
    },
  };
}
