import { describe, expect, it } from 'vitest';
import {
  CustomerCreateSchema,
  CustomersQuerySchema,
  normalizeInstagramUsername,
} from './customers-crm.js';

/** A customer by hand (stage 10, part 46): what the panel sends and what the API keeps. */
describe('a customer by hand', () => {
  it.each([
    ['@Aigul.Travel', 'aigul.travel'],
    ['aigul_99', 'aigul_99'],
    ['  @aigul  ', 'aigul'],
    ['https://www.instagram.com/Aigul.Travel/', 'aigul.travel'],
    ['instagram.com/aigul?igsh=abc', 'aigul'],
  ])('keeps the username %j as %j', (typed, kept) => {
    expect(normalizeInstagramUsername(typed)).toBe(kept);
  });

  it.each(['', '@', 'айгуль', 'aigul travel', 'a'.repeat(31), 'aigul!'])(
    'refuses %j as a username',
    (typed) => {
      expect(normalizeInstagramUsername(typed)).toBeUndefined();
    },
  );

  it('keeps the number and the username in the stored form', () => {
    expect(
      CustomerCreateSchema.parse({
        name: '  Айгуль  ',
        phone: '+996 (555) 12-34-56',
        instagram: '@Aigul',
        source: 'call',
        tags: ['VIP', 'vip'],
      }),
    ).toEqual({
      name: 'Айгуль',
      phone: '996555123456',
      instagram: 'aigul',
      source: 'call',
      tags: ['vip'],
    });
  });

  it('refuses a local number and a wrong username, each at its field', () => {
    const result = CustomerCreateSchema.safeParse({
      name: 'Айгуль',
      phone: '0555 123 456',
      instagram: 'ай гуль',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['phone'], ['instagram']]);
  });

  it('needs a name and refuses a field it does not know', () => {
    expect(CustomerCreateSchema.safeParse({ name: '  ' }).success).toBe(false);
    expect(CustomerCreateSchema.safeParse({ name: 'А', passport: 'AN123' }).success).toBe(false);
  });

  it('takes the filters of the list', () => {
    expect(
      CustomersQuerySchema.parse({ q: ' 555 ', tag: 'VIP', openDeal: 'no', source: 'office' }),
    ).toEqual({ q: '555', tag: 'vip', openDeal: 'no', source: 'office' });
    expect(CustomersQuerySchema.safeParse({ openDeal: 'maybe' }).success).toBe(false);
  });
});
