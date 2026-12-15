import { followUpToday, type SettingKey, settingDefinition, shiftDay } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { AiTools, FOLLOW_UP_SET } from './ai-tools.js';
import { NOT_REPEATED } from './ai-turn.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };

type Set = [string, { reason: string; dueOn: string; approx: boolean; note: string | null }];

/** The tools whose store keeps the follow-ups in `set`; without a store — the test chat. */
const toolsSetting = (set?: Set[]) =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: unused, current: unused },
    settings,
    set === undefined
      ? { create: unused }
      : {
          create: unused,
          followUp: (conversationId: string, input: Set[1]) => {
            set.push([conversationId, input]);
            return Promise.resolve();
          },
        },
    { active: () => Promise.resolve(new Map()) },
  );

/*
 * Stage 10, part 107 (the owner: «что у нас происходит с клиентами которые говорят я подумаю … или
 * напишу позже»; «Пишет менеджер»): the bot sets a follow-up of the calendar; the day is the code's.
 */
describe('a follow-up the bot sets (stage 10, part 107)', () => {
  it('sets the day of the customer’s words and tells the model not to tell the customer', async () => {
    const set: Set[] = [];

    const result = await toolsSetting(set).call(
      'set_follow_up',
      JSON.stringify({
        reason: 'will_write',
        when: 'через три дня',
        date: null,
        note: '  Думает над Rixos, посоветуется с мужем ',
      }),
      context,
    );

    const dueOn = shiftDay(followUpToday(), 3);
    expect(result.error).toBeUndefined();
    expect(result.handoff).toBeUndefined();
    expect(result.output).toEqual({
      status: 'set',
      due_on: dueOn,
      approx: false,
      message: FOLLOW_UP_SET,
    });
    expect(set).toEqual([
      [
        context.conversationId,
        {
          reason: 'will_write',
          dueOn,
          approx: false,
          note: 'Думает над Rixos, посоветуется с мужем',
        },
      ],
    ]);
    expect(FOLLOW_UP_SET).toContain('не обещай написать первым');
  });

  it('«подумаю» without a day — in two days; empty words are none', async () => {
    const set: Set[] = [];

    await toolsSetting(set).call(
      'set_follow_up',
      JSON.stringify({ reason: 'thinking', when: null, date: null, note: '  ' }),
      context,
    );

    expect(set).toEqual([
      [
        context.conversationId,
        { reason: 'thinking', dueOn: shiftDay(followUpToday(), 2), approx: false, note: null },
      ],
    ]);
  });

  it('writes nothing without a store (the test chat), and answers the same', async () => {
    const result = await toolsSetting().call(
      'set_follow_up',
      JSON.stringify({ reason: 'thinking', when: 'после зарплаты', date: null, note: null }),
      context,
    );

    expect(result.output).toMatchObject({ status: 'set', approx: true });
  });

  it('refuses a reason the bot does not set', async () => {
    const result = await toolsSetting([]).call(
      'set_follow_up',
      JSON.stringify({ reason: 'silent', when: null, date: null, note: null }),
      context,
    );

    expect(result.error).toBe('bad_request: reason');
  });

  it('comes last, is never answered again by the pass, and the rules tell when to call it', () => {
    const tools = toolsSetting([]);

    expect(tools.definitions.at(-1)!.name).toBe('set_follow_up');
    expect(tools.definitions.at(-1)!.description).toContain('Клиенту об отметке не пиши');
    expect(NOT_REPEATED.has('set_follow_up')).toBe(true);
    expect(AI_RULES).toContain('вызови set_follow_up');
    expect(AI_RULES).toContain('не обещай написать первым');
  });
});
