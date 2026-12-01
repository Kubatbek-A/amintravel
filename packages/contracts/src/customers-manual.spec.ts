import { describe, expect, it } from 'vitest';
import {
  CustomerCreateSchema,
  CustomersQuerySchema,
  CustomerUpdateSchema,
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

/** The profile changed in place (stage 10, part 46). */
describe('a change of the profile', () => {
  it('keeps the numbers in the stored form, the main one first, each once', () => {
    expect(
      CustomerUpdateSchema.parse({
        phones: ['+996 555 12 34 56', '996555123456', '+7 701 000 00 00'],
      }),
    ).toEqual({ phones: ['996555123456', '77010000000'] });
    expect(CustomerUpdateSchema.parse({ phones: [] })).toEqual({ phones: [] });
  });

  it('refuses a sixth number, a wrong e-mail, a birthday out of range, at each field', () => {
    const six = Array.from({ length: 6 }, (_, index) => `99655512345${index}`);
    for (const [body, field] of [
      [{ phones: six }, 'phones'],
      [{ email: 'aigul' }, 'email'],
      [{ birthday: '1899-12-31' }, 'birthday'],
      [{ birthday: '2999-01-01' }, 'birthday'],
      [{ city: '' }, 'city'],
    ] as const) {
      const result = CustomerUpdateSchema.safeParse(body);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path[0]).toBe(field);
    }
  });

  it('takes null to clear and the archive both ways', () => {
    expect(
      CustomerUpdateSchema.parse({
        name: null,
        instagram: null,
        email: ' A@B.KG ',
        birthday: '1990-05-01',
        archived: true,
      }),
    ).toEqual({
      name: null,
      instagram: null,
      email: 'a@b.kg',
      birthday: '1990-05-01',
      archived: true,
    });
  });
});
