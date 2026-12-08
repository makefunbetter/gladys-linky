// -----------------------------------------------------------------------------
// Client of Conso API (https://conso.boris.sh), the free gateway to the
// Enedis "Metering Data" API: Enedis only opens its API to approved
// companies, Conso API holds that approval and lets a private person read
// their own Linky with a personal token.
//
// Dates: `dateDebut` included, `dateFin` excluded, both `YYYY-MM-DD`.
// -----------------------------------------------------------------------------

export const API_HOST = 'https://conso.boris.sh';
export const USER_AGENT = 'gladys-linky (Gladys Assistant integration)';

export const DATA_TYPES = {
  DAILY: 'consommation_quotidienne',
  LOAD_CURVE: 'courbe_de_charge_consommation',
};

/** Error of a Conso API call; `code` drives the message shown to the user. */
export class ConsoApiError extends Error {
  /**
   * @param {'config'|'auth'|'blocked'|'rate'|'budget'|'request'|'server'|'network'|'format'} code
   * @param {string} message
   * @param {number} [status]
   */
  constructor(code, message, status) {
    super(message);
    this.name = 'ConsoApiError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Read the PRMs (14-digit meter ids, also called PDL) a token gives access to,
 * and its expiry. The token is a JWT whose `sub` lists the PRMs. Nothing is
 * verified here: Conso API does that on every call.
 * @param {string} token
 * @returns {{ prms: string[], expiresAt: Date | null }}
 */
export function decodeToken(token) {
  const payload = typeof token === 'string' ? token.trim().split('.')[1] : undefined;
  let decoded;
  try {
    decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw new ConsoApiError('config', 'The token is not a valid Conso API token');
  }
  const sub = Array.isArray(decoded?.sub) ? decoded.sub : [decoded?.sub];
  const prms = sub.filter((prm) => typeof prm === 'string' && /^\d{14}$/.test(prm));
  if (prms.length === 0) {
    throw new ConsoApiError('config', 'The token gives access to no meter');
  }
  const expiresAt = Number.isFinite(decoded.exp) ? new Date(decoded.exp * 1000) : null;
  return { prms, expiresAt };
}

/**
 * @param {{ token: string, fetchImpl?: typeof fetch, timeoutMs?: number }} options
 */
export function createConsoApiClient({ token, fetchImpl = globalThis.fetch, timeoutMs = 60_000 }) {
  async function call(type, prm, start, end) {
    const params = new URLSearchParams({ pointId: prm, dateDebut: start, dateFin: end });
    let response;
    try {
      response = await fetchImpl(`${API_HOST}/api/${type}?${params}`, {
        headers: {
          Authorization: `Bearer ${token.trim()}`,
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new ConsoApiError('network', `Conso API unreachable (${err.name})`);
    }
    let body;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    if (response.status === 401) {
      throw new ConsoApiError('auth', 'Conso API refused the token', response.status);
    }
    // 403 "Sorry, you have been blocked": Conso API blocked the IP address of
    // this Gladys for too many requests (https://conso.boris.sh/blocage-ip).
    // A new token does not help; any further call can make it last longer.
    if (response.status === 403) {
      throw new ConsoApiError('blocked', 'Conso API blocked this IP address', response.status);
    }
    if (response.status === 429) {
      throw new ConsoApiError('rate', 'Conso API rate limit reached', response.status);
    }
    if (response.status >= 400 && response.status < 500) {
      const detail = body?.error?.error_description ?? body?.message ?? '';
      throw new ConsoApiError(
        'request',
        `Conso API rejected the request: ${detail}`,
        response.status,
      );
    }
    if (!response.ok) {
      throw new ConsoApiError('server', `Conso API error ${response.status}`, response.status);
    }
    const grandeur = body?.grandeur?.[0];
    if (!grandeur || !Array.isArray(grandeur.points)) {
      // No `grandeur` at all: Enedis has no reading for the period yet.
      if (body && !body.grandeur) return { unit: null, points: [] };
      throw new ConsoApiError('format', 'Conso API answered in an unexpected format');
    }
    return { unit: grandeur.unite, points: grandeur.points };
  }

  return {
    /** Daily consumption: points `{ v: Wh, d: 'YYYY-MM-DD' }`. */
    getDailyConsumption: (prm, start, end) => call(DATA_TYPES.DAILY, prm, start, end),
    /** Load curve: points `{ v: W average, d: local end 'YYYY-MM-DD HH:mm:ss', p: 'PT30M' }`. */
    getLoadCurve: (prm, start, end) => call(DATA_TYPES.LOAD_CURVE, prm, start, end),
  };
}
