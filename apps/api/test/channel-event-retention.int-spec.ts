import { inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import {
  CHANNEL_EVENT_RETENTION_BATCH,
  CHANNEL_EVENT_RETENTION_DAYS,
  CHANNEL_EVENT_RETENTION_MAX_BATCHES,
  removeOldChannelEvents,
} from '../src/conversations/channel-event-retention.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { channelEvents } from '../src/db/schema.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('the retention of channel events', () => {
  let pool: pg.Pool;
  let db: Db;

  /** An event received `daysAgo` days before `now`; returns its id. */
  const seed = async (now: Date, daysAgo: number): Promise<string> => {
    const sourceId = `test-retention-${crypto.randomUUID()}`;
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId,
        event: 'message.any',
        payload: { id: sourceId },
        receivedAt: new Date(now.getTime() - daysAgo * DAY_MS),
      })
      .returning({ id: channelEvents.id });
    return row!.id;
  };
  const left = async (ids: string[]) =>
    (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(inArray(channelEvents.id, ids))
    ).map((row) => row.id);

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    await db.delete(channelEvents).where(like(channelEvents.sourceId, 'test-retention-%'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('removes the events received more than 30 days ago and keeps the rest', async () => {
    const now = new Date();
    const old = await seed(now, CHANNEL_EVENT_RETENTION_DAYS + 1);
    const older = await seed(now, CHANNEL_EVENT_RETENTION_DAYS + 40);
    const kept = await seed(now, CHANNEL_EVENT_RETENTION_DAYS - 1);
    const fresh = await seed(now, 0);

    const removed = await removeOldChannelEvents(db, now);

    expect(removed).toBe(2);
    expect((await left([old, older, kept, fresh])).sort()).toEqual([kept, fresh].sort());
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const ids: string[] = [];
    for (let day = 0; day < 5; day += 1) {
      ids.push(await seed(now, CHANNEL_EVENT_RETENTION_DAYS + 10 - day));
    }

    expect(await removeOldChannelEvents(db, now, { batch: 2, maxBatches: 2 })).toBe(4);
    // The newest of the five is the one left for the next run.
    expect(await left(ids)).toEqual([ids[4]]);
    expect(await removeOldChannelEvents(db, now, { batch: 2, maxBatches: 2 })).toBe(1);
    expect(await left(ids)).toEqual([]);
  });

  it('pins the limits of a run', () => {
    expect(CHANNEL_EVENT_RETENTION_BATCH).toBe(5_000);
    expect(CHANNEL_EVENT_RETENTION_MAX_BATCHES).toBe(20);
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const old = await seed(now, CHANNEL_EVENT_RETENTION_DAYS + 1);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await left([old])).toEqual([]);
    expect(result.channelEvents).toBeGreaterThanOrEqual(1);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });
});
