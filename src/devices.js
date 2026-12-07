// -----------------------------------------------------------------------------
// One "Linky" device per meter (PRM) of the token. It carries a single
// consumption feature that the integration feeds itself with dated readings
// (`publishEnergyConsumption`): Enedis serves yesterday's data, so a live
// index would squash a whole day into one half-hour.
//
// Daily OR half-hourly, never both: two consumption features of the same
// meter would be counted twice by the energy monitoring.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { decodeToken } from './consoApi.js';
import { GRANULARITY, hasToken } from './config.js';

export const DEVICE_TYPE = 'meter';
export const FEATURE_KEYS = {
  [GRANULARITY.DAILY]: 'daily_consumption',
  [GRANULARITY.THIRTY_MINUTES]: 'thirty_minutes_consumption',
};

export const idsOf = (gladys, prm) => gladys.externalIds(DEVICE_TYPE, prm);

/** External id of the consumption feature fed for this granularity. */
export const consumptionFeatureId = (gladys, prm, granularity) =>
  idsOf(gladys, prm).feature(FEATURE_KEYS[granularity]);

/** PRMs to expose: the one of the config, else every PRM of the token. */
export function selectedPrms(config) {
  if (!hasToken(config)) return [];
  const { prms } = decodeToken(config.token);
  if (config.prm) return prms.includes(config.prm) ? [config.prm] : [];
  return prms;
}

/** PRM of a device created from this integration, or null. */
export function prmOfDevice(gladys, device) {
  const prefix = idsOf(gladys, '').device; // ext:<selector>:meter:
  const id = device?.external_id ?? '';
  return id.startsWith(prefix) && /^\d{14}$/.test(id.slice(prefix.length))
    ? id.slice(prefix.length)
    : null;
}

function consumptionFeature(gladys, prm, granularity) {
  const daily = granularity === GRANULARITY.DAILY;
  return {
    name: daily ? 'Consommation quotidienne' : 'Consommation par demi-heure',
    external_id: consumptionFeatureId(gladys, prm, granularity),
    category: DEVICE_FEATURE_CATEGORIES.ENERGY_SENSOR,
    type: daily
      ? DEVICE_FEATURE_TYPES.ENERGY_SENSOR.DAILY_CONSUMPTION
      : DEVICE_FEATURE_TYPES.ENERGY_SENSOR.THIRTY_MINUTES_CONSUMPTION,
    unit: DEVICE_FEATURE_UNITS.KILOWATT_HOUR,
    min: 0,
    max: daily ? 1000 : 100,
    read_only: true,
    has_feedback: false,
    keep_history: true,
  };
}

export function buildDevice(gladys, prm, config) {
  return {
    name: `Linky ${prm}`,
    external_id: idsOf(gladys, prm).device,
    // Gladys polls once a minute; src/sync.js decides when Conso API is due
    // (once a day, in the morning, when Enedis has published yesterday).
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    features: [consumptionFeature(gladys, prm, config.granularity)],
    params: [{ name: 'PRM', value: prm }],
  };
}

/** Discovery payload: one device per selected PRM (none without a valid token). */
export function buildDiscoveredDevices(gladys, config) {
  let prms;
  try {
    prms = selectedPrms(config);
  } catch {
    prms = [];
  }
  return prms.map((prm) => buildDevice(gladys, prm, config));
}
