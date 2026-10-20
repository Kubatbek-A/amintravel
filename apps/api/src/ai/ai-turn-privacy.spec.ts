import { describe, expect, it } from 'vitest';
import { PRIVACY_LINK_LEADS, privacyPageUrl, withPrivacyLink } from '../privacy/privacy-link.js';
import type { AiContext } from './ai-context.js';
import type { AiRunLog } from './ai-run-log.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
import { modelText, ScriptedModelClient } from './scripted-model-client.js';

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
};

/** A pass of the AI that answers at once with `said`, over `context`. */
async function replyOf(context: AiContext, privacyUrl: string | null, said = 'Саламатсызбы!') {
  const model = new ScriptedModelClient([modelText(said)]);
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
  const turn = new AiTurn(
    model,
    { build: () => Promise.resolve(context) },
    { definitions: [], call: () => Promise.reject(new Error('no tool')) },
    runs,
    settings as never,
    logger,
    privacyUrl,
  );
  const reply = await turn.run(context.conversationId, { turnId: 'turn' });
  return { text: reply.text, instructions: model.requests[0]?.instructions };
}

/** The link to the privacy policy in the first reply of a conversation (stage 6, part 4). */
describe('the privacy policy in the first reply', () => {
  it('is the address of the page at the domain of the panel, or none without one', () => {
    expect(privacyPageUrl('amin.example.com')).toBe(PAGE);
    expect(privacyPageUrl(undefined)).toBeNull();
  });

  it('ends the first reply, in the language of the customer, once', async () => {
    const first = await replyOf(CONTEXT, PAGE);

    expect(first.text).toBe(`Саламатсызбы!\n\n${PRIVACY_LINK_LEADS.ky} ${PAGE}`);
    expect(PRIVACY_LINK_LEADS).toEqual({
      ru: 'Как мы храним и используем ваши данные:',
      ky: 'Маалыматтарыңыз кантип сакталат жана колдонулат:',
    });
    // The instructions of the model stay as they were: the cache of the prompt is not reset.
    expect(first.instructions).toBe('Правила');
    expect((await replyOf({ ...CONTEXT, language: null }, PAGE)).text).toBe(
      `Саламатсызбы!\n\n${PRIVACY_LINK_LEADS.ru} ${PAGE}`,
    );
  });

  it('is not added to a later reply, without the domain, or where the reply has it already', async () => {
    expect((await replyOf({ ...CONTEXT, firstReply: false }, PAGE)).text).toBe('Саламатсызбы!');
    expect((await replyOf(CONTEXT, null)).text).toBe('Саламатсызбы!');
    expect((await replyOf(CONTEXT, PAGE, `Политика: ${PAGE}`)).text).toBe(`Политика: ${PAGE}`);
    expect(withPrivacyLink('Здравствуйте!', PAGE, 'ru')).toBe(
      `Здравствуйте!\n\n${PRIVACY_LINK_LEADS.ru} ${PAGE}`,
    );
  });
});
