import { describe, expect, it } from 'vitest';
import { TEST_CHAT_DEADLINE_MS } from '../ai/test-chat/test-chat-runner.js';
import {
  AI_TEST_TURN_QUEUE,
  AI_TURN_EXPIRE_SECONDS,
  aiTestTurnQueue,
  APP_QUEUES,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

/** The queue of the turns of the test chat (stage 6, part 5b). */
describe('the queue of the test chat', () => {
  it('runs a turn once, within ten minutes, and forgets a finished job in an hour', () => {
    expect(AI_TEST_TURN_QUEUE).toBe('ai.test-turn');
    expect(aiTestTurnQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 0,
      deleteAfterSeconds: 60 * 60,
      // Stage 10, part 40: as a customer's turn.
      expireInSeconds: 600,
    });
    expect(TEST_CHAT_DEADLINE_MS).toBe(8 * 60_000);
    expect(TEST_CHAT_DEADLINE_MS).toBeLessThan(AI_TURN_EXPIRE_SECONDS * 1_000);
    expect(aiTestTurnQueue.concurrency).toBeUndefined();
    expect(aiTestTurnQueue.batchSize).toBeUndefined();
    expect(queueByName(AI_TEST_TURN_QUEUE)).toBe(aiTestTurnQueue);
    expect(APP_QUEUES).toContain(aiTestTurnQueue);
  });
});
