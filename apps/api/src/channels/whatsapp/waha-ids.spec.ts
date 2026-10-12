import { describe, expect, it } from 'vitest';
import { canonicalMessageId, chatIdOf, chatOf, isOwnChat, isSelfChat } from './waha-ids.js';

describe('WhatsApp chat ids', () => {
  it('reads a person by number, with either server and with a device', () => {
    expect(chatOf('996555123456@c.us')).toEqual({ kind: 'phone', number: '996555123456' });
    expect(chatOf('996555123456@s.whatsapp.net')).toEqual({
      kind: 'phone',
      number: '996555123456',
    });
    expect(chatOf('996555123456:12@s.whatsapp.net')).toEqual({
      kind: 'phone',
      number: '996555123456',
    });
  });

  it('reads a person by LID', () => {
    expect(chatOf('123456789012345@lid')).toEqual({ kind: 'lid', lid: '123456789012345' });
    expect(chatOf('123456789012345:3@lid')).toEqual({ kind: 'lid', lid: '123456789012345' });
  });

  it.each([
    ['120363012345678901@g.us', 'group'],
    ['996555123456-1600000000@g.us', 'group'],
    ['status@broadcast', 'status'],
    ['120363012345678901@newsletter', 'newsletter'],
    ['1600000000@broadcast', 'broadcast'],
  ] as const)('never takes %s for a person', (chatId, kind) => {
    expect(chatOf(chatId)).toEqual({ kind });
  });

  it.each([
    '0555123456@c.us',
    '996@c.us',
    '9965551234567890@c.us',
    '996555123456',
    '996555123456@c.us ',
    '+996555123456@c.us',
    'abc@c.us',
    '',
  ])('does not take %j for a number', (chatId) => {
    expect(chatOf(chatId)).toEqual({ kind: 'unknown' });
  });
});

describe('the canonical id of a WhatsApp message', () => {
  it('cuts the chat off the serialized id, whichever chat names it', () => {
    expect(canonicalMessageId('false_996555123456@c.us_3EB0C431C2E4D5F6A7B8')).toBe(
      '3EB0C431C2E4D5F6A7B8',
    );
    expect(canonicalMessageId('false_123456789012345@lid_3EB0C431C2E4D5F6A7B8')).toBe(
      '3EB0C431C2E4D5F6A7B8',
    );
  });

  it('gives our own message, which comes back as true_…, the id it was sent with', () => {
    expect(canonicalMessageId('true_996555123456@c.us_3EB0AABBCCDDEEFF0011')).toBe(
      '3EB0AABBCCDDEEFF0011',
    );
    expect(canonicalMessageId('3EB0AABBCCDDEEFF0011')).toBe('3EB0AABBCCDDEEFF0011');
  });

  it('cuts the participant of a group message too', () => {
    expect(canonicalMessageId('false_120363012345678901@g.us_3EB0C431_996555123456@c.us')).toBe(
      '3EB0C431',
    );
  });

  it.each([
    '',
    'true_',
    'maybe_996555123456@c.us_3EB0C431',
    'false_996555123456@c.us_',
    'false_996555123456_3EB0C431',
    'false_996555123456@c.us_3EB0-C431',
    '3EB0 C431',
    'x'.repeat(129),
  ])('knows no canonical form of %j', (id) => {
    expect(canonicalMessageId(id)).toBeUndefined();
  });
});

describe('the chat of a message', () => {
  it("is the other party: `from` of the customer's message, `to` of ours", () => {
    expect(
      chatIdOf({ id: '3EB0AA', from: '996555123456@c.us', to: '996700000001@c.us', fromMe: false }),
    ).toBe('996555123456@c.us');
    expect(
      chatIdOf({ id: '3EB0AA', from: '996700000001@c.us', to: '996555123456@c.us', fromMe: true }),
    ).toBe('996555123456@c.us');
  });

  it('is the chat the id names where GOWS leaves the side empty, never the account', () => {
    expect(
      chatIdOf({
        id: 'true_996555123456@c.us_3EB0AA',
        from: '996700000001@c.us',
        to: null,
        fromMe: true,
      }),
    ).toBe('996555123456@c.us');
    expect(chatIdOf({ id: 'false_123456789012345@lid_3EB0AA', from: null, fromMe: false })).toBe(
      '123456789012345@lid',
    );
    expect(
      chatIdOf({ id: 'true_120363012345678901@g.us_3EB0AA_996555123456@c.us', fromMe: true }),
    ).toBe('120363012345678901@g.us');
  });

  it('is none when neither a side nor the id names it', () => {
    expect(
      chatIdOf({ id: '3EB0AA', from: '996700000001@c.us', to: null, fromMe: true }),
    ).toBeUndefined();
    expect(chatIdOf({ to: '', fromMe: true })).toBeUndefined();
    expect(chatIdOf({ id: null, from: null, fromMe: false })).toBeUndefined();
  });
});

describe("the connected account's own chat", () => {
  const me = { id: '996700000001@c.us', lid: '100000000000009@lid' };

  it('is its number and its LID, with or without a device', () => {
    expect(isOwnChat(chatOf('996700000001@c.us'), me)).toBe(true);
    expect(isOwnChat(chatOf('996700000001:3@s.whatsapp.net'), me)).toBe(true);
    expect(isOwnChat(chatOf('100000000000009@lid'), me)).toBe(true);
    expect(isOwnChat(chatOf('996700000001@c.us'), { id: '996700000001:12@s.whatsapp.net' })).toBe(
      true,
    );
  });

  it('is no other chat, and none when the event does not name the account', () => {
    expect(isOwnChat(chatOf('996555123456@c.us'), me)).toBe(false);
    expect(isOwnChat(chatOf('123456789012345@lid'), me)).toBe(false);
    expect(isOwnChat(chatOf('120363012345678901@g.us'), me)).toBe(false);
    expect(isOwnChat(chatOf('996700000001@c.us'), undefined)).toBe(false);
    expect(isOwnChat(chatOf('996700000001@c.us'), { id: null, lid: null })).toBe(false);
  });
});

describe("the account's chat with itself, by a message of it", () => {
  const contact = { number: '996700000001', lid: '100000000000009' };
  const ours = (from: string | null) => ({ fromMe: true, from });

  it('is our own message from the very contact of the chat, by number or by LID', () => {
    expect(isSelfChat(ours('996700000001@c.us'), contact)).toBe(true);
    expect(isSelfChat(ours('996700000001:3@s.whatsapp.net'), contact)).toBe(true);
    expect(isSelfChat(ours('100000000000009@lid'), contact)).toBe(true);
  });

  it("is no customer's message, no other contact, and none without a side", () => {
    expect(isSelfChat({ fromMe: false, from: '996700000001@c.us' }, contact)).toBe(false);
    expect(isSelfChat(ours('996555123456@c.us'), contact)).toBe(false);
    expect(isSelfChat(ours('100000000000009@lid'), { number: '996700000001' })).toBe(false);
    expect(isSelfChat(ours('100000000000009@lid'), { ...contact, lid: null })).toBe(false);
    expect(isSelfChat(ours(''), contact)).toBe(false);
    expect(isSelfChat(ours(null), contact)).toBe(false);
  });
});
