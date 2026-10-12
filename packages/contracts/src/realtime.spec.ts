import { describe, expect, it } from 'vitest';
import { RealtimeEventSchema } from './realtime.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10';

describe('the events of the live updates', () => {
  it.each([
    { type: 'conversation.updated', conversationId: ID },
    { type: 'message.created', conversationId: ID, messageId: ID, author: 'customer' },
    { type: 'message.updated', conversationId: ID, messageId: ID, author: 'ai' },
    { type: 'message.status', conversationId: ID, messageId: ID, author: 'manager' },
    { type: 'channel.status', channel: 'whatsapp' },
    { type: 'resync' },
  ])('reads $type', (event) => {
    expect(RealtimeEventSchema.parse(event)).toEqual(event);
  });

  it('keeps ids and kinds only, and refuses what it does not know', () => {
    expect(
      RealtimeEventSchema.parse({
        type: 'conversation.updated',
        conversationId: ID,
        text: 'Привет',
      }),
    ).toEqual({ type: 'conversation.updated', conversationId: ID });
    expect(RealtimeEventSchema.safeParse({ type: 'lead.created', leadId: ID }).success).toBe(false);
    expect(
      RealtimeEventSchema.safeParse({ type: 'conversation.updated', conversationId: '996555' })
        .success,
    ).toBe(false);
  });
});
