// -----------------------------------------------------------------------------
// Sync of the Linky readings into Gladys.
//
// Conso API is a free service run by one person. It blocks, without warning
// and for months, the IP address of any installation that calls it too often
// (https://conso.boris.sh/blocage-ip). Its rules, followed here:
//   - one request a day per meter, two or three at most, retries included;
//   - between 6 and 10 a.m., at a non-round time;
//   - no loop, no parallel calls, no endless retries: one retry a few hours
//     later at most, then the next day;
//   - no mass sync, after a restart or otherwise.
//
// So:
//   - every call to Conso API (automatic sync, buttons, connection test) spends
//     from a budget of MAX_CALLS_PER_DAY per meter and per French day, kept in
//     /data: restarts, rebuilds, config saves and resets never refill it;
//   - the automatic sync runs at 8:xx (minute drawn per installation), and at
//     most once more, RETRY_DELAY later, if yesterday was not there yet or a
//     temporary error happened;
//   - a refused token (401) or a blocked IP (403) stops every automatic call
//     until the configuration is saved again;
//   - the history is downloaded little by little: the most recent chunk first,
//     then one older chunk per day (HISTORY_CHUNKS_PER_RUN), never in a burst.
//
// Gladys upserts by instant, so sending a day twice never duplicates it.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ConsoApiError, createConsoApiClient, decodeToken } from './consoApi.js';
import { GRANULARITY, MAX_LOAD_CURVE_HISTORY_DAYS, hasToken } from './config.js';
import { consumptionFeatureId, selectedPrms } from './devices.js';
import { dailyIntervals, loadCurveIntervals } from './readings.js';
import { addDays, daysBetween, parisClock, parisDate } from './time.js';

const logger = createLogger({ name: 'sync' });

const HOUR_MS = 60 * 60 * 1000;
export const FIRST_HOUR = 8;
export const MAX_CALLS_PER_DAY = 3;
export const MAX_AUTO_RUNS_PER_DAY = 2;
export const RETRY_DELAY_MS = 5 * HOUR_MS; // 8:xx, then early afternoon
const HISTORY_CHUNKS_PER_RUN = 1;
const OVERLAP_DAYS = 2;
const CHUNK_DAYS = { [GRANULARITY.DAILY]: 365, [GRANULARITY.THIRTY_MINUTES]: 7 };
const PUBLISH_BATCH = 2000;
// A chunk older than this that Enedis refuses or leaves empty is skipped
// (before the meter was installed, before the contract...), a recent one is not.
const SKIPPABLE_AGE_DAYS = 7;
// Errors no retry can fix: no automatic call until the configuration changes.
const STOP_CODES = new Set(['auth', 'blocked', 'expired', 'prm', 'config']);
// Errors that end the day: no more automatic run before tomorrow.
const END_OF_DAY_CODES = new Set(['budget', 'rate']);

/** Error raised when Gladys refuses the readings (device missing or outdated). */
export class DeviceError extends Error {
  constructor(message) {
    super(message);
    this.code = 'device';
  }
}

/**
 * @param {object} options
 * @param {object} options.gladys - the SDK instance
 * @param {ReturnType<import('./stateStore.js').createStateStore>} options.store
 * @param {(config: object) => ReturnType<typeof createConsoApiClient>} [options.clientFactory]
 * @param {() => Date} [options.now]
 * @param {number} [options.pauseMs] - pause between two Conso API calls
 */
