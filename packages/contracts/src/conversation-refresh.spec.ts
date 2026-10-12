import { describe, expect, it } from 'vitest';
import { RefreshResponseSchema, RefreshStatusSchema } from './conversation-refresh.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';

describe('the refresh of the conversations', () => {
  it('names the refresh under way', () => {
    expect(RefreshResponseSchema.parse({ refreshId: ID })).toEqual({ refreshId: ID });
    expect(RefreshResponseSchema.safeParse({ refreshId: 'job-1' }).success).toBe(false);
  });

  it('says how it went in counts only', () => {
    const result = { conversations: 1, events: 6, messages: 6, files: 4, failed: 0 };

    expect(RefreshStatusSchema.parse({ state: 'done', result })).toEqual({ state: 'done', result });
    expect(RefreshStatusSchema.parse({ state: 'running', result: null })).toEqual({
      state: 'running',
      result: null,
    });
    expect(
      RefreshStatusSchema.safeParse({ state: 'done', result: { ...result, messages: -1 } }).success,
    ).toBe(false);
    expect(RefreshStatusSchema.safeParse({ state: 'queued', result: null }).success).toBe(false);
  });
});
