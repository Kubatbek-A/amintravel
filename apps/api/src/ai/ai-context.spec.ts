import { describe, expect, it } from 'vitest';
import {
  AI_RULES,
  assembleContext,
  type ContextSource,
  EDITED_MARK,
  type HistoryMessage,
} from './ai-context.js';
import type { ActivePrompts } from './prompts-store.js';

/** 12:00 + `minute` in Bishkek on 2026-10-14 (a Wednesday). */
const at = (minute: number) => new Date(Date.UTC(2026, 9, 14, 6, minute));

const message = (
  id: string,
  author: HistoryMessage['author'],
  text: string | null,
  minute: number,
  extra: Partial<HistoryMessage> = {},
): HistoryMessage => ({
  id,
  author,
  type: 'text',
  text,
  occurredAt: at(minute),
  editedAt: null,
  ...extra,
});

const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 2, content: 'Роль' }],
  ['system.sales', { version: 1, content: 'Продажи' }],
  ['system.channel.whatsapp', { version: 1, content: 'Канал' }],
  ['service.greeting', { version: 3, content: 'Приветствие турфирмы' }],
]);

const SOURCE: Omit<ContextSource, 'history'> = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  phoneKnown: true,
  language: null,
  consentAt: null,
  aiReplied: false,
  prompts: PROMPTS,
  offers: [],
  now: at(30),
};

/** The context of a turn from what was read: the same whether the database or a test read it. */
describe('the context of a turn, assembled', () => {
  it('puts the prompts first, the history oldest first and the turn’s message last, with the greeting of a first reply', () => {
    const context = assembleContext({
      ...SOURCE,
      // Newest first, as the database reads it.
      history: [
        message('m2', 'customer', null, 2, { type: 'audio' }),
        message('m1', 'customer', 'Здравствуйте', 1),
      ],
    });

    expect(context.instructions).toBe(['Роль', 'Продажи', 'Канал', AI_RULES].join('\n\n'));
    expect(context.promptVersions).toEqual({
      'system.role': 2,
      'system.sales': 1,
      'system.channel.whatsapp': 1,
      'service.greeting': 3,
    });
    expect(context.input.slice(0, -1)).toEqual([
      { role: 'user', content: 'Здравствуйте' },
      { role: 'user', content: '[голосовое сообщение]' },
    ]);
    const turn = context.input.at(-1)!;
    expect(turn.role).toBe('developer');
    expect(turn.content).toContain('Сегодня 2026-10-14, среда (время Бишкека).');
    expect(turn.content).toContain('Язык клиента: русский.');
    expect(turn.content).toContain('известен из WhatsApp');
    expect(turn.content).toMatch(/Приветствие турфирмы$/);
    expect(context).toMatchObject({
      triggerMessageId: 'm2',
      language: 'ru',
      firstReply: true,
    });
  });

  it('repeats a message the customer edited after the AI answered it, marked, and greets no more', () => {
    const context = assembleContext({
      ...SOURCE,
      aiReplied: true,
      history: [
        message('m3', 'ai', 'Куда смотрим?', 5),
        message('m2', 'customer', 'Түркияга барам', 4, { editedAt: at(6) }),
      ],
    });

    expect(context.input.slice(0, -1)).toEqual([
      { role: 'user', content: 'Түркияга барам' },
      { role: 'assistant', content: 'Куда смотрим?' },
      { role: 'user', content: `${EDITED_MARK} Түркияга барам` },
    ]);
    const turn = context.input.at(-1)!;
    expect(turn.content).toContain('Язык клиента: кыргызский.');
    expect(turn.content).toContain('Клиент исправил сообщение после твоего ответа');
    expect(turn.content).not.toContain('Приветствие турфирмы');
    expect(context.promptVersions).not.toHaveProperty('service.greeting');
    expect(context).toMatchObject({ triggerMessageId: 'm2', firstReply: false });
  });
});
