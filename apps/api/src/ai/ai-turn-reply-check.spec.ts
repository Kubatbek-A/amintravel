import { describe, expect, it } from 'vitest';
import type { AiContext } from './ai-context.js';
import type { AiRunLog, ToolCallRecord } from './ai-run-log.js';
import type { ToolCallResult } from './ai-tools.js';
import { AiTurn, type AiTurnLogger, checkReply, REPLY_CHECK } from './ai-turn.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from './scripted-model-client.js';

/*
 * The checks of the reply before it goes (stage 10, part 93; the owner's dialogues of 2026-12-10):
 * a date nothing of the dialogue has, a consent to a variant without a lead — written again once;
 * a consent still unanswered goes to a manager by the code.
 */

const SHOWN = 'Предложения, которые клиент видел: №1 Sea Breeze Resort, вылет 2026-12-29, 7 ночей';
const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'whatsapp',
  instructions: 'Правила',
  input: [
    { role: 'assistant', content: 'Подобрала варианты.' },
    { role: 'user', content: 'Давайте №1' },
    { role: 'developer', content: SHOWN },
  ],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
  language: 'ru',
  firstReply: false,
  turnSaid: 'Давайте №1',
  offersShown: true,
};

async function pass(context: AiContext, steps: ScriptStep[], maxSteps = 6) {
  const model = new ScriptedModelClient(steps);
  const calls: ToolCallRecord[] = [];
  const runs = {
    start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15'),
    spentSince: () => Promise.resolve(0),
    addResponse: () => Promise.resolve(),
    addToolCall: (call: ToolCallRecord) => {
      calls.push(call);
      return Promise.resolve();
    },
    replied: () => Promise.resolve(),
    fail: () => Promise.resolve(),
  } as unknown as AiRunLog;
  const settings = {
    get: (key: string) =>
      Promise.resolve(
        (
          {
            'ai.model': 'gpt-6-luna',
            'ai.effort': 'low',
            'ai.maxToolSteps': maxSteps,
            'ai.contextMessages': 40,
            'ai.dailyBudgetUsd': 5,
          } as Record<string, unknown>
        )[key],
      ),
  };
  const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
  const tools = {
    definitions: [],
    call: (name: string, args: string): Promise<ToolCallResult> =>
      Promise.resolve({
        name,
        input: JSON.parse(args || '{}') as Record<string, unknown>,
        output: { status: 'ok' },
      }),
  };
  const turn = new AiTurn(
    model,
    { build: () => Promise.resolve(context) },
    tools,
    runs,
    settings as never,
    logger,
  );
  const reply = await turn.run(context.conversationId, { turnId: 'turn' });
  return { reply, calls, requests: model.requests };
}

