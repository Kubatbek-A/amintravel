import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_FUNNEL,
  ANALYTICS_MAX_DAYS,
  AnalyticsItemsQuerySchema,
  AnalyticsQuerySchema,
  analyticsRange,
} from './analytics.js';
import { DEAL_STAGES } from './deals.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

describe('the period of «Аналитика»', () => {
  it('is the week from its Monday to today, against the same days a week before', () => {
    // 2026-12-16 is a Wednesday.
    expect(analyticsRange('week', '2026-12-16')).toEqual({
      from: '2026-12-14',
      to: '2026-12-16',
      compareFrom: '2026-12-07',
      compareTo: '2026-12-09',
    });
    // A Monday: one day against one day; a Sunday: the whole week.
    expect(analyticsRange('week', '2026-12-14')).toMatchObject({
      from: '2026-12-14',
      compareFrom: '2026-12-07',
      compareTo: '2026-12-07',
    });
    expect(analyticsRange('week', '2026-12-20')).toMatchObject({
      from: '2026-12-14',
      to: '2026-12-20',
    });
  });

  it('is the month from its first day to today, against the same days of the month before', () => {
    expect(analyticsRange('month', '2026-12-15')).toEqual({
      from: '2026-12-01',
      to: '2026-12-15',
      compareFrom: '2026-11-01',
      compareTo: '2026-11-15',
    });
    // The 31st against a month of 30 days, of February, of January of the year before.
    expect(analyticsRange('month', '2026-12-31')).toMatchObject({ compareTo: '2026-11-30' });
    expect(analyticsRange('month', '2027-03-31')).toMatchObject({
      compareFrom: '2027-02-01',
      compareTo: '2027-02-28',
    });
    expect(analyticsRange('month', '2027-01-10')).toMatchObject({
      from: '2027-01-01',
      compareFrom: '2026-12-01',
      compareTo: '2026-12-10',
    });
  });

  it('is the quarter from its first day to today, against the quarter before', () => {
    expect(analyticsRange('quarter', '2026-12-15')).toEqual({
      from: '2026-10-01',
      to: '2026-12-15',
      compareFrom: '2026-07-01',
      compareTo: '2026-09-15',
    });
    expect(analyticsRange('quarter', '2027-02-10')).toMatchObject({
      from: '2027-01-01',
      compareFrom: '2026-10-01',
      compareTo: '2026-11-10',
    });
    expect(analyticsRange('quarter', '2026-05-31')).toMatchObject({ compareTo: '2026-02-28' });
  });

  it('is the chosen days against as many days just before them', () => {
    expect(
      analyticsRange('custom', '2026-12-15', { from: '2026-12-01', to: '2026-12-10' }),
    ).toEqual({
      from: '2026-12-01',
      to: '2026-12-10',
      compareFrom: '2026-11-21',
      compareTo: '2026-11-30',
    });
    // Swapped dates are put in order; one day against the day before.
    expect(
      analyticsRange('custom', '2026-12-15', { from: '2026-12-10', to: '2026-12-01' }),
    ).toMatchObject({ from: '2026-12-01', to: '2026-12-10' });
    expect(
      analyticsRange('custom', '2026-12-15', { from: '2026-12-05', to: '2026-12-05' }),
    ).toMatchObject({ compareFrom: '2026-12-04', compareTo: '2026-12-04' });
    // Without chosen days — the month.
    expect(analyticsRange('custom', '2026-12-15')).toEqual(analyticsRange('month', '2026-12-15'));
  });
});

describe('the requests of «Аналитика»', () => {
  const range = {
    from: '2026-12-01',
    to: '2026-12-15',
    compareFrom: '2026-11-01',
    compareTo: '2026-11-15',
  };

  it('takes two periods of days in order, at most ANALYTICS_MAX_DAYS each', () => {
    expect(AnalyticsQuerySchema.parse(range)).toEqual(range);
    expect(AnalyticsQuerySchema.safeParse({ ...range, from: '2026-12-16' }).success).toBe(false);
    expect(
      AnalyticsQuerySchema.safeParse({
        ...range,
        compareFrom: '2026-11-16',
        compareTo: '2026-11-15',
      }).success,
    ).toBe(false);
    expect(AnalyticsQuerySchema.safeParse({ ...range, from: '2025-12-01' }).success).toBe(false);
    expect(ANALYTICS_MAX_DAYS).toBe(366);
    expect(AnalyticsQuerySchema.safeParse({ ...range, to: '2026-12-32' }).success).toBe(false);
  });

  it('has the funnel of the stages from the request to the payment', () => {
    expect(ANALYTICS_FUNNEL).toEqual(DEAL_STAGES.slice(0, 7));
  });

  it('asks the list of a number with its value where the number has one', () => {
    const items = { from: '2026-12-01', to: '2026-12-15' };
    expect(AnalyticsItemsQuerySchema.parse({ ...items, metric: 'paid' })).toEqual({
      ...items,
      metric: 'paid',
    });
    expect(AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'stage' }).success).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'stage', value: 'lead' }).success,
    ).toBe(true);
    // Only the stages of the funnel, the reasons a manager gives, a manager or nobody, a month.
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'stage', value: 'returned' }).success,
    ).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'lost', value: 'merged' }).success,
    ).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'manager_paid', value: ID }).success,
    ).toBe(true);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'manager_paid', value: 'none' })
        .success,
    ).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'waiting', value: 'none' }).success,
    ).toBe(true);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'month', value: '2027-01' }).success,
    ).toBe(true);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'month', value: '2027-1' }).success,
    ).toBe(false);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'destination', value: 'Турция' })
        .success,
    ).toBe(true);
    expect(
      AnalyticsItemsQuerySchema.safeParse({ ...items, metric: 'paid', value: 'x' }).success,
    ).toBe(false);
  });
});
