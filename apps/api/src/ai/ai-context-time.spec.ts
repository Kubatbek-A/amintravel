import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  assembleContext,
  bishkekTime,
  breakLine,
  CONVERSATION_BREAK_MS,
  type ContextSource,
  type HistoryMessage,
  RETURNED_LINE,
  returnedLine,
} from './ai-context.js';

/*
 * The time in the turn's message (stage 10, part 30; the owner, 2026-11-25: «читает ли бот даты и
 * время сообщений»): the hours and minutes of Bishkek and whether it is the time of work of the
 * agency; a line when the customer came back after more than a day. The history keeps no dates.
 */

const HOURS = SETTINGS['business.workHours'].default;
const at = (iso: string) => new Date(iso);
let id = 0;
const message = (author: HistoryMessage['author'], occurredAt: string): HistoryMessage => ({
  id: `m${(id += 1)}`,
  author,
  type: 'text',
  text: author === 'customer' ? 'Здравствуйте' : 'Добрый день',
  occurredAt: at(occurredAt),
  editedAt: null,
});
const source = (history: HistoryMessage[], now: Date, workHours?: typeof HOURS): ContextSource => ({
  conversationId: 'c1',
  customerId: 'k1',
  channel: 'whatsapp',
  phoneKnown: true,
  language: null,
  consentAt: null,
  aiReplied: true,
  history,
  prompts: new Map(),
  offers: [],
  now,
  ...(workHours === undefined ? {} : { workHours }),
});
const turnOf = (context: ReturnType<typeof assembleContext>) => {
  const last = context.input.at(-1)!;
  return typeof last.content === 'string' ? last.content : '';
};

