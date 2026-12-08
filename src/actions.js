// -----------------------------------------------------------------------------
// Buttons of the Configuration screen (manifest `actions`).
// -----------------------------------------------------------------------------

import { createConsoApiClient } from './consoApi.js';
import { hasToken } from './config.js';
import { prmOfDevice, selectedPrms } from './devices.js';
import { statusMessage, syncResultMessage, testResultMessage } from './messages.js';
import { dailyIntervals } from './readings.js';
import { addDays, parisDate } from './time.js';

// Under the action timeout of the manifest (30 s): past it, the sync goes on
// in the background and the message says so.
const WAIT_MS = 20_000;

/** Sync every created Linky device now, waiting a little for the result. */
async function syncCreatedDevices(gladys, { config, syncer }) {
  const devices = await gladys.getDevices();
  const prms = devices.map((device) => prmOfDevice(gladys, device)).filter(Boolean);
  const results = await Promise.all(
    prms.map(async (prm) => {
      const run = syncer.syncNow(prm, config).then(
        (result) => result,
        (error) => ({ error }),
      );
      const timeout = new Promise((resolve) =>
        setTimeout(() => resolve({ pending: true }), WAIT_MS).unref(),
      );
      return Promise.race([run, timeout]);
    }),
  );
  return syncResultMessage(results);
}

export const ACTIONS = {
  /** One call to Conso API: the token, the meters and the last reading. */
  async test_connection(gladys, { config, syncer, clientFactory = createConsoApiClient }) {
    if (!hasToken(config)) return statusMessage('config');
    let prms;
    try {
      prms = selectedPrms(config);
    } catch (err) {
      return statusMessage(err.code);
    }
    if (prms.length === 0) return statusMessage('prm');
    const today = parisDate();
    try {
      // The test is a real call: it spends from the daily budget too.
      if (syncer) await syncer.spendCall(prms[0]);
      const reading = await clientFactory({ token: config.token }).getDailyConsumption(
        prms[0],
        addDays(today, -7),
        today,
      );
      const last = dailyIntervals(reading, today).at(-1);
      await gladys.setConnectionStatus(true).catch(() => {});
      return testResultMessage({ prms, day: last?.date, kwh: last?.kwh });
    } catch (err) {
      return statusMessage(err.code);
    }
  },

  sync_now: syncCreatedDevices,

  /**
   * Forget the sync cursors, then download the history again: the most recent
   * days now, the older ones one chunk a day (see src/sync.js).
   */
  async resync_history(gladys, context) {
    await context.store.reset();
    return syncCreatedDevices(gladys, context);
  },
};
