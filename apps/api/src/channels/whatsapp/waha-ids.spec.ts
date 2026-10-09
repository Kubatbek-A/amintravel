import { describe, expect, it } from 'vitest';
import { canonicalMessageId, chatOf } from './waha-ids.js';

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
