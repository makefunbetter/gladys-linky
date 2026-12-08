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
  assert.deepEqual(result, {
    published: 30,
    lastDay: '2026-11-09',
    upToDate: true,
    historyFrom: null,
  });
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

test('a long history comes back one chunk a day, most recent first', async () => {
  const client = fakeClient({ lastDay: '2026-11-09' });
  const { syncer, config } = await setup({ client, history_days: 800 });
  const day1 = await syncer.syncNow(PRM, config, { auto: true });
  // Yesterday first, then one older chunk: 2 calls, never a burst.
  assert.deepEqual(
    client.calls.map((c) => [c.start, c.end]),
    [
      ['2025-11-10', '2026-11-10'],
      ['2024-11-10', '2025-11-10'],
    ],
  );
  assert.equal(day1.upToDate, true);
  assert.equal(day1.historyFrom, '2024-11-10');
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

test('yesterday not published yet: one retry 5 hours later, then tomorrow', async () => {
  const client = fakeClient({ lastDay: '2026-11-08' });
  const { syncer, config, store } = await setup({ client });
  const result = await syncer.syncNow(PRM, config, { auto: true });
  assert.equal(result.upToDate, false);
  const meter = await store.getMeter(PRM);
  assert.equal(meter.retryAt, NOW.getTime() + 5 * 3600 * 1000);
  assert.equal(await syncer.isDue(PRM), false);
  // Second automatic run of the day: still missing, no third one today.
  await store.updateMeter(PRM, { retryAt: undefined });
  assert.equal(await syncer.isDue(PRM), true);
  await syncer.syncNow(PRM, config, { auto: true });
  await store.updateMeter(PRM, { retryAt: undefined });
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

for (const [status, code] of [
  [401, 'auth'],
  [403, 'blocked'],
]) {
  test(`a ${status} stops every automatic call until the config is saved`, async () => {
    const client = fakeClient({ fail: () => new ConsoApiError(code, 'refused', status) });
    const { syncer, config, store } = await setup({ client });
    await assert.rejects(syncer.syncNow(PRM, config, { auto: true }), (err) => err.code === code);
    const meter = await store.getMeter(PRM);
    assert.equal(meter.lastError, code);
    assert.equal(meter.paused, true);
    assert.equal(await syncer.isDue(PRM), false);
    assert.equal(client.calls.length, 1);
    await syncer.clearRetries();
    assert.equal(await syncer.isDue(PRM), true);
  });
}

test('never more than 3 calls a day per meter, resets and buttons included', async () => {
  const client = fakeClient({ lastDay: '2026-11-08' }); // yesterday missing
  const { syncer, config, store } = await setup({ client, history_days: 1000 });
  await syncer.syncNow(PRM, config); // 2 calls (recent + 1 history chunk)
  await store.reset(); // "resync history": the counters stay
  await syncer.syncNow(PRM, config); // 1 call left
  await assert.rejects(syncer.syncNow(PRM, config), (err) => err.code === 'budget');
  assert.equal(client.calls.length, 3);
  await assert.rejects(syncer.spendCall(PRM), (err) => err.code === 'budget');
  // Next day, the budget is back.
  const tomorrow = createSyncer({
    gladys: createFakeGladys(),
    store,
    clientFactory: () => client,
    now: () => new Date(NOW.getTime() + 24 * 3600 * 1000),
    pauseMs: 0,
  });
  await tomorrow.spendCall(PRM);
});

test('a button pressed after a successful sync of the day calls nothing', async () => {
  const client = fakeClient({ lastDay: '2026-11-09' });
  const { syncer, config } = await setup({ client });
  await syncer.syncNow(PRM, config, { auto: true });
  const again = await syncer.syncNow(PRM, config);
  assert.equal(again.alreadyDone, true);
  assert.equal(client.calls.length, 1);
});

test('an existing installation does not download its history again', async () => {
  const client = fakeClient({ lastDay: '2026-11-09' });
  const { syncer, config, store, featureId } = await setup({ client, history_days: 365 });
  await store.setCursor(featureId, '2026-11-07');
  const result = await syncer.syncNow(PRM, config, { auto: true });
  assert.equal(client.calls.length, 1);
  assert.equal(result.historyFrom, null);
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
