// -----------------------------------------------------------------------------
// Sync of the Linky readings into Gladys.
//
// When: once a day, from 8 a.m. (French time) at a minute drawn per instance.
// Enedis publishes yesterday's readings around 8 a.m.; while they are not
// there yet, the sync retries every 2 hours. Conso API is a free service shared
// by everyone (5 requests/s and 10,000 requests/hour for all its users): the
// integration never calls it more than that.
//
// What: from the last synced day (minus a small overlap, Enedis sometimes
// corrects a reading) up to yesterday. The first sync downloads the history
// chosen in the config, by chunks (365 days of daily readings, 7 days of load
// curve per call: the Enedis limits). Gladys upserts by instant, so sending a
// day twice never duplicates it.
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
const OVERLAP_DAYS = 2;
const CHUNK_DAYS = { [GRANULARITY.DAILY]: 365, [GRANULARITY.THIRTY_MINUTES]: 7 };
const PUBLISH_BATCH = 2000;
// A chunk older than this that Enedis refuses or leaves empty is skipped
// (before the meter was installed, before the contract...), a recent one is not.
const SKIPPABLE_AGE_DAYS = 7;
const RETRY_DELAY_MS = {
  missing: 2 * HOUR_MS, // yesterday not published yet
  auth: 12 * HOUR_MS,
  device: HOUR_MS,
  default: HOUR_MS,
};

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
    const meter = await store.getMeter(prm);
    if (meter.lastSuccessDay === parisDate(date)) return false;
    if (meter.retryAt && date.getTime() < meter.retryAt) return false;
    const { minute } = await store.load();
    const { hour, minute: currentMinute } = parisClock(date);
    return hour > FIRST_HOUR || (hour === FIRST_HOUR && currentMinute >= minute);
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
    let cursor = await store.getCursor(featureId);
    let start = cursor ? addDays(cursor, -OVERLAP_DAYS) : oldest;
    if (start < oldest) start = oldest;

    let published = 0;
    let first = true;
    while (start < today) {
      const end = [addDays(start, CHUNK_DAYS[granularity]), today].sort()[0];
      const skippable = daysBetween(end, today) > SKIPPABLE_AGE_DAYS;
      if (!first) await pause();
      first = false;
      let chunk;
      try {
        chunk = await fetchChunk(client, prm, granularity, start, end);
      } catch (err) {
        if (!(err instanceof ConsoApiError && err.code === 'request' && skippable)) throw err;
        logger.info(`No readings for ${start} → ${end} (${err.message}), skipped`);
        chunk = { intervals: [], lastDay: undefined };
      }
      if (chunk.intervals.length > 0) {
        await publish(featureId, chunk.intervals);
        published += chunk.intervals.length;
      }
      const reached = chunk.lastDay ?? (skippable ? addDays(end, -1) : undefined);
      if (reached && (!cursor || reached > cursor)) {
        cursor = reached;
        await store.setCursor(featureId, cursor);
      }
      start = end;
    }
    const upToDate = Boolean(cursor) && cursor >= addDays(today, -1);
    logger.info(
      `Meter ${prm}: ${published} readings published, synced up to ${cursor ?? 'nothing yet'}`,
    );
    return { published, lastDay: cursor ?? null, upToDate };
  }

  /** Run syncMeter and record the outcome for the schedule. */
  async function runAndRecord(prm, config) {
    const startedAt = now();
    try {
      const result = await syncMeter(prm, config);
      await store.updateMeter(prm, {
        lastAttemptAt: startedAt.getTime(),
        lastSuccessDay: result.upToDate ? parisDate(startedAt) : undefined,
        retryAt: result.upToDate ? undefined : startedAt.getTime() + RETRY_DELAY_MS.missing,
        lastError: undefined,
      });
      return result;
    } catch (err) {
      const delay = RETRY_DELAY_MS[err.code] ?? RETRY_DELAY_MS.default;
      await store.updateMeter(prm, {
        lastAttemptAt: startedAt.getTime(),
        retryAt: startedAt.getTime() + delay,
        lastError: err.code ?? 'unknown',
      });
      throw err;
    }
  }

  /** Sync a meter unless a sync of it is already running (then join it). */
  function syncNow(prm, config) {
    if (!running.has(prm)) {
      const promise = runAndRecord(prm, config).finally(() => running.delete(prm));
      running.set(prm, promise);
    }
    return running.get(prm);
  }

  return {
    isDue,
    syncMeter,
    syncNow,
    isRunning: (prm) => running.has(prm),
    /** Forget the retry delays (the config changed: the error may be fixed). */
    async clearRetries() {
      const state = await store.load();
      for (const meter of Object.values(state.meters)) delete meter.retryAt;
      await store.save();
    },
  };
}
