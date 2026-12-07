// -----------------------------------------------------------------------------
// Entry point of the Linky integration: SDK wiring only, the logic lives in
// src/. Handlers are registered BEFORE connect().
//
// The Gladys supervisor provides GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN
// and GLADYS_INTEGRATION_SELECTOR: `new GladysIntegration()` reads them.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { ACTIONS } from './src/actions.js';
import { hasToken, normalizeConfig } from './src/config.js';
import { decodeToken } from './src/consoApi.js';
import { buildDiscoveredDevices, prmOfDevice } from './src/devices.js';
import { statusMessage } from './src/messages.js';
import { createStateStore } from './src/stateStore.js';
import { createSyncer } from './src/sync.js';

const gladys = new GladysIntegration();
const store = createStateStore();
const syncer = createSyncer({ gladys, store });

let config = normalizeConfig();

async function publishDevices() {
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, config));
}

/** Status shown in the Configuration screen, from the config alone (no call). */
async function reportConfigStatus() {
  if (!hasToken(config)) {
    await gladys.setConnectionStatus(false, statusMessage('config'));
    return;
  }
  try {
    const { expiresAt } = decodeToken(config.token);
    if (expiresAt && expiresAt.getTime() < Date.now()) {
      await gladys.setConnectionStatus(false, statusMessage('expired'));
    }
  } catch (err) {
    await gladys.setConnectionStatus(false, statusMessage(err.code));
  }
}

// --- Discovery ---------------------------------------------------------------
gladys.onScanRequest(async () => {
  await publishDevices();
});

// --- Polling: Gladys polls each created Linky once a minute ------------------
// The read itself is due once a day (src/sync.js) and can take minutes on the
// first sync (history download): it runs in the background, never in the poll.
gladys.onPoll(async (device) => {
  const prm = prmOfDevice(gladys, device);
  if (!prm || !hasToken(config) || syncer.isRunning(prm)) return;
  if (!(await syncer.isDue(prm))) return;
  syncer
    .syncNow(prm, config)
    .then(() => gladys.setConnectionStatus(true))
    .catch(async (err) => {
      // The code only: never the token nor a response body.
      logger.warn(`Sync of ${prm} failed: ${err.code ?? err.message}`);
      await gladys.setConnectionStatus(false, statusMessage(err.code)).catch(() => {});
    });
});

gladys.onSetValue(async (device) => {
  throw new Error(`${device.external_id} is read-only`);
});

// --- Configuration screen buttons --------------------------------------------
for (const [key, handler] of Object.entries(ACTIONS)) {
  gladys.onAction(key, () => handler(gladys, { config, store, syncer }));
}

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('Configuration updated');
  config = normalizeConfig(newConfig);
  await syncer.clearRetries();
  await publishDevices();
  await reportConfigStatus();
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    config = normalizeConfig(await gladys.getConfig());
    await publishDevices();
    await reportConfigStatus();
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
      })
      .catch(() => {});
  }
});

gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

logger.info('Starting the Linky integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
