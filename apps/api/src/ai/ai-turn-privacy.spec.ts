import { describe, expect, it } from 'vitest';
import type { AiHandoff } from '../conversations/system-notes.js';
import { PRIVACY_LINK_LEADS, privacyPageUrl, withPrivacyLink } from '../privacy/privacy-link.js';
import type { AiContext } from './ai-context.js';
import type { AiRunLog } from './ai-run-log.js';
import type { ToolCallResult } from './ai-tools.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
import { modelCall, modelText, ScriptedModelClient } from './scripted-model-client.js';

const PAGE = 'https://amin.example.com/privacy';
const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Салам' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
  language: 'ky',
  firstReply: true,
  privacyLinked: false,
};
const LEAD: AiHandoff = { reason: 'lead', leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d16' };

/**
 * A pass of the AI over `context`: the model calls `create_lead` first when `handoff` is given (the
 * tool answers with it), then says `said`.
 */
async function replyOf(
  context: AiContext,
  privacyUrl: string | null,
  options: { said?: string; handoff?: AiHandoff } = {},
) {
  const said = options.said ?? 'Саламатсызбы!';
  const model = new ScriptedModelClient(
    options.handoff === undefined
      ? [modelText(said)]
      : [
          modelCall('create_lead', { offer: '№1', list: null, customer_name: 'Асель' }),
          modelText(said),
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
    privacyUrl,
  );
  const reply = await turn.run(context.conversationId, { turnId: 'turn' });
  return { text: reply.text, instructions: model.requests[0]?.instructions };
}

/**
 * The link to the privacy policy (stage 6, part 4; since part 5d — not in the first reply, but
 * with the lead: the owner, 2026-10-28).
 */
describe('the privacy policy and the replies of the AI', () => {
  it('is the address of the page at the domain of the panel, or none without one', () => {
    expect(privacyPageUrl('amin.example.com')).toBe(PAGE);
    expect(privacyPageUrl(undefined)).toBeNull();
  });

  it('is not added to the first reply any more', async () => {
    const first = await replyOf(CONTEXT, PAGE);

    expect(first.text).toBe('Саламатсызбы!');
    // The instructions of the model stay as they were: the cache of the prompt is not reset.
    expect(first.instructions).toBe('Правила');
  });

  it('ends the reply that makes a lead, in the language of the customer, once', async () => {
    const lead = await replyOf(CONTEXT, PAGE, { said: 'Заявка оформлена.', handoff: LEAD });

    expect(lead.text).toBe(`Заявка оформлена.\n\n${PRIVACY_LINK_LEADS.ky} ${PAGE}`);
    expect(PRIVACY_LINK_LEADS).toEqual({
      ru: 'Как мы храним и используем ваши данные:',
      ky: 'Маалыматтарыңыз кантип сакталат жана колдонулат:',
    });
    expect(
      (await replyOf({ ...CONTEXT, language: null }, PAGE, { said: 'Готово.', handoff: LEAD }))
        .text,
    ).toBe(`Готово.\n\n${PRIVACY_LINK_LEADS.ru} ${PAGE}`);
  });

  it('is not added where a reply of the conversation has it, where this reply has it, without the domain, or without a lead', async () => {
    const linked = { ...CONTEXT, privacyLinked: true };
    expect((await replyOf(linked, PAGE, { said: 'Готово.', handoff: LEAD })).text).toBe('Готово.');
    expect((await replyOf(CONTEXT, PAGE, { said: `Политика: ${PAGE}`, handoff: LEAD })).text).toBe(
      `Политика: ${PAGE}`,
    );
    expect((await replyOf(CONTEXT, null, { said: 'Готово.', handoff: LEAD })).text).toBe('Готово.');
    const asked: AiHandoff = { reason: 'asked', topic: 'customer_asked', summary: 'Менеджера' };
    expect((await replyOf(CONTEXT, PAGE, { said: 'Зову.', handoff: asked })).text).toBe('Зову.');
    expect(withPrivacyLink('Здравствуйте!', PAGE, 'ru')).toBe(
      `Здравствуйте!\n\n${PRIVACY_LINK_LEADS.ru} ${PAGE}`,
    );
  });
});
