import { describe, expect, it } from 'vitest';
import {
  DEAL_ALL_STAGES,
  DEAL_FILTER_DAYS_MAX,
  DEAL_FILTER_NAME_MAX,
  DEAL_SORTS,
  DealCountsQuerySchema,
  DealFilterCreateSchema,
  DealsCursorSchema,
  DealsQuerySchema,
  DEALS_SEARCH_MAX,
  SavedDealFilterSchema,
} from './deals.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

describe('the reading of the deals', () => {
  it('opens on the open deals by the last move', () => {
    expect(DealsQuerySchema.parse({})).toEqual({ view: 'open', sort: 'moved' });
  });

  it('takes one stage or several, and only the known ones', () => {
    expect(DealsQuerySchema.parse({ stages: 'lead' }).stages).toEqual(['lead']);
    expect(DealsQuerySchema.parse({ stages: ['lead', 'lost'] }).stages).toEqual(['lead', 'lost']);
    expect(DealsQuerySchema.safeParse({ stages: 'won' }).success).toBe(false);
    expect(DealsQuerySchema.safeParse({ stages: [] }).success).toBe(false);
    expect(DEAL_ALL_STAGES).toContain('lost');
  });

  it('reads who holds a deal: me, nobody, either, or an id in lower case', () => {
    expect(DealsQuerySchema.parse({}).assignee).toBeUndefined();
    expect(DealsQuerySchema.parse({ assignee: 'mine_or_none' }).assignee).toBe('mine_or_none');
    expect(DealsQuerySchema.parse({ assignee: 'me' }).assignee).toBe('me');
    expect(DealsQuerySchema.parse({ assignee: 'none' }).assignee).toBe('none');
    expect(DealsQuerySchema.parse({ assignee: ID.toUpperCase() }).assignee).toBe(ID);
    expect(DealsQuerySchema.safeParse({ assignee: 'someone' }).success).toBe(false);
  });

  it('takes a month of a real year', () => {
    expect(DealsQuerySchema.parse({ tripMonth: '2027-03' }).tripMonth).toBe('2027-03');
    for (const wrong of ['2027-13', '2027-00', '0000-01', '2027-3', '2027']) {
      expect(DealsQuerySchema.safeParse({ tripMonth: wrong }).success).toBe(false);
    }
  });

  it('reads the days from the address and bounds them', () => {
    expect(DealsQuerySchema.parse({ minSilentDays: '3' }).minSilentDays).toBe(3);
    expect(DealsQuerySchema.parse({ minIdleDays: 0 }).minIdleDays).toBe(0);
    for (const wrong of ['-1', '1.5', 'x', String(DEAL_FILTER_DAYS_MAX + 1)]) {
      expect(DealsQuerySchema.safeParse({ minSilentDays: wrong }).success).toBe(false);
      expect(DealsQuerySchema.safeParse({ minIdleDays: wrong }).success).toBe(false);
    }
  });

  it('trims what a manager typed, lowers a tag, and refuses NUL and what is too long', () => {
    expect(DealsQuerySchema.parse({ q: '  Айгуль ', tag: ' VIP ' })).toMatchObject({
      q: 'Айгуль',
      tag: 'vip',
    });
    for (const field of ['q', 'destination', 'tag'] as const) {
      expect(DealsQuerySchema.safeParse({ [field]: '   ' }).success).toBe(false);
      expect(DealsQuerySchema.safeParse({ [field]: 'a\0b' }).success).toBe(false);
    }
    expect(DealsQuerySchema.safeParse({ q: 'x'.repeat(DEALS_SEARCH_MAX) }).success).toBe(true);
    expect(DealsQuerySchema.safeParse({ q: 'x'.repeat(DEALS_SEARCH_MAX + 1) }).success).toBe(false);
  });

  it('takes the cursor each order writes and refuses the rest', () => {
    const good = [
      `moved_1731234567000000_${ID}`,
      `silent_1_${ID}`,
      `created_1_${ID}`,
      `stage_10_${ID}`,
      // A customer without a deal on the CRM page (stage 10, part 62) has no stage.
      `stage_null_${ID}`,
      `tripFrom_20500_${ID}`,
      `tripFrom_-5_${ID}`,
      `tripFrom_null_${ID}`,
      `amount_1000.50_${ID}`,
      `amount_null_${ID}`,
    ];
    for (const cursor of good) expect(DealsCursorSchema.safeParse(cursor).success).toBe(true);
    for (const wrong of [
      `1731234567000000_${ID}`,
      `moved_null_${ID}`,
      `moved_x_${ID}`,
      `tripFrom_2027-03-01_${ID}`,
      `amount_-1_${ID}`,
      `amount_1.555_${ID}`,
      `price_1_${ID}`,
      `moved_1_${ID.toUpperCase()}`,
      `moved_1_not-an-id`,
    ]) {
      expect(DealsCursorSchema.safeParse(wrong).success).toBe(false);
    }
    expect(DEAL_SORTS).toHaveLength(6);
  });

  it('refuses a cursor of another order', () => {
    expect(DealsQuerySchema.safeParse({ before: `moved_1_${ID}` }).success).toBe(true);
    expect(DealsQuerySchema.safeParse({ sort: 'amount', before: `moved_1_${ID}` }).success).toBe(
      false,
    );
    expect(DealsQuerySchema.safeParse({ sort: 'amount', before: `amount_1_${ID}` }).success).toBe(
      true,
    );
  });

  it('counts under the filters of the list, without the stage, the order and the page', () => {
    expect(
      DealCountsQuerySchema.parse({
        view: 'all',
        stages: ['lead'],
        sort: 'amount',
        before: 'whatever',
      }),
    ).toEqual({ view: 'all' });
  });

  it('never keeps the search in a saved filter', () => {
    expect(SavedDealFilterSchema.parse({ stages: ['lead'], minSilentDays: 3 })).toEqual({
      stages: ['lead'],
      minSilentDays: 3,
    });
    expect(SavedDealFilterSchema.parse({})).toEqual({});
    expect(SavedDealFilterSchema.safeParse({ q: 'Айгуль' }).success).toBe(false);
    expect(SavedDealFilterSchema.safeParse({ sort: 'moved' }).success).toBe(false);
    expect(SavedDealFilterSchema.safeParse({ phone: '996555123456' }).success).toBe(false);
  });

  it('reads a new saved filter, its name trimmed', () => {
    expect(DealFilterCreateSchema.parse({ name: ' Мои ', filter: { view: 'open' } })).toEqual({
      name: 'Мои',
      filter: { view: 'open' },
    });
    for (const wrong of [
      { filter: {} },
      { name: 'x' },
      { name: '   ', filter: {} },
      { name: 'x'.repeat(DEAL_FILTER_NAME_MAX + 1), filter: {} },
      { name: 'a\0', filter: {} },
      { name: 'x', filter: {}, extra: 1 },
    ]) {
      expect(DealFilterCreateSchema.safeParse(wrong).success).toBe(false);
    }
  });
});
