import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  MEDIA_DESCRIBE_CONCURRENCY,
  MEDIA_DESCRIBE_QUEUE,
  mediaDescribeQueue,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

describe('the queue of the descriptions of photos', () => {
  it('describes a photo once at a time, retried twice soon after, a minute an attempt', () => {
    expect(MEDIA_DESCRIBE_QUEUE).toBe('media.describe');
    expect(mediaDescribeQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 2,
      retryDelay: 3,
      expireInSeconds: 60,
    });
    expect(queueByName(MEDIA_DESCRIBE_QUEUE)).toBe(mediaDescribeQueue);
    expect(APP_QUEUES).toContain(mediaDescribeQueue);
  });

  it('runs two at once in one worker: they wait on OpenAI, each with its photo in memory', () => {
    expect(MEDIA_DESCRIBE_CONCURRENCY).toBe(2);
    expect(mediaDescribeQueue.concurrency).toBe(2);
  });
});
