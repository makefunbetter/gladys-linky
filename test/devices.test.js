import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { normalizeConfig } from '../src/config.js';
import { buildDiscoveredDevices, prmOfDevice } from '../src/devices.js';
import { OTHER_PRM, PRM, makeToken } from './helpers.js';

const token = makeToken({ sub: [PRM, OTHER_PRM] });

test('one device per PRM of the token, or only the configured one', () => {
  const gladys = createFakeGladys();
  assert.equal(buildDiscoveredDevices(gladys, normalizeConfig({ token })).length, 2);
  const one = buildDiscoveredDevices(gladys, normalizeConfig({ token, prm: '9876 5432 1098 76' }));
  assert.deepEqual(
    one.map((d) => d.name),
    [`Linky ${OTHER_PRM}`],
  );
  assert.deepEqual(
    buildDiscoveredDevices(gladys, normalizeConfig({ token, prm: '11111111111111' })),
    [],
  );
  assert.deepEqual(buildDiscoveredDevices(gladys, normalizeConfig({ token: 'garbage' })), []);
  assert.deepEqual(buildDiscoveredDevices(gladys, normalizeConfig()), []);
});

test('Gladys accepts the discovery payload, daily and half-hourly', async () => {
  for (const granularity of ['daily', 'thirty_minutes']) {
    const gladys = createFakeGladys();
    const devices = buildDiscoveredDevices(gladys, normalizeConfig({ token, granularity }));
    await gladys.publishDiscoveredDevices(devices);
    assert.equal(gladys.fake.discoveredDevices.length, 2);
    for (const device of devices) {
      assert.equal(device.features.length, 1, 'a single consumption feature: never counted twice');
      for (const feature of device.features) {
        for (const column of ['name', 'min', 'max', 'read_only', 'has_feedback']) {
          assert.notEqual(feature[column], undefined, `${feature.external_id}.${column}`);
        }
      }
    }
    const type = devices[0].features[0].type;
    assert.equal(
      type,
      granularity === 'daily'
        ? DEVICE_FEATURE_TYPES.ENERGY_SENSOR.DAILY_CONSUMPTION
        : DEVICE_FEATURE_TYPES.ENERGY_SENSOR.THIRTY_MINUTES_CONSUMPTION,
    );
  }
});

test('prmOfDevice reads the PRM back from the external id', () => {
  const gladys = createFakeGladys();
  const [device] = buildDiscoveredDevices(gladys, normalizeConfig({ token, prm: PRM }));
  assert.equal(prmOfDevice(gladys, device), PRM);
  assert.equal(prmOfDevice(gladys, { external_id: 'ext:other:meter:12345678901234' }), null);
});
