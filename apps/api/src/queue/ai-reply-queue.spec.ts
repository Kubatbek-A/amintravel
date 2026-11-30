import { describe, expect, it } from 'vitest';
import { TURN_DEADLINE_MS } from '../ai/ai-replies.js';
import {
  AI_REPLY_CONCURRENCY,
  AI_TURN_EXPIRE_SECONDS,
  AI_REPLY_QUEUE,
  aiReplyQueue,
  APP_QUEUES,
  HOTEL_LINK_CONCURRENCY,
  hotelLinkQueue,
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
      // Stage 10, part 40: a search of 90 s a room — two rooms 3 minutes — and the model.
      expireInSeconds: 600,
    });
    expect(TURN_DEADLINE_MS).toBe(8 * 60_000);
    expect(TURN_DEADLINE_MS).toBeLessThan(AI_TURN_EXPIRE_SECONDS * 1_000);
    expect(queueByName(AI_REPLY_QUEUE)).toBe(aiReplyQueue);
    expect(APP_QUEUES).toContain(aiReplyQueue);
  });

  it('runs a few turns of different conversations at once in one worker, every other queue but the transcriptions, the descriptions and the searches of links one job', () => {
    expect(AI_REPLY_CONCURRENCY).toBe(4);
    expect(aiReplyQueue.concurrency).toBe(AI_REPLY_CONCURRENCY);
    // The hotels of a list are searched side by side while the turn waits (stage 6, part 5h).
    expect(hotelLinkQueue.concurrency).toBe(HOTEL_LINK_CONCURRENCY);
    for (const queue of APP_QUEUES) {
      if (
        queue !== aiReplyQueue &&
        queue !== mediaTranscribeQueue &&
        queue !== mediaDescribeQueue &&
        queue !== hotelLinkQueue
      ) {
        expect(queue.concurrency).toBeUndefined();
      }
    }
  });
});
