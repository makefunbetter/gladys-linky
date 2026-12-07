// -----------------------------------------------------------------------------
// Integration configuration (the `config_schema` of the manifest), with the
// defaults and the types forced, so the rest of the code never deals with
// `undefined` or with numbers arriving as strings.
// -----------------------------------------------------------------------------

export const GRANULARITY = { DAILY: 'daily', THIRTY_MINUTES: 'thirty_minutes' };

// MUST stay consistent with the `default` values of the manifest.
export const DEFAULT_CONFIG = {
  token: '',
  prm: '',
  granularity: GRANULARITY.DAILY,
  history_days: 365,
};

export const MAX_HISTORY_DAYS = 1095; // Enedis keeps 3 years of daily readings
export const MAX_LOAD_CURVE_HISTORY_DAYS = 730; // and 2 years of load curve

/** @param {Record<string, unknown>} raw */
export function normalizeConfig(raw = {}) {
  const historyDays = Math.round(Number(raw.history_days ?? DEFAULT_CONFIG.history_days));
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    token: typeof raw.token === 'string' ? raw.token.trim() : '',
    prm: typeof raw.prm === 'string' ? raw.prm.replace(/\s/g, '') : '',
    granularity: Object.values(GRANULARITY).includes(raw.granularity)
      ? raw.granularity
      : DEFAULT_CONFIG.granularity,
    history_days: Number.isFinite(historyDays)
      ? Math.min(Math.max(historyDays, 1), MAX_HISTORY_DAYS)
      : DEFAULT_CONFIG.history_days,
  };
}

export const hasToken = (config) => config.token.length > 0;
