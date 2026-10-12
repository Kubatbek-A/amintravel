import {
  REFRESH_ALL_EVERY_SECONDS,
  REFRESH_ONE_EVERY_SECONDS,
  RefreshResultSchema,
  type RefreshStatus,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { type KeptJob, QueueService } from '../queue/queue.module.js';
import { CONVERSATION_REFRESH_ALL_KEY, conversationRefreshQueue } from '../queue/queues.js';

/** A job of the refresh that has not ended: waiting, running. */
const UNFINISHED: readonly KeptJob['state'][] = ['created', 'active', 'retry'];

/**
 * «Обновить» of the «Диалоги» section in the web role (stage 3, part 4c): puts a
 * `conversation.refresh` job in the queue — the work is the worker's (ConversationRefresher) — and
 * tells how it went. One conversation is refreshed at most every REFRESH_ONE_EVERY_SECONDS, all of
 * them every REFRESH_ALL_EVERY_SECONDS: a press within that time, or while one runs, gets the
 * refresh already made (the key of the job is the conversation's id, or `all`). The answer of a
 * refresh is its job's output: counts only.
 */
@Injectable()
export class ConversationRefreshes {
  constructor(private readonly queue: QueueService) {}

  /** Our id of the refresh of the conversation (none: of all of them) — a new one, or the recent one. */
  async start(conversationId: string | undefined, now = new Date()): Promise<string> {
    const key = conversationId ?? CONVERSATION_REFRESH_ALL_KEY;
    const every =
      (conversationId === undefined ? REFRESH_ALL_EVERY_SECONDS : REFRESH_ONE_EVERY_SECONDS) * 1000;
    const latest = await this.queue.findLatest(conversationRefreshQueue, key);
    if (
      latest !== undefined &&
      (UNFINISHED.includes(latest.state) || now.getTime() - latest.createdOn.getTime() < every)
    ) {
      return latest.id;
    }
    const id = await this.queue.enqueue(
      conversationRefreshQueue,
      conversationId === undefined ? {} : { conversationId },
      { singletonKey: key },
    );
    if (id !== null) return id;
    // Another press got its job in first (the queue is `exclusive` by the key): that one it is.
    const other = await this.queue.findLatest(conversationRefreshQueue, key);
    if (other === undefined) throw new Error('a refresh of the conversations could not be queued');
    return other.id;
  }

  /** How the refresh went; undefined for one the queue does not have (or no longer keeps). */
  async status(refreshId: string): Promise<RefreshStatus | undefined> {
    const job = await this.queue.findJob(conversationRefreshQueue, refreshId);
    if (job === undefined) return undefined;
    switch (job.state) {
      case 'completed': {
        const result = RefreshResultSchema.safeParse(job.output);
        return { state: 'done', result: result.success ? result.data : null };
      }
      case 'failed':
      case 'cancelled':
        return { state: 'failed', result: null };
      default:
        return { state: 'running', result: null };
    }
  }
}
