import { describe, expect, it } from 'vitest';
import type { OutgoingMessages, QueueOutcome } from '../channels/outgoing-messages.js';
import type { Channel } from '../db/schema.js';
import type { SettingsService } from '../settings/settings.service.js';
import { AiReplies } from './ai-replies.js';
import type { AiRunLog } from './ai-run-log.js';
import type { AiTurnReply } from './ai-turn.js';
import type { AiTurns, TakenTurn } from './ai-turns.js';
import { ScriptedModelClient } from './scripted-model-client.js';

type Queued = Parameters<OutgoingMessages['queueReply']>[0];

/**
 * A turn of a conversation of `channel` whose model wrote `text`: what was queued to be sent and
 * stored (OutgoingMessages stores the text it is given as the message and sends that one).
 */
async function queuedOf(channel: Channel, text: string): Promise<Queued> {
  const turn: TakenTurn = {
    id: 'turn-1',
    conversationId: 'conversation-1',
    channel,
    account: 1,
    numbers: [],
    restarts: 0,
    startedAt: new Date(),
    resumed: false,
  };
  const reply: AiTurnReply = {
    runId: 'run-1',
    text,
    triggerMessageId: 'message-1',
    language: 'ru',
    steps: 1,
    handoff: null,
  };
  const queued: Queued[] = [];
  const turns = {
    take: () => Promise.resolve({ kind: 'taken', turn }),
    finishIn: () => Promise.resolve(true),
  } as unknown as AiTurns;
  const outgoing = {
    queueReply: async (
      message: Queued,
      options: { inTransaction: (tx: unknown, messageId: string) => Promise<void> },
    ): Promise<QueueOutcome> => {
      queued.push(message);
      await options.inTransaction({}, 'reply-1');
      return { outcome: 'queued', messageId: 'reply-1' };
    },
  } as unknown as OutgoingMessages;
  const runs = { finish: () => Promise.resolve(true) } as unknown as AiRunLog;
  const settings = {
    get: (key: string) =>
      Promise.resolve(key === 'ai.enabled' ? true : key === 'pace.maxRestarts' ? 2 : 0),
  } as unknown as Pick<SettingsService, 'get'>;
  const replies = new AiReplies(
    turns,
    { run: () => Promise.resolve(reply) },
    outgoing,
    runs,
    { active: () => Promise.resolve(new Map()) },
    settings,
    new ScriptedModelClient(),
    [],
    { info: () => undefined, warn: () => undefined },
  );

  expect(await replies.reply(turn.conversationId)).toEqual({ outcome: 'queued' });
  expect(queued).toHaveLength(1);
  return queued[0]!;
}

describe('the reply of the AI as the channel gets it (stage 9, part 1)', () => {
  it('takes the marks of Markdown off a reply to Instagram: the customer and the history see the same text', async () => {
    expect((await queuedOf('instagram', 'Советую *№1*')).text).toBe('Советую №1');
  });

  it('leaves a reply to WhatsApp as the model wrote it: its stars are bold there', async () => {
    expect((await queuedOf('whatsapp', 'Советую *№1*')).text).toBe('Советую *№1*');
  });
});
