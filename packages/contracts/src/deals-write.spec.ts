import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_NOTE_MAX,
  DEAL_COMMENT_MAX,
  DEAL_OPEN_STAGES,
  DEAL_STAGES,
  DealCreateSchema,
  DealLoseSchema,
  DealNoteCreateSchema,
  DealReopenSchema,
  DealUpdateSchema,
} from './deals.js';
import { LeadUpdateSchema } from './leads.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

describe('the writing of the deals', () => {
  it('opens a deal on a conversation, nothing else', () => {
    expect(DealCreateSchema.parse({ conversationId: ID.toUpperCase() })).toEqual({
      conversationId: ID,
    });
    expect(DealCreateSchema.safeParse({ conversationId: 'x' }).success).toBe(false);
    expect(DealCreateSchema.safeParse({ conversationId: ID, stage: 'lead' }).success).toBe(false);
  });

  it('changes any stage but lost, and refuses an empty change or an unknown field', () => {
    expect(DealUpdateSchema.parse({ stage: 'returned' })).toEqual({ stage: 'returned' });
    expect(DealUpdateSchema.safeParse({ stage: 'lost' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({}).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ stage: 'lead', other: 1 }).success).toBe(false);
  });

  it('takes a manager by id, or null to take the deal off them', () => {
    expect(DealUpdateSchema.parse({ assignedManagerId: ID.toUpperCase() })).toEqual({
      assignedManagerId: ID,
    });
    expect(DealUpdateSchema.parse({ assignedManagerId: null })).toEqual({
      assignedManagerId: null,
    });
  });

  it('keeps dates within the years the cursor and a manager can mean', () => {
    for (const date of ['2000-01-01', '2100-12-31']) {
      expect(DealUpdateSchema.safeParse({ tripFrom: date }).success).toBe(true);
      expect(DealUpdateSchema.safeParse({ tripTo: date }).success).toBe(true);
      expect(DealUpdateSchema.safeParse({ paymentDueOn: date }).success).toBe(true);
    }
    for (const date of ['1999-12-31', '2101-01-01', '4708-01-01', '2026-13-01', '2026-1-1']) {
      expect(DealUpdateSchema.safeParse({ tripFrom: date }).success).toBe(false);
      expect(DealUpdateSchema.safeParse({ tripTo: date }).success).toBe(false);
      expect(DealUpdateSchema.safeParse({ paymentDueOn: date }).success).toBe(false);
    }
    expect(DealUpdateSchema.safeParse({ tripFrom: null }).success).toBe(true);
  });

  it('refuses dates the wrong way round in one body', () => {
    expect(
      DealUpdateSchema.safeParse({ tripFrom: '2027-01-10', tripTo: '2027-01-01' }).success,
    ).toBe(false);
    expect(
      DealUpdateSchema.safeParse({ tripFrom: '2027-01-10', tripTo: '2027-01-10' }).success,
    ).toBe(true);
  });

  it('takes a sum only with its currency', () => {
    expect(DealUpdateSchema.safeParse({ amount: 100 }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ currency: 'USD' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ amount: null, currency: 'USD' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ amount: 100.5, currency: 'USD' }).success).toBe(true);
    expect(DealUpdateSchema.safeParse({ amount: null, currency: null }).success).toBe(true);
    expect(DealUpdateSchema.safeParse({ amount: -1, currency: 'USD' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ amount: 1.001, currency: 'USD' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ amount: 1, currency: 'usd' }).success).toBe(false);
  });

  it('refuses a text PostgreSQL would refuse', () => {
    expect(DealUpdateSchema.safeParse({ destination: 'Ке\0мер' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ comment: 'a\0' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ destination: ' ' }).success).toBe(false);
    expect(DealUpdateSchema.safeParse({ comment: 'x'.repeat(DEAL_COMMENT_MAX + 1) }).success).toBe(
      false,
    );
  });

  it('closes with a reason a manager may choose, and `other` needs a comment', () => {
    expect(DealLoseSchema.parse({ reason: 'silent' })).toEqual({ reason: 'silent' });
    expect(DealLoseSchema.safeParse({ reason: 'other' }).success).toBe(false);
    expect(DealLoseSchema.parse({ reason: 'other', comment: ' Передумал ' })).toEqual({
      reason: 'other',
      comment: 'Передумал',
    });
    expect(DealLoseSchema.safeParse({ reason: 'customer_erased' }).success).toBe(false);
    expect(DealLoseSchema.safeParse({ reason: 'merged' }).success).toBe(false);
    expect(DealLoseSchema.safeParse({ reason: 'silent', confirmPaid: 'yes' }).success).toBe(false);
    expect(DealLoseSchema.parse({ reason: 'silent', confirmPaid: true }).confirmPaid).toBe(true);
  });

  it('reopens at an open stage only', () => {
    expect(DEAL_OPEN_STAGES).toEqual(DEAL_STAGES.filter((stage) => stage !== 'returned'));
    expect(DealReopenSchema.parse({ stage: 'in_trip' })).toEqual({ stage: 'in_trip' });
    expect(DealReopenSchema.safeParse({ stage: 'returned' }).success).toBe(false);
    expect(DealReopenSchema.safeParse({ stage: 'lost' }).success).toBe(false);
  });

  it('takes the text of a note', () => {
    expect(DealNoteCreateSchema.parse({ text: ' Перезвонить ' })).toEqual({ text: 'Перезвонить' });
    expect(DealNoteCreateSchema.safeParse({ text: '' }).success).toBe(false);
    expect(DealNoteCreateSchema.safeParse({ text: 'a\0' }).success).toBe(false);
    expect(
      DealNoteCreateSchema.safeParse({ text: 'x'.repeat(CUSTOMER_NOTE_MAX + 1) }).success,
    ).toBe(false);
  });
});

describe('the reason a lead gives for the deal', () => {
  it('goes only with the cancelling of the lead', () => {
    expect(LeadUpdateSchema.parse({ status: 'cancelled', lostReason: 'silent' })).toEqual({
      status: 'cancelled',
      lostReason: 'silent',
    });
    expect(LeadUpdateSchema.safeParse({ status: 'booked', lostReason: 'silent' }).success).toBe(
      false,
    );
    expect(LeadUpdateSchema.safeParse({ lostReason: 'silent' }).success).toBe(false);
  });

  it('needs a comment for `other`, and a reason for a comment', () => {
    expect(LeadUpdateSchema.safeParse({ status: 'cancelled', lostReason: 'other' }).success).toBe(
      false,
    );
    expect(
      LeadUpdateSchema.safeParse({ status: 'cancelled', lostReason: 'other', lostComment: 'x' })
        .success,
    ).toBe(true);
    expect(LeadUpdateSchema.safeParse({ status: 'cancelled', lostComment: 'x' }).success).toBe(
      false,
    );
    expect(
      LeadUpdateSchema.safeParse({ status: 'cancelled', lostReason: 'other', lostComment: 'a\0' })
        .success,
    ).toBe(false);
  });

  it('has no confirmPaid and no service reason', () => {
    expect(LeadUpdateSchema.safeParse({ status: 'cancelled', confirmPaid: true }).success).toBe(
      false,
    );
    expect(LeadUpdateSchema.safeParse({ status: 'cancelled', lostReason: 'merged' }).success).toBe(
      false,
    );
  });
});
