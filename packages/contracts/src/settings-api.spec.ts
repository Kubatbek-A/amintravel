import { describe, expect, it } from 'vitest';
import { SETTINGS_HISTORY_PAGE_SIZE, SettingsHistoryQuerySchema } from './settings-api.js';

const ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

describe('SettingsHistoryQuerySchema', () => {
  it('pages by the default size unless asked otherwise, reading the query string', () => {
    expect(SettingsHistoryQuerySchema.parse({})).toEqual({ limit: SETTINGS_HISTORY_PAGE_SIZE });
    expect(SettingsHistoryQuerySchema.parse({ before: ID, limit: '10' })).toEqual({
      before: ID,
      limit: 10,
    });
  });

  it.each([
    ['a page of nothing', { limit: '0' }],
    ['a page over the cap', { limit: '201' }],
    ['a page size that is not a number', { limit: 'ten' }],
    ['a fractional page size', { limit: '1.5' }],
    ['a cursor that is not an id', { before: 'yesterday' }],
  ])('refuses %s', (_name, query) => {
    expect(SettingsHistoryQuerySchema.safeParse(query).success).toBe(false);
  });
});
