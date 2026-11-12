import { describe, expect, it } from 'vitest';
import { LeadsQuerySchema, LeadUpdateSchema } from './leads.js';

describe('the leads of the API', () => {
  it('reads a change of a lead, trimmed, and refuses an empty one or one it does not know', () => {
    expect(LeadUpdateSchema.parse({ status: 'booked', comment: '  Забронировал  ' })).toEqual({
      status: 'booked',
      comment: 'Забронировал',
    });
    expect(
      LeadUpdateSchema.parse({ supplierBookingRef: null, commissionAmount: 120.5, note: null }),
    ).toEqual({ supplierBookingRef: null, commissionAmount: 120.5, note: null });
    expect(LeadUpdateSchema.parse({ commissionAmount: 12.34 })).toEqual({
      commissionAmount: 12.34,
    });
    for (const wrong of [
      {},
      { status: 'won' },
      { comment: '   ' },
      { commissionAmount: -1 },
      { commissionAmount: 0.005 },
      { phone: '996555123456' },
    ]) {
      expect(LeadUpdateSchema.safeParse(wrong).success).toBe(false);
    }
  });

  it('reads the query of the list', () => {
    expect(LeadsQuerySchema.parse({})).toEqual({});
    expect(LeadsQuerySchema.parse({ status: 'new' })).toEqual({ status: 'new' });
    expect(LeadsQuerySchema.safeParse({ status: 'lost' }).success).toBe(false);
    expect(LeadsQuerySchema.parse({ q: ' Rixos ' })).toEqual({ q: 'Rixos' });
    expect(LeadsQuerySchema.safeParse({ q: '' }).success).toBe(false);
    expect(LeadsQuerySchema.safeParse({ q: 'x'.repeat(101) }).success).toBe(false);
  });
});