describe('the checks of the reply (stage 10, part 93)', () => {
  it('asks once to write again a reply of a date nobody named; the new one goes', async () => {
    const { reply, calls, requests } = await pass({ ...CONTEXT, turnSaid: 'А когда вылет?' }, [
      modelText('Вылет 31 декабря, 7 ночей.'),
      modelText('Вылет 29 декабря, 7 ночей.'),
    ]);
    expect(reply.text).toBe('Вылет 29 декабря, 7 ночей.');
    expect(reply.handoff).toBeNull();
    expect(calls.map((call) => [call.name, call.output])).toEqual([
      [REPLY_CHECK, { status: 'dates_unknown', dates: ['12-31'], rewritten: true }],
    ]);
    expect(JSON.stringify(requests[1]!.input)).toContain('31.12');
  });

  it('reads no consent in a new condition of the search: the reply goes, no manager (final review)', async () => {
    const { reply, calls } = await pass({ ...CONTEXT, turnSaid: 'Давайте 10 ночей' }, [
      modelText('Подобрала варианты на 10 ночей.'),
    ]);
    expect(reply.handoff).toBeNull();
    expect(calls).toEqual([]);
  });

  it('lets the reply name the dates the pass searched: «горящие» from tomorrow (final review)', async () => {
    const { reply, calls } = await pass({ ...CONTEXT, turnSaid: 'Горящие туры в Турцию есть' }, [
      modelCall('search_tours', {
        country: 'Турция',
        check_in_from: '2026-12-11',
        check_in_to: '2026-12-25',
      }),
      modelText('Смотрю вылеты с 11 по 25 декабря.'),
    ]);
    expect(reply.text).toBe('Смотрю вылеты с 11 по 25 декабря.');
    expect(calls.map((call) => call.name)).toEqual(['search_tours']);
  });

  it('lets the second reply go as it is, the check recorded', async () => {
    const { reply, calls } = await pass({ ...CONTEXT, turnSaid: 'А когда вылет?' }, [
      modelText('Вылет 31 декабря.'),
      modelText('Вылет 31 декабря.'),
    ]);
    expect(reply.text).toBe('Вылет 31 декабря.');
    expect(calls.map((call) => call.output?.['rewritten'])).toEqual([true, false]);
  });

  it('asks a lead of a consent answered with more of the search; still none — the manager gets it', async () => {
    const answered = await pass(CONTEXT, [
      modelText('Отличный выбор! Могу подобрать ещё варианты.'),
      modelText('Отлично! Как к вам обращаться? Оформлю заявку.'),
    ]);
    expect(answered.reply.handoff).toBeNull();
    expect(answered.calls[0]!.output).toMatchObject({ status: 'consent_unanswered' });
    expect(JSON.stringify(answered.requests[1]!.input)).toContain('create_lead');

    const ignored = await pass(CONTEXT, [
      modelText('Отличный выбор! Уточнит менеджер.'),
      modelText('Отличный выбор! Уточнит менеджер.'),
    ]);
    expect(ignored.reply.handoff).toEqual({
      reason: 'asked',
      topic: 'customer_asked',
      summary:
        'Клиент согласился на вариант («Давайте №1»), а заявка не оформлена: оформите бронь.',
    });
  });

  it('passes a consent with a lead made, with the question of the name, without offers shown', async () => {
    const lead = await pass(CONTEXT, [
      modelCall('create_lead', { offer: '№1', list: null, customer_name: 'Асель' }),
      modelText('Заявка оформлена, менеджер свяжется.'),
    ]);
    expect(lead.calls.map((call) => call.name)).toEqual(['create_lead']);
    expect(
      checkReply('Подобрала ещё', {
        said: 'Давайте №1',
        offersShown: false,
        called: [],
        handoff: false,
        known: '',
      }),
    ).toBeUndefined();
  });

  it('takes a lead of an excursion tour as the answer of a consent; the dates of its tools are known (stage 10, part 97)', () => {
    const output = {
      status: 'found',
      tours: [{ tour: 'Великолепный век', dates: [{ date: '02.01.2027', price_from: '599 USD' }] }],
    };
    expect(
      checkReply('Заявка оформлена, менеджер свяжется.', {
        said: 'Беру Великолепный век',
        offersShown: true,
        called: ['create_excursion_lead'],
        handoff: true,
        known: '',
      }),
    ).toBeUndefined();
    expect(
      checkReply('Великолепный век: вылет 2 января, от 599 USD на человека.', {
        said: 'Когда ближайший вылет?',
        offersShown: true,
        called: ['search_excursion_tours'],
        handoff: false,
        known: JSON.stringify(output),
      }),
    ).toBeUndefined();
    expect(
      checkReply('Великолепный век: вылет 3 января.', {
        said: 'Когда ближайший вылет?',
        offersShown: true,
        called: ['search_excursion_tours'],
        handoff: false,
        known: JSON.stringify(output),
      }),
    ).toMatchObject({ code: 'dates_unknown', dates: ['01-03'] });
    expect(
      checkReply('Отличный выбор!', {
        said: 'Беру Великолепный век',
        offersShown: true,
        called: [],
        handoff: false,
        known: '',
      }),
    ).toMatchObject({ code: 'consent_unanswered' });
  });

  it('hands the consent over at once when no request is left for a new reply', async () => {
    const { reply } = await pass(CONTEXT, [modelText('Отличный выбор!')], 1);
    expect(reply.handoff).toMatchObject({ reason: 'asked', topic: 'customer_asked' });
  });
});
