import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { ConsoApiError } from '../src/consoApi.js';
import { normalizeConfig } from '../src/config.js';
import { buildDiscoveredDevices, consumptionFeatureId } from '../src/devices.js';
import { createSyncer } from '../src/sync.js';
import { PRM, fakeClient, makeToken, tempStore } from './helpers.js';

// 10:00 in Paris on 2026-11-10: yesterday (Nov 9) should be published.
const NOW = new Date('2026-11-10T09:00:00Z');

async function setup({
  granularity = 'daily',
  history_days = 30,
  created = true,
  client,
  now = NOW,
} = {}) {
  const config = normalizeConfig({ token: makeToken(), granularity, history_days });
  const probe = createFakeGladys();
  const devices = created ? buildDiscoveredDevices(probe, config) : [];
  const gladys = createFakeGladys({ devices });
  const store = await tempStore();
  const syncer = createSyncer({
    gladys,
    store,
    clientFactory: () => client,
    now: () => now,
    pauseMs: 0,
  });
  return {
    gladys,
    store,
    syncer,
    config,
    featureId: consumptionFeatureId(gladys, PRM, granularity),
  };
}

test('first daily sync imports the history up to yesterday', async () => {
  const client = fakeClient({ lastDay: '2026-11-09', wh: () => 12_500 });
  const { gladys, syncer, config, featureId, store } = await setup({ client, history_days: 30 });
  const result = await syncer.syncNow(PRM, config);
  assert.deepEqual(result, { published: 30, lastDay: '2026-11-09', upToDate: true });
  assert.deepEqual(client.calls, [
    { type: 'daily', prm: PRM, start: '2026-10-11', end: '2026-11-10' },
  ]);
  const states = gladys.fake.energyConsumption[featureId];
  assert.equal(states.length, 30);
  assert.equal(states[0].kwh, 12.5);
  assert.equal(await store.getCursor(featureId), '2026-11-09');
  // Done for today.
  assert.equal(await syncer.isDue(PRM), false);
});

test('the next sync only asks for the last days', async () => {
  const client = fakeClient({ lastDay: '2026-11-09' });
  const { syncer, config, store, featureId } = await setup({ client });
  await store.setCursor(featureId, '2026-11-08');
  await syncer.syncNow(PRM, config);
  assert.deepEqual(client.calls, [
    { type: 'daily', prm: PRM, start: '2026-11-06', end: '2026-11-10' },
  ]);
});

test('a long history is fetched by chunks Enedis accepts', async () => {
  const client = fakeClient({ lastDay: '2026-11-09' });
  const { syncer, config } = await setup({ client, history_days: 800 });
  await syncer.syncNow(PRM, config);
  assert.equal(client.calls.length, 3); // 365 + 365 + 70 days
  assert.equal(client.calls.at(-1).end, '2026-11-10');
});

test('half-hourly readings go by 7-day chunks onto 30-minute slots', async () => {
  const client = fakeClient({ lastDay: '2026-11-09', watts: 1000 });
  const { gladys, syncer, config, featureId } = await setup({
    client,
    granularity: 'thirty_minutes',
    history_days: 14,
  });
  const result = await syncer.syncNow(PRM, config);
  assert.equal(client.calls.length, 2);
  assert.ok(client.calls.every((c) => c.type === 'curve'));
  assert.equal(result.published, 14 * 48);
  assert.equal(result.upToDate, true);
  assert.equal(gladys.fake.energyConsumption[featureId][0].kwh, 0.5);
});

test('yesterday not published yet: retry in 2 hours', async () => {
  const client = fakeClient({ lastDay: '2026-11-08' });
  const { syncer, config, store } = await setup({ client });
  const result = await syncer.syncNow(PRM, config);
  assert.equal(result.upToDate, false);
  const meter = await store.getMeter(PRM);
  assert.equal(meter.retryAt, NOW.getTime() + 2 * 3600 * 1000);
  assert.equal(await syncer.isDue(PRM), false);
});

test('schedule: nothing before 8 a.m. French time', async () => {
  const early = new Date('2026-11-10T06:30:00Z'); // 07:30 in Paris
  const { syncer } = await setup({ client: fakeClient({ lastDay: '2026-11-09' }), now: early });
  assert.equal(await syncer.isDue(PRM), false);
  const late = new Date('2026-11-10T08:59:00Z'); // 09:59 in Paris
  const { syncer: later } = await setup({
    client: fakeClient({ lastDay: '2026-11-09' }),
    now: late,
  });
  assert.equal(await later.isDue(PRM), true);
});

test('Enedis refusing an old chunk does not block the sync', async () => {
  const client = fakeClient({
    lastDay: '2026-11-09',
    fail: ({ end }) => (end < '2026-01-01' ? new ConsoApiError('request', 'no data', 400) : null),
  });
  const { syncer, config } = await setup({ client, history_days: 700 });
  const result = await syncer.syncNow(PRM, config);
  assert.equal(result.upToDate, true);
});

test('a refused token is reported and retried later', async () => {
  const client = fakeClient({ fail: () => new ConsoApiError('auth', 'refused', 401) });
  const { syncer, config, store } = await setup({ client });
  await assert.rejects(syncer.syncNow(PRM, config), (err) => err.code === 'auth');
  const meter = await store.getMeter(PRM);
  assert.equal(meter.lastError, 'auth');
  assert.equal(meter.retryAt, NOW.getTime() + 12 * 3600 * 1000);
  await syncer.clearRetries();
  assert.equal(await syncer.isDue(PRM), true);
});

test('a device not created in Gladys gives a device error', async () => {
  const { syncer, config } = await setup({
    client: fakeClient({ lastDay: '2026-11-09' }),
    created: false,
  });
  await assert.rejects(syncer.syncNow(PRM, config), (err) => err.code === 'device');
});

test('an expired token is caught before any call', async () => {
  const client = fakeClient({ lastDay: '2026-11-09' });
  const { syncer } = await setup({ client });
  const expired = normalizeConfig({ token: makeToken({ exp: NOW.getTime() / 1000 - 60 }) });
  await assert.rejects(syncer.syncNow(PRM, expired), (err) => err.code === 'expired');
  assert.equal(client.calls.length, 0);
});

test('two syncs of the same meter at once share one run', async () => {
  const client = fakeClient({ lastDay: '2026-11-09' });
  const { syncer, config } = await setup({ client });
  const [a, b] = await Promise.all([syncer.syncNow(PRM, config), syncer.syncNow(PRM, config)]);
  assert.equal(a, b);
  assert.equal(client.calls.length, 1);
});
