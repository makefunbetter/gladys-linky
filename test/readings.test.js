import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyIntervals, loadCurveIntervals } from '../src/readings.js';

test('daily readings become kWh per finished day', () => {
  const intervals = dailyIntervals(
    {
      unit: 'Wh',
      points: [
        { v: '9271', d: '2026-04-01' },
        { v: null, d: '2026-04-02' },
        { v: '14054', d: '2026-04-03' },
        { v: '500', d: '2026-04-04' }, // today: not over yet
      ],
    },
    '2026-04-04',
  );
  assert.deepEqual(intervals, [
    { date: '2026-04-01', kwh: 9.271 },
    { date: '2026-04-03', kwh: 14.054 },
  ]);
});

test('a 30-minute load curve point is the average power over the half-hour that ends at d', () => {
  const intervals = loadCurveIntervals(
    {
      unit: 'W',
      points: [
        { v: '110', d: '2026-04-01 00:30:00', p: 'PT30M' },
        { v: '408', d: '2026-04-01 01:00:00', p: 'PT30M' },
      ],
    },
    Date.parse('2026-04-02T00:00:00Z'),
  );
  // Paris is UTC+2 in April: 00:00-00:30 local is 22:00-22:30 UTC the day before.
  assert.deepEqual(intervals, [
    { starts_at: '2026-03-31T22:00:00.000Z', kwh: 0.055 },
    { starts_at: '2026-03-31T22:30:00.000Z', kwh: 0.204 },
  ]);
});

test('10-minute steps are summed and hourly steps split on the 30-minute grid', () => {
  const now = Date.parse('2026-02-01T00:00:00Z');
  const tenMinutes = loadCurveIntervals(
    {
      unit: 'W',
      points: [
        { v: '600', d: '2026-01-15 00:10:00', p: 'PT10M' },
        { v: '600', d: '2026-01-15 00:20:00', p: 'PT10M' },
        { v: '600', d: '2026-01-15 00:30:00', p: 'PT10M' },
        { v: '600', d: '2026-01-15 00:40:00', p: 'PT10M' }, // incomplete slot: dropped
      ],
    },
    now,
  );
  assert.deepEqual(tenMinutes, [{ starts_at: '2026-01-14T23:00:00.000Z', kwh: 0.3 }]);

  const hourly = loadCurveIntervals(
    { unit: 'W', points: [{ v: '1000', d: '2026-01-15 01:00:00', p: 'PT60M' }] },
    now,
  );
  assert.deepEqual(hourly, [
    { starts_at: '2026-01-14T23:00:00.000Z', kwh: 0.5 },
    { starts_at: '2026-01-14T23:30:00.000Z', kwh: 0.5 },
  ]);
});

test('the repeated autumn hour gives two distinct slots', () => {
  // On 2026-10-25 the clocks go back from 03:00 to 02:00: the local end times
  // 02:00 and 02:30 come twice, an hour apart.
  const points = ['02:00:00', '02:30:00', '02:00:00', '02:30:00', '03:00:00'].map((time) => ({
    v: '1000',
    d: `2026-10-25 ${time}`,
    p: 'PT30M',
  }));
  const intervals = loadCurveIntervals({ unit: 'W', points }, Date.parse('2026-11-01T00:00:00Z'));
  assert.deepEqual(
    intervals.map((i) => i.starts_at),
    [
      '2026-10-24T23:30:00.000Z',
      '2026-10-25T00:00:00.000Z',
      '2026-10-25T00:30:00.000Z',
      '2026-10-25T01:00:00.000Z',
      '2026-10-25T01:30:00.000Z',
    ],
  );
});

test('slots that are not over yet are not published', () => {
  const intervals = loadCurveIntervals(
    { unit: 'W', points: [{ v: '100', d: '2026-01-15 12:00:00', p: 'PT30M' }] },
    Date.parse('2026-01-15T10:45:00Z'),
  );
  assert.deepEqual(intervals, []);
});
