import { expect, test } from 'vitest';

import { deltaOf, periodBuckets, previousPeriod } from './period-buckets';

test('a week is seven day buckets and 12 weeks are 12 buckets', () => {
  const week = periodBuckets('2024-02-26', '2024-03-03', false);
  expect(week.map((b) => b.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  expect(week[0]).toMatchObject({ start: '2024-02-26', end: '2024-02-27' });
  expect(periodBuckets('2024-10-14', '2025-01-05', false)).toHaveLength(12);
});

test('a chosen range uses the range buckets', () => {
  expect(periodBuckets('2026-10-01', '2026-10-31', true)).toHaveLength(31);
});

test('the previous period has the same length and ends the day before', () => {
  expect(previousPeriod('2024-02-26', '2024-03-03')).toEqual({
    from: '2024-02-19',
    to: '2024-02-25',
  });
  expect(previousPeriod('2024-03-01', '2024-03-01')).toEqual({
    from: '2024-02-29',
    to: '2024-02-29',
  });
});

test('the change is a rounded percent with its direction, or nothing without a base', () => {
  expect(deltaOf(150, 100)).toEqual({
    text: '50% vs previous period',
    direction: 'up',
    tone: 'good',
  });
  expect(deltaOf(50, 100)).toEqual({
    text: '50% vs previous period',
    direction: 'down',
    tone: 'bad',
  });
  expect(deltaOf(100, 100)).toMatchObject({ direction: 'flat', tone: 'neutral' });
  expect(deltaOf(5, 0)).toBeNull();
});
