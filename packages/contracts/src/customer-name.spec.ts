import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_NAME_MAX,
  CustomerNameRequestSchema,
  UnreadConversationsSchema,
} from './conversations.js';

/** The name a manager gives a customer, and the badge of «Диалоги» (stage 5, part 6c). */
describe('the name of a customer and the unread conversations', () => {
  it('takes a name trimmed, on one line, of at most 100 characters; an empty one clears it', () => {
    expect(CustomerNameRequestSchema.parse({ name: '  Айгуль (Анталья)  ' })).toEqual({
      name: 'Айгуль (Анталья)',
    });
    expect(CustomerNameRequestSchema.parse({ name: '   ' })).toEqual({ name: '' });
    expect(CustomerNameRequestSchema.safeParse({ name: 'а'.repeat(101) }).success).toBe(false);
    expect(CustomerNameRequestSchema.safeParse({ name: 'Айгуль\tАнталья' }).success).toBe(false);
    expect(CustomerNameRequestSchema.safeParse({ name: null }).success).toBe(false);
    expect(CUSTOMER_NAME_MAX).toBe(100);
  });

  it('counts the unread conversations as a whole number', () => {
    expect(UnreadConversationsSchema.parse({ conversations: 3 })).toEqual({ conversations: 3 });
    expect(UnreadConversationsSchema.safeParse({ conversations: -1 }).success).toBe(false);
    expect(UnreadConversationsSchema.safeParse({ conversations: 1.5 }).success).toBe(false);
  });
});
