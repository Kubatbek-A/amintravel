import { describe, expect, it } from 'vitest';
import type { AiHandoff } from '../conversations/system-notes.js';
import type { AiContext } from './ai-context.js';
import type { AiRunLog } from './ai-run-log.js';
import type { ToolCallResult } from './ai-tools.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
import { modelCall, modelText, ScriptedModelClient } from './scripted-model-client.js';

const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'whatsapp',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Салам' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
  language: 'ky',
  firstReply: true,
};
const LEAD: AiHandoff = { reason: 'lead', leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d16' };

/**
 * A pass of the AI over `context`: the model calls `create_lead` first when `handoff` is given (the
 * tool answers with it), then says `said`.
 */
async function replyOf(context: AiContext, options: { said: string; handoff?: AiHandoff }) {
  const model = new ScriptedModelClient(
    options.handoff === undefined
      ? [modelText(options.said)]
      : [
          modelCall('create_lead', { offer: '№1', list: null, customer_name: 'Асель' }),
          modelText(options.said),
        ],
  );
  const runs = {
    start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15'),
    spentSince: () => Promise.resolve(0),
    addResponse: () => Promise.resolve(),
    addToolCall: () => Promise.resolve(),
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
            'ai.maxToolSteps': 6,
            'ai.contextMessages': 40,
            'ai.dailyBudgetUsd': 5,
          } as Record<string, unknown>
        )[key],
      ),
  };
  const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
  const tools = {
    definitions: [],
    call: (name: string): Promise<ToolCallResult> =>
      Promise.resolve({
        name,
        input: {},
        output: { status: 'created' },
        ...(options.handoff === undefined ? {} : { handoff: options.handoff }),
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
  return {
    text: reply.text,
    handoff: reply.handoff,
    instructions: model.requests[0]?.instructions,
  };
}

/**
 * The AI gives no link to the privacy policy (stage 10, part 21; the owner, 2026-11-23: «убрать
 * совсем»): before, the code added it to the reply that made a lead (stage 6, parts 4 and 5d). The
 * same AiTurn answers WhatsApp, Instagram and the test chat.
 */
describe('the reply that makes a lead', () => {
  it('goes as the model said it, without a link to the privacy policy', async () => {
    const kyrgyz = await replyOf(CONTEXT, { said: 'Заявка оформлена.', handoff: LEAD });
    const russian = await replyOf(
      { ...CONTEXT, language: null },
      { said: 'Готово.', handoff: LEAD },
    );

    expect(kyrgyz.text).toBe('Заявка оформлена.');
    expect(kyrgyz.handoff?.reason).toBe('lead');
    expect(russian.text).toBe('Готово.');
    // The instructions of the model stay as they were: the cache of the prompt is not reset.
    expect(russian.instructions).toBe('Правила');
  });

  it('is like any other reply: a first reply carries no link either', async () => {
    expect((await replyOf(CONTEXT, { said: 'Саламатсызбы!' })).text).toBe('Саламатсызбы!');
  });
});
