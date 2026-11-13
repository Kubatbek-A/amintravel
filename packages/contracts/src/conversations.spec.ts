import { describe, expect, it } from 'vitest';
import {
  ConversationsQuerySchema,
  EditRequestSchema,
  REPLY_MAX_LENGTH,
  ReplyRequestSchema,
} from './conversations.js';

describe('the requests of the «Диалоги» section', () => {
  it('lists the open conversations unless a list is asked for, and no list it does not have', () => {
    expect(ConversationsQuerySchema.parse({})).toEqual({ filter: 'open' });
    expect(ConversationsQuerySchema.parse({ filter: 'mine' })).toEqual({ filter: 'mine' });
    expect(ConversationsQuerySchema.safeParse({ filter: 'all' }).success).toBe(false);
    expect(ConversationsQuerySchema.safeParse({ before: '1' }).success).toBe(false);
  });

  it('searches by a part of a name or a number, in one channel if asked', () => {
    expect(ConversationsQuerySchema.parse({ q: '  Айгуль ', channel: 'instagram' })).toEqual({
      filter: 'open',
      q: 'Айгуль',
      channel: 'instagram',
    });
    expect(ConversationsQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
    expect(ConversationsQuerySchema.safeParse({ q: 'x'.repeat(101) }).success).toBe(false);
    expect(ConversationsQuerySchema.safeParse({ channel: 'telegram' }).success).toBe(false);
  });

  it('takes a reply without the spaces around it, neither empty nor too long', () => {
    expect(ReplyRequestSchema.parse({ text: '  Добрый день!\n' })).toEqual({
      text: 'Добрый день!',
    });
    expect(ReplyRequestSchema.safeParse({ text: ' \n ' }).success).toBe(false);
    expect(ReplyRequestSchema.safeParse({ text: 'а'.repeat(REPLY_MAX_LENGTH) }).success).toBe(true);
    expect(ReplyRequestSchema.safeParse({ text: 'а'.repeat(REPLY_MAX_LENGTH + 1) }).success).toBe(
      false,
    );
  });

  it('takes the message a reply quotes by its id, and nothing else for it', () => {
    const replyToId = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
    expect(ReplyRequestSchema.parse({ text: 'Да', replyToId })).toEqual({ text: 'Да', replyToId });
    expect(ReplyRequestSchema.safeParse({ text: 'Да', replyToId: '3EB0AA' }).success).toBe(false);
  });

  it('takes the new text of an edit as it takes a reply', () => {
    expect(EditRequestSchema.parse({ text: ' Тур в Анталью \n' })).toEqual({
      text: 'Тур в Анталью',
    });
    expect(EditRequestSchema.safeParse({ text: '  ' }).success).toBe(false);
    expect(EditRequestSchema.safeParse({ text: 'а'.repeat(REPLY_MAX_LENGTH + 1) }).success).toBe(
      false,
    );
  });
});
