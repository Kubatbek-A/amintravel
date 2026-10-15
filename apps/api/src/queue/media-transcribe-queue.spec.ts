import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  MEDIA_TRANSCRIBE_CONCURRENCY,
  MEDIA_TRANSCRIBE_QUEUE,
  mediaTranscribeQueue,
  QUEUE_DEFAULTS,
  queueByName,
} from './queues.js';

describe('the queue of the transcriptions', () => {
  it('transcribes a voice message once at a time, retried twice soon after, two minutes an attempt', () => {
    expect(MEDIA_TRANSCRIBE_QUEUE).toBe('media.transcribe');
    expect(mediaTranscribeQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 2,
      retryDelay: 3,
      expireInSeconds: 120,
    });
    expect(queueByName(MEDIA_TRANSCRIBE_QUEUE)).toBe(mediaTranscribeQueue);
    expect(APP_QUEUES).toContain(mediaTranscribeQueue);
  });

  it('runs two at once in one worker: they wait on OpenAI, each with its file in memory', () => {
    expect(MEDIA_TRANSCRIBE_CONCURRENCY).toBe(2);
    expect(mediaTranscribeQueue.concurrency).toBe(2);
  });
});
