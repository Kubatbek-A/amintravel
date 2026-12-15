import { describe, expect, it } from 'vitest';
import { CONVERSATION_ATTENTIONS } from './conversations.js';
import {
  TODAY_ATTENTIONS,
  TODAY_CAUSES,
  TODAY_ITEMS_MAX,
  TODAY_KINDS,
  TODAY_SCOPES,
  TodayItemSchema,
  TodayQuerySchema,
  TodayResponseSchema,
} from './today.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

const ITEM = {
  kind: 'customer_waiting',
  since: '2026-11-10T08:00:00.000Z',
  dealId: ID,
  conversationId: ID,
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
  channel: 'whatsapp',
  stage: 'lead',
  assignedManager: { id: ID, name: 'Анна' },
  attention: null,
  paymentDueOn: null,
  reminder: null,
};

describe('the queue «Сегодня»', () => {
  it('has the kinds of the owner and the reminder of a deal (stage 10, part 46), in order', () => {
    expect(TODAY_KINDS).toEqual([
      'customer_waiting',
      'handed_over',
      'reminder',
      'deal_stuck',
      'payment_due',
    ]);
    expect(TODAY_ITEMS_MAX).toBe(200);
  });

  it("opens on a manager's own and nobody's cases", () => {
    expect(TODAY_SCOPES).toEqual(['mine_or_none', 'all']);
    expect(TodayQuerySchema.parse({})).toEqual({ scope: 'mine_or_none', limit: 200 });
    expect(TodayQuerySchema.parse({ scope: 'all' })).toEqual({ scope: 'all', limit: 200 });
    expect(TodayQuerySchema.safeParse({ scope: 'someone' }).success).toBe(false);
  });

  it('gives the first cases up to 200, as many as asked', () => {
    expect(TodayQuerySchema.parse({ limit: '50' })).toEqual({ scope: 'mine_or_none', limit: 50 });
    expect(TodayQuerySchema.safeParse({ limit: '201' }).success).toBe(false);
    expect(TodayQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });

  it('tells why the AI does not answer, beyond the marks of a conversation', () => {
    expect(TODAY_ATTENTIONS).toEqual([...CONVERSATION_ATTENTIONS, 'ai_disabled', 'ai_not_listed']);
    const counts = {
      customer_waiting: 1,
      handed_over: 0,
      reminder: 0,
      deal_stuck: 0,
      payment_due: 0,
    };
    for (const attention of ['ai_disabled', 'ai_not_listed']) {
      expect(
        TodayResponseSchema.safeParse({ items: [{ ...ITEM, attention }], counts, total: 1 })
          .success,
      ).toBe(true);
    }
    expect(
      TodayResponseSchema.safeParse({
        items: [{ ...ITEM, attention: 'other' }],
        counts,
        total: 1,
      }).success,
    ).toBe(false);
  });

  it('reads an item with a deal, and one without', () => {
    const counts = {
      customer_waiting: 1,
      handed_over: 0,
      reminder: 0,
      deal_stuck: 0,
      payment_due: 0,
    };
    expect(TodayResponseSchema.parse({ items: [ITEM], counts, total: 1 }).items).toHaveLength(1);
    const withoutDeal = { ...ITEM, dealId: null, stage: null, assignedManager: null };
    expect(TodayResponseSchema.safeParse({ items: [withoutDeal], counts, total: 1 }).success).toBe(
      true,
    );
    expect(
      TodayResponseSchema.safeParse({ items: [{ ...ITEM, kind: 'other' }], counts, total: 1 })
        .success,
    ).toBe(false);
  });

  it('tells where a case comes from, and the words of the note of the AI (stage 10, part 103)', () => {
    expect(TODAY_CAUSES).toEqual([
      'customer_wrote',
      'ai_mark',
      'ai_idle',
      'ai_question',
      'reply_failed',
      'handed_over',
      'ai_off',
    ]);
    expect(
      TodayItemSchema.parse({ ...ITEM, cause: 'ai_question', question: 'Есть ли аквапарк?' }),
    ).toMatchObject({ cause: 'ai_question', question: 'Есть ли аквапарк?' });
    // The API before the part gives neither: the old item still reads.
    expect(TodayItemSchema.safeParse(ITEM).success).toBe(true);
    expect(TodayItemSchema.safeParse({ ...ITEM, cause: 'other' }).success).toBe(false);
  });

  it('reads a reminder of a deal and a case without a conversation (stage 10, part 46)', () => {
    const item = {
      ...ITEM,
      kind: 'reminder',
      conversationId: null,
      channel: null,
      reminder: { on: '2026-12-01', text: 'Перезвонить' },
    };
    expect(TodayItemSchema.parse(item)).toMatchObject({ kind: 'reminder', conversationId: null });
    expect(
      TodayItemSchema.safeParse({ ...item, reminder: { on: 'завтра', text: 'x' } }).success,
    ).toBe(false);
  });
});
