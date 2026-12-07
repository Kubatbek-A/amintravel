import { describe, expect, it } from 'vitest';
import { CrmCountsQuerySchema, CrmRowsQuerySchema } from './crm.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

describe('the queries of the CRM page', () => {
  it('reads the tab, the filters and the lead status; the action tab by default', () => {
    expect(CrmRowsQuerySchema.parse({})).toMatchObject({ tab: 'action', sort: 'moved', limit: 50 });
    expect(
      CrmRowsQuerySchema.parse({ tab: 'closed', leadStatus: 'paid', stages: 'lost' }),
    ).toMatchObject({ tab: 'closed', leadStatus: 'paid', stages: ['lost'] });
    expect(CrmRowsQuerySchema.safeParse({ tab: 'deals' }).success).toBe(false);
    expect(CrmRowsQuerySchema.safeParse({ leadStatus: 'won' }).success).toBe(false);
    // The view of «Сделки» is the tabs here.
    expect(CrmCountsQuerySchema.parse({ view: 'closed' })).not.toHaveProperty('view');
  });

  it('refuses a cursor of another order', () => {
    expect(
      CrmRowsQuerySchema.safeParse({ sort: 'stage', before: `stage_null_${ID}` }).success,
    ).toBe(true);
    expect(CrmRowsQuerySchema.safeParse({ sort: 'amount', before: `moved_1_${ID}` }).success).toBe(
      false,
    );
  });
});
