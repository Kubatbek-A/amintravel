import { describe, expect, it } from 'vitest';
import type { InstagramConversation, InstagramConversationMessage } from './instagram-client.js';
import { InstagramPolling, POLL_LOOKBACK_MS } from './instagram-poller.js';

const ACCOUNT = '17841400000000001';
const LISTED = '9000000000000002';
const OTHER = '9000000000000003';
const START = Date.parse('2026-11-09T07:30:00Z');

/** A fake Conversations API and store: what was asked and what was kept. */
function setup(allowedUsernames: 'all' | readonly string[] = ['second.account']) {
  let now = START;
  const conversations: InstagramConversation[] = [];
  const messages = new Map<string, InstagramConversationMessage[]>();
  const read: string[] = [];
  const kept = new Map<string, Record<string, unknown>>();
  const polling = new InstagramPolling({
    accountId: ACCOUNT,
    allowedUsernames,
    client: {
      conversations: () => Promise.resolve(conversations),
      conversationMessages: (id) => {
        read.push(id);
        return Promise.resolve(messages.get(id) ?? []);
      },
    },
    store: (sourceId, payload) => {
      if (kept.has(sourceId)) return Promise.resolve(false);
      kept.set(sourceId, payload);
      return Promise.resolve(true);
    },
    now: () => now,
  });
  return {
    polling,
    conversations,
    messages,
    read,
    kept,
    tick: (ms: number) => {
      now += ms;
    },
  };
}

const signal = new AbortController().signal;

describe('InstagramPolling', () => {
  it("takes a listed person's new texts only, as the webhook's event", async () => {
    const t = setup();
    t.conversations.push(
      {
        id: 'c-listed',
        updatedTime: START + 5_000,
        participants: [
          { id: ACCOUNT, username: 'owner' },
          { id: LISTED, username: 'Second.Account' },
        ],
      },
      {
        id: 'c-other',
        updatedTime: START + 5_000,
        participants: [
          { id: ACCOUNT, username: 'owner' },
          { id: OTHER, username: 'someone.else' },
        ],
      },
    );
    t.messages.set('c-listed', [
      { id: 'm-own', from: { id: ACCOUNT }, createdTime: START + 5_000, text: 'from the phone' },
      { id: 'm-photo', from: { id: LISTED }, createdTime: START + 4_000 },
      { id: 'm-new', from: { id: LISTED }, createdTime: START + 3_000, text: 'Hello' },
      {
        id: 'm-old',
        from: { id: LISTED },
        createdTime: START - POLL_LOOKBACK_MS - 1_000,
        text: 'before the start',
      },
    ]);

    await expect(t.polling.round(signal)).resolves.toEqual({ read: 1, stored: 1, repeated: 0 });
    expect(t.read).toEqual(['c-listed']);
    expect([...t.kept.keys()]).toEqual(['m-new']);
    expect(t.kept.get('m-new')).toEqual({
      object: 'instagram',
      entry: [
        {
          id: ACCOUNT,
          time: START,
          messaging: [
            {
              sender: { id: LISTED },
              recipient: { id: ACCOUNT },
              timestamp: START + 3_000,
              message: { mid: 'm-new', text: 'Hello' },
              aminUsername: 'second.account',
            },
          ],
        },
      ],
    });
  });

  it('reads a conversation again only when it changed, past its watermark', async () => {
    const t = setup();
    const conversation: InstagramConversation = {
      id: 'c-listed',
      updatedTime: START + 1_000,
      participants: [{ id: LISTED, username: 'second.account' }],
    };
    t.conversations.push(conversation);
    t.messages.set('c-listed', [
      { id: 'm-1', from: { id: LISTED }, createdTime: START + 1_000, text: 'one' },
    ]);
    await t.polling.round(signal);

    // Nothing changed: no call for the messages.
    await expect(t.polling.round(signal)).resolves.toEqual({ read: 0, stored: 0, repeated: 0 });
    expect(t.read).toEqual(['c-listed']);

    // A new message: only it is stored; the one of the watermark's second is already kept.
    t.tick(10_000);
    conversation.updatedTime = START + 9_000;
    t.messages.set('c-listed', [
      { id: 'm-2', from: { id: LISTED }, createdTime: START + 9_000, text: 'two' },
      { id: 'm-1', from: { id: LISTED }, createdTime: START + 1_000, text: 'one' },
    ]);
    await expect(t.polling.round(signal)).resolves.toEqual({ read: 1, stored: 1, repeated: 1 });
    expect([...t.kept.keys()]).toEqual(['m-1', 'm-2']);
  });

  it('takes everyone of a one-to-one conversation with `*`, with or without a username', async () => {
    const t = setup('all');
    t.conversations.push(
      {
        id: 'c-named',
        updatedTime: START + 5_000,
        participants: [
          { id: ACCOUNT, username: 'owner' },
          { id: OTHER, username: 'Someone.Else' },
        ],
      },
      {
        id: 'c-nameless',
        updatedTime: START + 5_000,
        participants: [{ id: ACCOUNT, username: 'owner' }, { id: LISTED }],
      },
      {
        id: 'c-group',
        updatedTime: START + 5_000,
        participants: [{ id: ACCOUNT }, { id: OTHER }, { id: LISTED }],
      },
      { id: 'c-alone', updatedTime: START + 5_000, participants: [{ id: ACCOUNT }] },
    );
    t.messages.set('c-named', [
      { id: 'm-named', from: { id: OTHER }, createdTime: START + 1_000, text: 'Hi' },
    ]);
    t.messages.set('c-nameless', [
      { id: 'm-own', from: { id: ACCOUNT }, createdTime: START + 2_000, text: 'our reply' },
      { id: 'm-nameless', from: { id: LISTED }, createdTime: START + 1_000, text: 'Hey' },
    ]);
    t.messages.set('c-group', [
      { id: 'm-group', from: { id: OTHER }, createdTime: START + 1_000, text: 'all of us' },
    ]);

    await expect(t.polling.round(signal)).resolves.toEqual({ read: 2, stored: 2, repeated: 0 });
    expect(t.read).toEqual(['c-named', 'c-nameless']);
    expect([...t.kept.keys()]).toEqual(['m-named', 'm-nameless']);
    const itemOf = (id: string) =>
      (t.kept.get(id) as { entry: { messaging: Record<string, unknown>[] }[] }).entry[0]!
        .messaging[0];
    expect(itemOf('m-named')).toMatchObject({
      sender: { id: OTHER },
      aminUsername: 'someone.else',
    });
    expect(itemOf('m-nameless')).toEqual({
      sender: { id: LISTED },
      recipient: { id: ACCOUNT },
      timestamp: START + 1_000,
      message: { mid: 'm-nameless', text: 'Hey' },
    });
  });
});
