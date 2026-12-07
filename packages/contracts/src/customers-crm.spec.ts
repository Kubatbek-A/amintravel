import { describe, expect, it } from 'vitest';
import {
  CrmTagsQuerySchema,
  CrmTagsResponseSchema,
  CustomerCardSchema,
  CustomerHolderChangeSchema,
  CUSTOMER_CHANGE_FIELDS,
  CustomerUpdateSchema,
} from './customers-crm.js';
import { CUSTOMER_TAG_MAX, CUSTOMER_TAGS_MAX } from './deals.js';

const ID = '01923d4e-0000-7000-8000-000000000000';
const AT = '2026-11-10T08:00:00.000Z';

const CARD = {
  customer: {
    id: ID,
    name: 'Айгуль',
    manualName: null,
    phone: '996555123456',
    contactName: null,
    whatsappName: null,
    avatarUrl: null,
    erasedAt: null,
  },
  phones: ['996555123456'],
  instagram: null,
  email: null,
  birthday: null,
  city: null,
  archivedAt: null,
  changes: [],
  source: 'ad',
  sourceNote: 'Реклама в Instagram',
  aiOff: false,
  assignedManager: null,
  tags: ['vip'],
  notes: [
    { id: ID, dealId: null, manager: { id: ID, name: 'Анна' }, text: 'Заметка', createdAt: AT },
  ],
  conversations: [
    {
      id: ID,
      channel: 'whatsapp',
      status: 'open',
      mode: 'ai',
      lastMessageAt: AT,
      // Stage 10, part 54.
      whatsappNumber: { id: 1, name: 'Основной' },
    },
  ],
  deals: [
    {
      id: ID,
      stage: 'lead',
      destination: 'Турция',
      tripFrom: '2026-11-03',
      tripTo: '2026-11-10',
      amount: 1000,
      currency: 'USD',
      lostReason: null,
      assignedManager: null,
      closedAt: null,
      createdAt: AT,
    },
  ],
  createdAt: AT,
};

describe('the card of a customer', () => {
  it('reads a card', () => {
    expect(CustomerCardSchema.parse(CARD).tags).toEqual(['vip']);
  });

  it('reads the card of an erased customer: the accounts, nothing of the person', () => {
    const erased = {
      ...CARD,
      customer: {
        ...CARD.customer,
        name: null,
        phone: null,
        erasedAt: AT,
      },
      sourceNote: null,
      tags: [],
      notes: [],
    };
    expect(CustomerCardSchema.safeParse(erased).success).toBe(true);
  });
});

describe('a change of a customer', () => {
  it('needs something to change', () => {
    expect(CustomerUpdateSchema.safeParse({}).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ phone: '1' }).success).toBe(false);
  });

  it('lowers the tags, trims them and removes repeats before the limit', () => {
    const update = CustomerUpdateSchema.parse({ tags: [' VIP ', 'vip', 'Бали'] });
    expect(update.tags).toEqual(['vip', 'бали']);
    const twenty = Array.from({ length: CUSTOMER_TAGS_MAX }, (_, i) => `tag-${i}`);
    expect(CustomerUpdateSchema.safeParse({ tags: [...twenty, 'TAG-0'] }).success).toBe(true);
    expect(CustomerUpdateSchema.safeParse({ tags: [...twenty, 'tag-20'] }).success).toBe(false);
  });

  it('refuses a tag empty, too long or with a control character', () => {
    expect(CustomerUpdateSchema.safeParse({ tags: ['   '] }).success).toBe(false);
    expect(
      CustomerUpdateSchema.safeParse({ tags: ['a'.repeat(CUSTOMER_TAG_MAX + 1)] }).success,
    ).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ tags: ['a\0b'] }).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ tags: ['a\nb'] }).success).toBe(false);
  });

  it('refuses a tag with nothing to see, and takes an emoji joined by a ZWJ', () => {
    expect(CustomerUpdateSchema.safeParse({ tags: ['\u200b'] }).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ tags: ['\u{1F469}\u200D\u{1F4BB}'] }).success).toBe(
      true,
    );
  });

  it('takes the source and its note, null takes them away', () => {
    expect(CustomerUpdateSchema.parse({ source: 'referral', sourceNote: ' от Анны ' })).toEqual({
      source: 'referral',
      sourceNote: 'от Анны',
    });
    expect(CustomerUpdateSchema.parse({ source: null, sourceNote: null })).toEqual({
      source: null,
      sourceNote: null,
    });
    expect(CustomerUpdateSchema.safeParse({ source: 'elsewhere' }).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ sourceNote: '' }).success).toBe(false);
    expect(CustomerUpdateSchema.safeParse({ sourceNote: 'a'.repeat(201) }).success).toBe(false);
  });

  it('takes «AI не отвечает этому клиенту» alone, on or off (stage 10, part 20)', () => {
    expect(CustomerUpdateSchema.parse({ aiOff: true })).toEqual({ aiOff: true });
    expect(CustomerUpdateSchema.parse({ aiOff: false })).toEqual({ aiOff: false });
    expect(CustomerUpdateSchema.safeParse({ aiOff: 'yes' }).success).toBe(false);
    expect(CustomerCardSchema.safeParse({ ...CARD, aiOff: undefined }).success).toBe(false);
  });
});

describe('the suggestions of tags', () => {
  it('asks by a lowered prefix or by nothing, and answers only the tags', () => {
    expect(CrmTagsQuerySchema.parse({ prefix: ' Ви ' })).toEqual({ prefix: 'ви' });
    expect(CrmTagsQuerySchema.parse({})).toEqual({});
    expect(CrmTagsQuerySchema.safeParse({ prefix: 'a'.repeat(41) }).success).toBe(false);
    expect(CrmTagsResponseSchema.parse({ tags: ['vip'] })).toEqual({ tags: ['vip'] });
  });
});

describe('the holder of a customer (stage 10, part 57)', () => {
  it('takes a holder or nobody, with the holder seen; refuses anything else', () => {
    expect(
      CustomerHolderChangeSchema.parse({ managerId: ID.toUpperCase(), expected: null }),
    ).toEqual({ managerId: ID, expected: null });
    expect(CustomerHolderChangeSchema.safeParse({ managerId: null }).success).toBe(true);
    expect(CustomerHolderChangeSchema.safeParse({}).success).toBe(false);
    expect(CustomerHolderChangeSchema.safeParse({ managerId: ID, other: 1 }).success).toBe(false);
  });

  it('records a change of the holder in the history', () => {
    expect(CUSTOMER_CHANGE_FIELDS).toContain('manager');
  });
});
