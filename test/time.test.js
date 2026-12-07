import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, daysBetween, parisClock, parisDate, parisLocalToInstants } from '../src/time.js';

test('parisDate uses the French calendar day', () => {
  // 23:30 UTC on Jan 1st is already Jan 2nd in Paris (UTC+1).
  assert.equal(parisDate(new Date('2026-01-01T23:30:00Z')), '2026-01-02');
  assert.deepEqual(parisClock(new Date('2026-07-01T06:15:00Z')), { hour: 8, minute: 15 });
});

test('calendar arithmetic', () => {
  assert.equal(addDays('2026-02-27', 2), '2026-03-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(daysBetween('2026-01-01', '2026-03-01'), 59);
});

test('local French time to instants, across the daylight-saving changes', () => {
  assert.deepEqual(parisLocalToInstants('2026-01-15 12:00:00'), [
    Date.parse('2026-01-15T11:00:00Z'),
  ]);
  assert.deepEqual(parisLocalToInstants('2026-07-15 12:00:00'), [
    Date.parse('2026-07-15T10:00:00Z'),
  ]);
  // Spring: 02:30 does not exist on 2026-03-29.
  assert.deepEqual(parisLocalToInstants('2026-03-29 02:30:00'), []);
  // Autumn: 02:30 happens twice on 2026-10-25.
  assert.deepEqual(parisLocalToInstants('2026-10-25 02:30:00'), [
    Date.parse('2026-10-25T00:30:00Z'),
    Date.parse('2026-10-25T01:30:00Z'),
  ]);
});