describe('the time in the turn’s message (stage 10, part 30)', () => {
  it('says the time of Bishkek after the date, and whether it is the time of work', () => {
    const history = [message('customer', '2026-11-25T15:40:00Z')];
    // Wednesday, 21:40 in Bishkek: outside the hours; 12:05 - within them.
    const evening = turnOf(assembleContext(source(history, at('2026-11-25T15:40:30Z'), HOURS)));
    const noon = turnOf(assembleContext(source(history, at('2026-11-25T06:05:00Z'), HOURS)));
    const unknown = turnOf(assembleContext(source(history, at('2026-11-25T06:05:00Z'))));

    expect(evening).toContain(
      '- Сегодня 2026-11-25, среда (время Бишкека).\n- Сейчас 21:40 (время Бишкека), нерабочее время турфирмы.\n',
    );
    expect(noon).toContain('- Сейчас 12:05 (время Бишкека), рабочее время турфирмы.\n');
    expect(unknown).toContain('- Сейчас 12:05 (время Бишкека).\n');
    expect(bishkekTime(at('2026-11-25T18:01:00Z'))).toBe('00:01');
  });

  it('tells a pause of more than a day before the customer’s messages: the date and how long ago', () => {
    // Newest first: the customer's two messages now, the AI's reply three days before.
    const history = [
      message('customer', '2026-11-25T06:00:10Z'),
      message('customer', '2026-11-25T06:00:00Z'),
      message('ai', '2026-11-22T09:00:00Z'),
      message('customer', '2026-11-22T08:59:00Z'),
    ];
    const turn = turnOf(assembleContext(source(history, at('2026-11-25T06:00:20Z'), HOURS)));

    expect(turn).toContain(
      '- Клиент вернулся после перерыва: предыдущее сообщение в диалоге - 22.11, 3 дня назад; цены и места прежних подборок с тех пор могли измениться; это новое начало разговора: прежние вопросы сам не продолжай, но ответ клиента на твой последний вопрос - продолжение.\n',
    );
    // The history itself: the texts only, no dates.
    expect(
      JSON.stringify(
        assembleContext(source(history, at('2026-11-25T06:00:20Z'))).input.slice(0, -1),
      ),
    ).not.toContain('22.11');
  });

  it('says nothing of a pause of a day or less, of a first message, of a turn after the AI’s reply', () => {
    const now = at('2026-11-25T06:00:00Z');
    const within = [
      message('customer', '2026-11-25T06:00:00Z'),
      message('manager', new Date(now.getTime() - CONVERSATION_BREAK_MS).toISOString()),
    ];
    const first = [message('customer', '2026-11-25T06:00:00Z')];
    const afterAi = [
      message('ai', '2026-11-25T06:00:00Z'),
      message('customer', '2026-11-20T06:00:00Z'),
    ];

    for (const history of [within, first, afterAi, []]) {
      expect(breakLine(history, now)).toEqual([]);
    }
  });

  it('counts the days by the calendar of Bishkek, one day the least, in Russian words', () => {
    const line = (previous: string, now: string) =>
      breakLine([message('customer', now), message('ai', previous)], at(now))[0];

    // 23:00 on the 23rd to 00:30 on the 25th in Bishkek: two days by the calendar.
    expect(line('2026-11-23T17:00:00Z', '2026-11-24T18:30:00Z')).toContain('23.11, 2 дня назад');
    expect(line('2026-11-24T05:00:00Z', '2026-11-25T06:00:00Z')).toContain('24.11, 1 день назад');
    expect(line('2026-11-10T06:00:00Z', '2026-11-25T06:00:00Z')).toContain('10.11, 15 дней назад');
    expect(line('2026-10-04T06:00:00Z', '2026-11-25T06:00:00Z')).toContain('04.10, 52 дня назад');
  });

  it('tells a pause of more than 12 hours within a day by its time, none of 12 hours or less (stage 10, part 39)', () => {
    const line = (previous: string, now: string) =>
      breakLine([message('customer', now), message('ai', previous)], at(now));

    expect(CONVERSATION_BREAK_MS).toBe(12 * 60 * 60_000);
    // 08:00 and 20:30 of one day in Bishkek: 12.5 hours.
    expect(line('2026-11-25T02:00:00Z', '2026-11-25T14:30:00Z')[0]).toContain(
      'предыдущее сообщение в диалоге - сегодня в 08:00; цены',
    );
    // 08:00 to 20:00: 12 hours, no pause.
    expect(line('2026-11-25T02:00:00Z', '2026-11-25T14:00:00Z')).toEqual([]);
    // 23:00 to 11:30 of the next day: a day by the calendar.
    expect(line('2026-11-24T17:00:00Z', '2026-11-25T05:30:00Z')[0]).toContain(
      '24.11, 1 день назад',
    );
  });

  it('tells the first turn after a manager gave the conversation back (stage 10, part 39)', () => {
    // Newest first: the customer now, the manager's reply an hour before, the customer's question.
    const history = [
      message('customer', '2026-11-25T06:00:10Z'),
      message('manager', '2026-11-25T05:00:00Z'),
      message('customer', '2026-11-25T04:59:00Z'),
    ];
    const now = at('2026-11-25T06:00:20Z');
    const turn = (returnedAt: Date | null) =>
      turnOf(assembleContext({ ...source(history, now), returnedAt }));

    expect(turn(at('2026-11-25T05:30:00Z'))).toContain(`\n${RETURNED_LINE}\n`);
    // Given back before the manager's last message, or never: no line.
    expect(turn(at('2026-11-25T04:00:00Z'))).not.toContain('Менеджер вернул тебе диалог');
    expect(turn(null)).not.toContain('Менеджер вернул тебе диалог');
    expect(turnOf(assembleContext(source(history, now)))).not.toContain(
      'Менеджер вернул тебе диалог',
    );
    // The AI answered since the return: the line is of one turn only.
    expect(
      returnedLine(
        [
          message('customer', '2026-11-25T07:00:00Z'),
          message('ai', '2026-11-25T06:00:30Z'),
          ...history,
        ],
        at('2026-11-25T05:30:00Z'),
      ),
    ).toEqual([]);
    // No message of the customer after the latest of the manager: nothing to answer.
    expect(returnedLine(history.slice(1), at('2026-11-25T05:30:00Z'))).toEqual([]);
    expect(RETURNED_LINE).toContain('свои прежние вопросы и предложения сам не продолжай');
  });
});
