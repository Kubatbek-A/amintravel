import { describe, expect, it } from 'vitest';
import {
  TEST_CHAT_MESSAGES_MAX,
  TEST_CHAT_SHOWN_MAX,
  TEST_CHAT_TEXT_MAX,
  TEST_CHAT_WAIT_MS,
  TestChatErrorCode,
  TestChatReportSchema,
  TestChatRequestSchema,
  TestChatTurnSchema,
} from './ai-test-chat.js';

const OFFER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f21';
const customer = (text: string) => ({ author: 'customer' as const, text });

/** The test chat of the «AI» section (stage 6, part 5b): what the panel sends and reads. */
describe('the contracts of the test chat', () => {
  it('takes a history that ends with a message of the customer, with its defaults', () => {
    const parsed = TestChatRequestSchema.parse({
      messages: [customer('Привет'), { author: 'ai', text: 'Здравствуйте!' }, customer('Тур')],
    });

    expect(parsed).toEqual({
      messages: [
        { author: 'customer', text: 'Привет', voice: false },
        { author: 'ai', text: 'Здравствуйте!', voice: false },
        { author: 'customer', text: 'Тур', voice: false },
      ],
      shown: [],
    });
    expect(
      TestChatRequestSchema.parse({
        messages: [{ author: 'customer', text: 'Тур', voice: true }],
        shown: [{ number: 2, offerId: OFFER }],
      }).shown,
    ).toEqual([{ number: 2, offerId: OFFER }]);
  });

  it('refuses a history without messages, one that ends with the AI, a long text and repeated numbers', () => {
    const refused = (value: unknown) => TestChatRequestSchema.safeParse(value).success;

    expect(refused({ messages: [] })).toBe(false);
    expect(refused({ messages: [customer('Привет'), { author: 'ai', text: 'Да' }] })).toBe(false);
    expect(refused({ messages: [customer('x'.repeat(TEST_CHAT_TEXT_MAX + 1))] })).toBe(false);
    expect(refused({ messages: [customer('')] })).toBe(false);
    expect(
      refused({
        messages: Array.from({ length: TEST_CHAT_MESSAGES_MAX + 1 }, () => customer('x')),
      }),
    ).toBe(false);
    expect(
      refused({
        messages: [customer('x')],
        shown: [
          { number: 1, offerId: OFFER },
          { number: 1, offerId: OFFER },
        ],
      }),
    ).toBe(false);
    expect(
      refused({
        messages: [customer('x')],
        shown: Array.from({ length: TEST_CHAT_SHOWN_MAX + 1 }, (_, index) => ({
          number: index + 1,
          offerId: OFFER,
        })),
      }),
    ).toBe(false);
    expect(refused({ messages: [customer('x')], extra: true })).toBe(false);
  });

  it('reads a finished turn with its report, and a failed one without', () => {
    const report = TestChatReportSchema.parse({
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 5_200,
      cacheReadTokens: 4_000,
      cacheWriteTokens: 0,
      outputTokens: 140,
      reasoningTokens: 60,
      costUsd: 0.00059,
      durationMs: 4_200,
      language: 'ru',
      tools: [
        {
          step: 1,
          name: 'search_tours',
          status: 'ok',
          error: null,
          durationMs: 1_500,
          summary: { status: 'found', found: 2, partial: false, offers: ['№1', '№2'] },
        },
      ],
      handoff: { reason: 'lead', offer: '№1', customerName: 'Асан', again: false },
    });
    expect(report.handoff).toEqual({
      reason: 'lead',
      offer: '№1',
      customerName: 'Асан',
      again: false,
    });
    expect(
      TestChatReportSchema.safeParse({ ...report, handoff: { reason: 'asked', topic: 'nope' } })
        .success,
    ).toBe(false);

    const failed = TestChatTurnSchema.parse({
      id: OFFER,
      status: 'failed',
      reply: null,
      error: 'model_unavailable',
      report: null,
      shown: [],
      createdAt: '2026-10-27T08:00:00.000Z',
      finishedAt: '2026-10-27T08:00:03.000Z',
    });
    expect(failed.status).toBe('failed');
    expect(TestChatTurnSchema.safeParse({ ...failed, status: 'odd' }).success).toBe(false);
  });

  it('names the codes and the waiting the panel relies on', () => {
    expect(TestChatErrorCode.busy).toBe('TEST_CHAT_BUSY');
    expect(TEST_CHAT_WAIT_MS).toBe(10 * 60_000);
  });
});
