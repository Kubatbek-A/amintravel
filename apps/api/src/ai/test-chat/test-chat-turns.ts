import {
  TEST_CHAT_WAIT_MS,
  type TestChatRequest,
  type TestChatStarted,
  type TestChatTurn,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../../db/client.js';
import { DATABASE_POOL, InjectDb } from '../../db/database.module.js';
import { type AiTestTurn, aiTestTurns } from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { aiTestTurnQueue } from '../../queue/queues.js';

/** A turn of this administrator is still under way (younger than TEST_CHAT_WAIT_MS). */
export class TestChatBusyError extends Error {
  override readonly name = 'TestChatBusyError';

  constructor() {
    super('A turn of the test chat of this administrator is still under way');
  }
}

/**
 * The turn as the panel reads it. One left `queued` or `running` longer than TEST_CHAT_WAIT_MS —
 * a worker killed under it — reads as `failed` with `timeout`: the panel stops asking, and the
 * administrator may send again.
 */
export function testChatTurnView(row: AiTestTurn, now = new Date()): TestChatTurn {
  const unfinished = row.status === 'queued' || row.status === 'running';
  const late = unfinished && now.getTime() - row.createdAt.getTime() > TEST_CHAT_WAIT_MS;
  return {
    id: row.id,
    status: late ? 'failed' : row.status,
    reply: row.reply,
    error: late ? 'timeout' : row.error,
    report: row.report,
    shown: row.shown,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

/**
 * The turns of the test chat as the web role handles them (stage 6, part 5b): `start` writes the
 * row and its job `ai.test-turn` in one transaction — the worker, the only role with the key of
 * the model, runs it (TestChatRunner); `get` reads a turn to the administrator who sent it. One
 * unfinished turn per administrator at a time, under a lock of their id: two requests at once make
 * one turn; a turn older than TEST_CHAT_WAIT_MS holds nothing.
 */
@Injectable()
export class TestChatTurns {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly queue: QueueService,
  ) {}

  async start(
    managerId: string,
    request: TestChatRequest,
    now = new Date(),
  ): Promise<TestChatStarted> {
    return withTransaction(this.pool, async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext('amin.test-chat'), hashtext(${managerId}))`,
      );
      const since = new Date(now.getTime() - TEST_CHAT_WAIT_MS);
      const [busy] = await tx
        .select({ id: aiTestTurns.id })
        .from(aiTestTurns)
        .where(
          and(
            eq(aiTestTurns.managerId, managerId),
            inArray(aiTestTurns.status, ['queued', 'running']),
            gt(aiTestTurns.createdAt, since),
          ),
        )
        .limit(1);
      if (busy !== undefined) throw new TestChatBusyError();
      const [row] = await tx
        .insert(aiTestTurns)
        .values({ managerId, request })
        .returning({ id: aiTestTurns.id });
      await this.queue.enqueue(aiTestTurnQueue, { turnId: row!.id }, { tx, singletonKey: row!.id });
      return { id: row!.id, status: 'queued' };
    });
  }

  /** The turn `id` of the administrator; undefined for another's or none. */
  async get(managerId: string, id: string, now = new Date()): Promise<TestChatTurn | undefined> {
    const [row] = await this.db
      .select()
      .from(aiTestTurns)
      .where(and(eq(aiTestTurns.id, id), eq(aiTestTurns.managerId, managerId)));
    return row === undefined ? undefined : testChatTurnView(row, now);
  }
}
