import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { ACTIONS } from '../src/actions.js';
import { ConsoApiError } from '../src/consoApi.js';
import { normalizeConfig } from '../src/config.js';
import { buildDiscoveredDevices } from '../src/devices.js';
import { createSyncer } from '../src/sync.js';
import { addDays, parisDate } from '../src/time.js';
import { PRM, fakeClient, makeToken, tempStore } from './helpers.js';

const config = normalizeConfig({ token: makeToken(), history_days: 10 });

test('test_connection shows the meters and the last reading', async () => {
  const gladys = createFakeGladys();
  const lastDay = addDays(parisDate(), -1);
  const client = fakeClient({ lastDay, wh: () => 8_250 });
  const message = await ACTIONS.test_connection(gladys, { config, clientFactory: () => client });
  assert.match(message.fr, new RegExp(`${PRM}.*${lastDay}.*8,25 kWh`));
  assert.match(message.en, /8\.25 kWh/);
});

test('test_connection explains a refused token or a missing one', async () => {
  const gladys = createFakeGladys();
  const client = fakeClient({ fail: () => new ConsoApiError('auth', 'refused', 401) });
  const refused = await ACTIONS.test_connection(gladys, { config, clientFactory: () => client });
  assert.match(refused.fr, /refusé le jeton/);
  const missing = await ACTIONS.test_connection(gladys, { config: normalizeConfig() });
  assert.match(missing.fr, /Collez votre jeton/);
});

test('sync_now syncs the created Linky devices', async () => {
  const devices = buildDiscoveredDevices(createFakeGladys(), config);
  const gladys = createFakeGladys({ devices });
  const client = fakeClient({ lastDay: addDays(parisDate(), -1) });
  const store = await tempStore();
  const syncer = createSyncer({ gladys, store, clientFactory: () => client, pauseMs: 0 });
  const message = await ACTIONS.sync_now(gladys, { config, store, syncer });
  assert.match(message.fr, /10 relevés/);

  // Import the history again: the cursors are forgotten, the 10 days come back.
  const again = await ACTIONS.resync_history(gladys, { config, store, syncer });
  assert.match(again.fr, /10 relevés/);
  assert.equal(client.calls.at(-1).start, addDays(parisDate(), -10));
});

test('sync_now without any created device says to add one', async () => {
  const gladys = createFakeGladys();
  const store = await tempStore();
  const syncer = createSyncer({ gladys, store, pauseMs: 0 });
  const message = await ACTIONS.sync_now(gladys, { config, store, syncer });
  assert.match(message.fr, /Découverte/);
});
