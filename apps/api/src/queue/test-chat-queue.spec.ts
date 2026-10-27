import { describe, expect, it } from 'vitest';
import {
  AI_TEST_TURN_QUEUE,
  aiTestTurnQueue,
  APP_QUEUES,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

/** The queue of the turns of the test chat (stage 6, part 5b). */
describe('the queue of the test chat', () => {
  it('runs a turn once, within five minutes, and forgets a finished job in an hour', () => {
    expect(AI_TEST_TURN_QUEUE).toBe('ai.test-turn');
    expect(aiTestTurnQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 0,
      deleteAfterSeconds: 60 * 60,
    });
    expect(aiTestTurnQueue.concurrency).toBeUndefined();
    expect(aiTestTurnQueue.batchSize).toBeUndefined();
    expect(queueByName(AI_TEST_TURN_QUEUE)).toBe(aiTestTurnQueue);
    expect(APP_QUEUES).toContain(aiTestTurnQueue);
  });
});
