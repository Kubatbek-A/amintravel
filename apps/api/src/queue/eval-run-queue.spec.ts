import { describe, expect, it } from 'vitest';
import {
  AI_EVAL_RUN_QUEUE,
  aiEvalRunQueue,
  APP_QUEUES,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

/** The queue of the runs of the check from the panel (stage 10, part 10). */
describe('the queue of the runs of the check', () => {
  it('runs a run once, within two hours, one at a time, and forgets a finished job in a day', () => {
    expect(AI_EVAL_RUN_QUEUE).toBe('ai.eval-run');
    expect(aiEvalRunQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 0,
      expireInSeconds: 2 * 60 * 60,
      deleteAfterSeconds: 24 * 60 * 60,
    });
    expect(aiEvalRunQueue.concurrency).toBeUndefined();
    expect(queueByName(AI_EVAL_RUN_QUEUE)).toBe(aiEvalRunQueue);
    expect(APP_QUEUES).toContain(aiEvalRunQueue);
  });
});
