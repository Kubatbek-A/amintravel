import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_ERASE_WORD,
  CustomerEraseRequestSchema,
  CustomerEraseResponseSchema,
} from './customer-erase.js';

/** «Удалить данные клиента» (stage 6, part 4): confirmed by a word the administrator types. */
describe('the erasure of a customer', () => {
  it('takes only the word, in any case and with spaces around it', () => {
    expect(CUSTOMER_ERASE_WORD).toBe('удалить');
    expect(CustomerEraseRequestSchema.safeParse({ confirm: 'удалить' }).success).toBe(true);
    expect(CustomerEraseRequestSchema.safeParse({ confirm: '  Удалить ' }).success).toBe(true);
    expect(CustomerEraseRequestSchema.safeParse({ confirm: 'удали' }).success).toBe(false);
    expect(CustomerEraseRequestSchema.safeParse({ confirm: '' }).success).toBe(false);
    expect(CustomerEraseRequestSchema.safeParse({}).success).toBe(false);
  });

  it('answers when the data was erased', () => {
    expect(CustomerEraseResponseSchema.parse({ erasedAt: '2026-10-20T06:00:00.000Z' })).toEqual({
      erasedAt: '2026-10-20T06:00:00.000Z',
    });
    expect(CustomerEraseResponseSchema.safeParse({ erasedAt: 'вчера' }).success).toBe(false);
  });
});
