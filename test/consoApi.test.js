import { test } from 'node:test';
import assert from 'node:assert/strict';
import { API_HOST, ConsoApiError, createConsoApiClient, decodeToken } from '../src/consoApi.js';
import { OTHER_PRM, PRM, makeToken } from './helpers.js';

test('decodeToken reads the PRMs and the expiry', () => {
  const { prms, expiresAt } = decodeToken(makeToken({ sub: [PRM, OTHER_PRM], exp: 1_900_000_000 }));
  assert.deepEqual(prms, [PRM, OTHER_PRM]);
  assert.equal(expiresAt.getTime(), 1_900_000_000_000);
});

test('decodeToken refuses garbage', () => {
  assert.throws(
    () => decodeToken('not-a-token'),
    (err) => err instanceof ConsoApiError && err.code === 'config',
  );
  assert.throws(
    () => decodeToken(makeToken({ sub: [] })),
    (err) => err.code === 'config',
  );
});

function fakeFetch(status, body) {
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push({ url, init });
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  };
  return { fetchImpl, requests };
}

test('the client calls Conso API with the token and the dates', async () => {
  const body = { grandeur: [{ unite: 'Wh', points: [{ v: '9271', d: '2026-04-01' }] }] };
  const { fetchImpl, requests } = fakeFetch(200, body);
  const client = createConsoApiClient({ token: 'abc.def.ghi', fetchImpl });
  const result = await client.getDailyConsumption(PRM, '2026-04-01', '2026-04-02');
  assert.deepEqual(result, { unit: 'Wh', points: [{ v: '9271', d: '2026-04-01' }] });
  const url = new URL(requests[0].url);
  assert.equal(url.origin, API_HOST);
  assert.equal(url.pathname, '/api/consommation_quotidienne');
  assert.equal(url.searchParams.get('pointId'), PRM);
  assert.equal(url.searchParams.get('dateDebut'), '2026-04-01');
  assert.equal(url.searchParams.get('dateFin'), '2026-04-02');
  assert.equal(requests[0].init.headers.Authorization, 'Bearer abc.def.ghi');
});

test('the client maps the HTTP errors to codes', async () => {
  for (const [status, code] of [
    [401, 'auth'],
    [400, 'request'],
    [403, 'blocked'],
    [429, 'rate'],
    [500, 'server'],
  ]) {
    const client = createConsoApiClient({
      token: 't',
      fetchImpl: fakeFetch(status, { message: 'x' }).fetchImpl,
    });
    await assert.rejects(
      client.getLoadCurve(PRM, '2026-04-01', '2026-04-02'),
      (err) => err.code === code,
    );
  }
  const offline = createConsoApiClient({
    token: 't',
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
  });
  await assert.rejects(
    offline.getLoadCurve(PRM, '2026-04-01', '2026-04-02'),
    (err) => err.code === 'network',
  );
});
