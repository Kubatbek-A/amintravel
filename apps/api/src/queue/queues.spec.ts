import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  APP_SCHEDULES,
  CATALOG_SYNC_ALL_QUEUE,
  CATALOG_SYNC_CRON,
  CATALOG_SYNC_QUEUE,
  bookingPhotosQueue,
  catalogSyncQueue,
  CHANNEL_JOB_KEY,
  CHANNEL_RECONCILE_QUEUE,
  CHANNEL_WATCHDOG_CRON,
  CHANNEL_WATCHDOG_QUEUE,
  channelReconcileQueue,
  channelWatchdogQueue,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  defineQueue,
  MEDIA_FETCH_QUEUE,
  mediaFetchQueue,
  MESSAGE_SEND_QUEUE,
  messageSendQueue,
  QUEUE_DEFAULTS,
  queueByName,
  WEBHOOK_PROCESS_BATCH,
  WEBHOOK_PROCESS_QUEUE,
  webhookProcessQueue,
  WHATSAPP_CONTACTS_CRON,
  WHATSAPP_CONTACTS_KEY,
  WHATSAPP_CONTACTS_QUEUE,
  whatsappContactsQueue,
} from './queues.js';

describe('queue registry', () => {
  it('names every queue once and routes failures to the dead-letter queue', () => {
    const names = APP_QUEUES.map((queue) => queue.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain(DEAD_LETTER_QUEUE);
    expect(names).toContain(CLEANUP_QUEUE);
    expect(names).toContain(CATALOG_SYNC_QUEUE);
    expect(names).toContain(CATALOG_SYNC_ALL_QUEUE);
    expect(names).toContain(WEBHOOK_PROCESS_QUEUE);
    expect(names).toContain(MESSAGE_SEND_QUEUE);
    expect(names).toContain(MEDIA_FETCH_QUEUE);
    expect(names).toContain(WHATSAPP_CONTACTS_QUEUE);
    expect(names).toContain(CHANNEL_WATCHDOG_QUEUE);
    expect(names).toContain(CHANNEL_RECONCILE_QUEUE);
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

  it('runs one catalog sync per supplier at a time, up to three hours with a heartbeat, retrying slowly', () => {
    expect(catalogSyncQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 3 * 60 * 60,
      heartbeatSeconds: 60,
      retryDelay: 300,
    });
  });

  it('runs the night of Booking photos alone, up to seven hours and ten minutes, with a heartbeat and no retry', () => {
    expect(bookingPhotosQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: 7 * 60 * 60 + 10 * 60,
      heartbeatSeconds: 60,
    });
  });

  it('syncs every catalog once a day, at night in Bishkek', () => {
    expect(APP_SCHEDULES).toContainEqual({
      queue: CATALOG_SYNC_ALL_QUEUE,
      cron: CATALOG_SYNC_CRON,
    });
    expect(CATALOG_SYNC_CRON).toBe('0 22 * * *');
  });

  it('reads a channel event within a minute, retrying with the defaults', () => {
    expect(webhookProcessQueue.options).toEqual({ ...QUEUE_DEFAULTS, expireInSeconds: 60 });
  });

  it('reads the channel events 25 at a time, and takes every other queue one job at a time', () => {
    expect(webhookProcessQueue.batchSize).toBe(WEBHOOK_PROCESS_BATCH);
    expect(WEBHOOK_PROCESS_BATCH).toBe(25);
    expect(
      APP_QUEUES.filter((queue) => queue.batchSize !== undefined).map((queue) => queue.name),
    ).toEqual([WEBHOOK_PROCESS_QUEUE]);
  });

  it('sends a message with up to five retries, the longest about five minutes apart', () => {
    expect(messageSendQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      retryLimit: 5,
      retryDelay: 10,
      expireInSeconds: 60,
    });
  });

  it('fetches the file of an attachment once at a time', () => {
    expect(mediaFetchQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 60,
    });
  });

  it('learns the LIDs of the listed WhatsApp numbers, one run and one waiting at most, every ten minutes', () => {
    expect(whatsappContactsQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'stately',
      expireInSeconds: 60,
    });
    expect(whatsappContactsQueue.recreateOnPolicyChange).toBe(true);
    expect(APP_SCHEDULES).toContainEqual({
      queue: WHATSAPP_CONTACTS_QUEUE,
      cron: WHATSAPP_CONTACTS_CRON,
      key: WHATSAPP_CONTACTS_KEY,
    });
    expect(WHATSAPP_CONTACTS_CRON).toBe('*/10 * * * *');
  });

  it('watches the channel every minute, one run at a time and without retries', () => {
    expect(channelWatchdogQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: 60,
    });
    expect(APP_SCHEDULES).toContainEqual({
      queue: CHANNEL_WATCHDOG_QUEUE,
      cron: CHANNEL_WATCHDOG_CRON,
      key: CHANNEL_JOB_KEY,
    });
    expect(CHANNEL_WATCHDOG_CRON).toBe('* * * * *');
  });

  it('reconciles one run at a time, retrying with the defaults, with no schedule of its own', () => {
    expect(channelReconcileQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      expireInSeconds: 60,
    });
    expect(APP_SCHEDULES.map((schedule) => schedule.queue)).not.toContain(CHANNEL_RECONCILE_QUEUE);
  });
});
