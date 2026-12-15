import { describe, expect, it } from 'vitest';
import { CUSTOMER_CHANGE_FIELDS } from './customers-crm.js';
import { DEAL_LOST_REASONS, DEAL_SERVICE_LOST_REASONS } from './deal-lost.js';
import {
  NOT_CUSTOMER_KINDS,
  NOT_CUSTOMER_NOTE_MAX,
  NotCustomerMarkSchema,
} from './not-customer.js';

/** «Не клиент» (stage 10, part 106): what a manager marks a contact with. */
describe('the mark «Не клиент»', () => {
  it('has the five kinds the owner agreed', () => {
    expect(NOT_CUSTOMER_KINDS).toEqual(['partner', 'staff', 'personal', 'spam', 'other']);
    expect(NOT_CUSTOMER_NOTE_MAX).toBe(200);
  });

  it('takes a kind, and a few words trimmed', () => {
    expect(NotCustomerMarkSchema.parse({ kind: 'spam' })).toEqual({ kind: 'spam' });
    expect(NotCustomerMarkSchema.parse({ kind: 'other', note: '  водитель трансфера ' })).toEqual({
      kind: 'other',
      note: 'водитель трансфера',
    });
    expect(
      NotCustomerMarkSchema.parse({ kind: 'partner', note: 'я'.repeat(NOT_CUSTOMER_NOTE_MAX) }),
    ).toMatchObject({ kind: 'partner' });
  });

  it('refuses an unknown kind, empty or too long words, a NUL and anything else', () => {
    for (const body of [
      {},
      { kind: 'boss' },
      { kind: 'other', note: '   ' },
      { kind: 'other', note: 'я'.repeat(NOT_CUSTOMER_NOTE_MAX + 1) },
      { kind: 'other', note: 'a\u0000b' },
      { kind: 'spam', reason: 'x' },
    ]) {
      expect(NotCustomerMarkSchema.safeParse(body).success).toBe(false);
    }
  });

  it('closes a deal by a reason of the system, never offered to a manager', () => {
    expect(DEAL_SERVICE_LOST_REASONS).toContain('not_customer');
    expect(DEAL_LOST_REASONS).not.toContain('not_customer');
  });

  it('is in the history of a customer', () => {
    expect(CUSTOMER_CHANGE_FIELDS).toContain('notCustomer');
  });
});
