import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTodaySummary } from '../src/today-summary.js';

test('today_summary: nothing recorded', () => {
  const s = formatTodaySummary('2026-12-03', {
    workouts: 0,
    sets: 0,
    volumeKg: 0,
    sessions: 0,
    cardioMinutes: 0,
  });
  assert.deepEqual(s, {
    date: '2026-12-03',
    headline: 'Nothing recorded today',
    items: [],
    empty: true,
    path: '/',
  });
});

test('today_summary: a workout and a cardio session', () => {
  const s = formatTodaySummary('2026-12-03', {
    workouts: 1,
    sets: 14,
    volumeKg: 4200,
    sessions: 2,
    cardioMinutes: 45,
  });
  assert.equal(s.headline, '1 workout, 14 sets · 2 cardio sessions');
  assert.deepEqual(s.items, [
    { label: 'Volume', value: '4,200 kg' },
    { label: 'Cardio', value: '45 min' },
  ]);
  assert.equal(s.empty, false);
});
