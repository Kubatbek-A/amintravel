import { describe, expect, it } from 'vitest';
import {
  AI_REPLY_CONCURRENCY,
  AI_REPLY_QUEUE,
  aiReplyQueue,
  APP_QUEUES,
  mediaDescribeQueue,
  mediaTranscribeQueue,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

describe('the queue of the turns of the AI', () => {
  it('keeps one job waiting and one running per conversation, with the default retries', () => {
    expect(AI_REPLY_QUEUE).toBe('ai.reply');
    expect(aiReplyQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'stately',
      heartbeatSeconds: 60,
    });
    expect(queueByName(AI_REPLY_QUEUE)).toBe(aiReplyQueue);
    expect(APP_QUEUES).toContain(aiReplyQueue);
  });

  it('runs a few turns of different conversations at once in one worker, every other queue but the transcriptions and the descriptions one job', () => {
    expect(AI_REPLY_CONCURRENCY).toBe(4);
    expect(aiReplyQueue.concurrency).toBe(AI_REPLY_CONCURRENCY);
    for (const queue of APP_QUEUES) {
      if (
        queue !== aiReplyQueue &&
        queue !== mediaTranscribeQueue &&
        queue !== mediaDescribeQueue
      ) {
        expect(queue.concurrency).toBeUndefined();
      }
    }
  });
});
