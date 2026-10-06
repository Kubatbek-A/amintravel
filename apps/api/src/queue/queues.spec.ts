import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  defineQueue,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

describe('queue registry', () => {
  it('names every queue once and routes failures to the dead-letter queue', () => {
    const names = APP_QUEUES.map((queue) => queue.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain(DEAD_LETTER_QUEUE);
    expect(names).toContain(CLEANUP_QUEUE);
    for (const queue of APP_QUEUES) {
      if (queue.name === DEAD_LETTER_QUEUE) expect(queue.options.deadLetter).toBeUndefined();
      else expect(queue.options.deadLetter).toBe(DEAD_LETTER_QUEUE);
    }
  });

  it('retries a few times with growing delays and lets a stuck job expire', () => {
    expect(QUEUE_DEFAULTS).toEqual({
      retryLimit: 3,
      retryDelay: 5,
      retryBackoff: true,
      expireInSeconds: 300,
      deadLetter: DEAD_LETTER_QUEUE,
    });
  });

  it('finds a queue by name', () => {
    expect(queueByName(CLEANUP_QUEUE)?.name).toBe(CLEANUP_QUEUE);
    expect(queueByName('no.such.queue')).toBeUndefined();
  });

  it('defines a queue with the defaults unless told otherwise', () => {
    const plain = defineQueue<{ id: string }>('test.plain', {});
    const custom = defineQueue<{ id: string }>('test.custom', { retryLimit: 0 });

    expect(plain.options).toEqual(QUEUE_DEFAULTS);
    expect(custom.options).toEqual({ ...QUEUE_DEFAULTS, retryLimit: 0 });
  });
});