export function createSyncer({
  gladys,
  store,
  clientFactory = (config) => createConsoApiClient({ token: config.token }),
  now = () => new Date(),
  pauseMs = 1500,
}) {
  const running = new Map(); // prm -> promise
  const pause = () => (pauseMs > 0 ? new Promise((r) => setTimeout(r, pauseMs)) : null);

  /** Is a read of this meter due now? */
  async function isDue(prm) {
    const date = now();
    const today = parisDate(date);
    const meter = await store.getMeter(prm);
    if (meter.paused) return false;
    if (meter.lastSuccessDay === today) return false;
    if (meter.day === today && (meter.runs ?? 0) >= MAX_AUTO_RUNS_PER_DAY) return false;
    if (meter.retryAt && date.getTime() < meter.retryAt) return false;
    const { minute } = await store.load();
    const { hour, minute: currentMinute } = parisClock(date);
    return hour > FIRST_HOUR || (hour === FIRST_HOUR && currentMinute >= minute);
  }

  /** The counters of the meter for today (reset when the French day changes). */
  async function todayCounters(prm) {
    const today = parisDate(now());
    const meter = await store.getMeter(prm);
    return meter.day === today
      ? { day: today, calls: meter.calls ?? 0, runs: meter.runs ?? 0 }
      : { day: today, calls: 0, runs: 0 };
  }

  /** Take one call from today's budget of the meter, or throw a `budget` error. */
  async function spendCall(prm) {
    const counters = await todayCounters(prm);
    if (counters.calls >= MAX_CALLS_PER_DAY) {
      throw new ConsoApiError('budget', `Daily Conso API budget of ${prm} used`);
    }
    await store.updateMeter(prm, { ...counters, calls: counters.calls + 1 });
  }

  async function publish(featureId, intervals) {
    for (let i = 0; i < intervals.length; i += PUBLISH_BATCH) {
      try {
        await gladys.publishEnergyConsumption(featureId, intervals.slice(i, i + PUBLISH_BATCH));
      } catch (err) {
        if (err.status === 404 || err.status === 400) {
          throw new DeviceError(`Gladys refused the readings (${err.status}): ${err.message}`);
        }
        throw err;
      }
    }
  }

  /** Fetch one chunk and convert it. Resolves the intervals and the last day with data. */
  async function fetchChunk(client, prm, granularity, start, end) {
    await spendCall(prm);
    if (granularity === GRANULARITY.DAILY) {
      const intervals = dailyIntervals(
        await client.getDailyConsumption(prm, start, end),
        parisDate(now()),
      );
      return { intervals, lastDay: intervals.at(-1)?.date };
    }
    const intervals = loadCurveIntervals(
      await client.getLoadCurve(prm, start, end),
      now().getTime(),
    );
    const last = intervals.at(-1);
    return { intervals, lastDay: last ? parisDate(new Date(last.starts_at)) : undefined };
  }

  /**
   * Read one meter and publish its readings, whatever the schedule.
   * Resolves `{ published, lastDay, upToDate }`; throws a ConsoApiError or a
   * DeviceError.
   */
  async function syncMeter(prm, config) {
    if (!hasToken(config)) throw new ConsoApiError('config', 'No token configured');
    const { expiresAt } = decodeToken(config.token);
    if (expiresAt && expiresAt.getTime() < now().getTime()) {
      throw new ConsoApiError('expired', 'The token has expired');
    }
    if (!selectedPrms(config).includes(prm)) {
      throw new ConsoApiError('prm', `The token gives no access to the meter ${prm}`);
    }
    const { granularity } = config;
    const featureId = consumptionFeatureId(gladys, prm, granularity);
    const client = clientFactory(config);
    const today = parisDate(now());
    const historyDays =
      granularity === GRANULARITY.THIRTY_MINUTES
        ? Math.min(config.history_days, MAX_LOAD_CURVE_HISTORY_DAYS)
        : config.history_days;
    const oldest = addDays(today, -historyDays);
    const chunkDays = CHUNK_DAYS[granularity];
    let cursor = await store.getCursor(featureId);
    // Recent days first: from the cursor, or the last chunk on a first sync.
    let start = cursor ? addDays(cursor, -OVERLAP_DAYS) : addDays(today, -chunkDays);
    if (start < oldest) start = oldest;
    if (!cursor) await store.setHistoryStart(featureId, start);

    let published = 0;
    let calls = 0;
    const fetchAndPublish = async (from, to) => {
      if (calls > 0) await pause();
      calls += 1;
      const chunk = await fetchChunk(client, prm, granularity, from, to);
      if (chunk.intervals.length > 0) {
        await publish(featureId, chunk.intervals);
        published += chunk.intervals.length;
      }
      return chunk;
    };

    // 1. Up to yesterday (one call, unless the sync was off for a while).
    while (start < today) {
      const end = [addDays(start, chunkDays), today].sort()[0];
      const skippable = daysBetween(end, today) > SKIPPABLE_AGE_DAYS;
      let chunk;
      try {
        chunk = await fetchAndPublish(start, end);
      } catch (err) {
        if (!(err instanceof ConsoApiError && err.code === 'request' && skippable)) throw err;
        logger.info(`No readings for ${start} → ${end} (${err.message}), skipped`);
        chunk = { intervals: [], lastDay: undefined };
      }
      const reached = chunk.lastDay ?? (skippable ? addDays(end, -1) : undefined);
      if (reached && (!cursor || reached > cursor)) {
        cursor = reached;
        await store.setCursor(featureId, cursor);
      }
      start = end;
    }
    const upToDate = Boolean(cursor) && cursor >= addDays(today, -1);

    // 2. The history, one older chunk per run, while the budget allows it.
    let historyStart = await store.getHistoryStart(featureId);
    for (let i = 0; i < HISTORY_CHUNKS_PER_RUN && historyStart && historyStart > oldest; i += 1) {
      const from = [addDays(historyStart, -chunkDays), oldest].sort().at(-1);
      try {
        const chunk = await fetchAndPublish(from, historyStart);
        // Nothing at all: the meter or the contract is more recent, stop there.
        historyStart = chunk.intervals.length > 0 ? from : oldest;
      } catch (err) {
        if (err.code === 'budget') break; // tomorrow
        if (err.code !== 'request') throw err;
        logger.info(`No readings before ${historyStart} (${err.message}): history complete`);
        historyStart = oldest;
      }
      await store.setHistoryStart(featureId, historyStart);
    }

    logger.info(
      `Meter ${prm}: ${calls} call(s), ${published} readings published, synced up to ${
        cursor ?? 'nothing yet'
      }${historyStart && historyStart > oldest ? `, history back to ${historyStart}` : ''}`,
    );
    return {
      published,
      lastDay: cursor ?? null,
      upToDate,
      historyFrom: historyStart && historyStart > oldest ? historyStart : null,
    };
  }

  /** Run syncMeter and record the outcome for the schedule. */
  async function runAndRecord(prm, config, auto) {
    const startedAt = now();
    const today = parisDate(startedAt);
    const meter = await store.getMeter(prm);
    // A button pressed after today's successful sync: nothing new to ask for.
    if (!auto && meter.lastSuccessDay === today) {
      const featureId = consumptionFeatureId(gladys, prm, config.granularity);
      return {
        published: 0,
        lastDay: (await store.getCursor(featureId)) ?? null,
        upToDate: true,
        alreadyDone: true,
      };
    }
    if (auto) {
      const counters = await todayCounters(prm);
      await store.updateMeter(prm, { ...counters, runs: counters.runs + 1 });
    }
    try {
      const result = await syncMeter(prm, config);
      await store.updateMeter(prm, {
        lastAttemptAt: startedAt.getTime(),
        lastSuccessDay: result.upToDate ? today : undefined,
        retryAt: result.upToDate ? undefined : startedAt.getTime() + RETRY_DELAY_MS,
        lastError: undefined,
        paused: undefined,
      });
      return result;
    } catch (err) {
      const code = err.code ?? 'unknown';
      const patch = { lastAttemptAt: startedAt.getTime(), lastError: code };
      if (STOP_CODES.has(code)) {
        patch.paused = true;
        patch.retryAt = undefined;
      } else if (END_OF_DAY_CODES.has(code)) {
        patch.runs = MAX_AUTO_RUNS_PER_DAY;
        patch.retryAt = undefined;
      } else {
        patch.retryAt = startedAt.getTime() + RETRY_DELAY_MS;
      }
      await store.updateMeter(prm, patch);
      throw err;
    }
  }

  /**
   * Sync a meter unless a sync of it is already running (then join it).
   * `auto`: run by the schedule (counts as one of the runs of the day).
   */
  function syncNow(prm, config, { auto = false } = {}) {
    if (!running.has(prm)) {
      const promise = runAndRecord(prm, config, auto).finally(() => running.delete(prm));
      running.set(prm, promise);
    }
    return running.get(prm);
  }

  return {
    isDue,
    syncMeter,
    syncNow,
    spendCall,
    isRunning: (prm) => running.has(prm),
    /** Lift the stops and retry delays (the config changed: the error may be fixed). */
    async clearRetries() {
      const state = await store.load();
      for (const meter of Object.values(state.meters)) {
        delete meter.retryAt;
        delete meter.paused;
      }
      await store.save();
    },
  };
}
