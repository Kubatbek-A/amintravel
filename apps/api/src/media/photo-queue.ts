import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { attachments, messages } from '../db/schema.js';
import type { QueueService } from '../queue/queue.module.js';
import { mediaDescribeQueue } from '../queue/queues.js';

/**
 * Queues the description of a photo of the customer once its file is stored (stage 5, part 5;
 * MediaFetcher): `extract_status` becomes `pending` — a due turn of its series waits for it
 * (AiTurns) — and the job `media.describe` is put in. A file of another kind, of the AI or a
 * manager, one not stored, or one whose description ended, is left alone. Run again (a retry of
 * media.fetch after the job could not be put in), it puts the job in again: one per attachment at a
 * time (`exclusive`). True when the job was asked for.
 */
export async function queueDescription(
  db: Db,
  queue: Pick<QueueService, 'enqueue'>,
  attachmentId: string,
): Promise<boolean> {
  const [marked] = await db
    .update(attachments)
    .set({ extractStatus: 'pending' })
    .where(
      and(
        eq(attachments.id, attachmentId),
        eq(attachments.status, 'stored'),
        or(isNull(attachments.extractStatus), eq(attachments.extractStatus, 'pending')),
        sql`exists (select 1 from ${messages} m where m.id = ${attachments.messageId} and m.type = 'image' and m.direction = 'in')`,
      ),
    )
    .returning({ id: attachments.id });
  if (marked === undefined) return false;
  await queue.enqueue(mediaDescribeQueue, { attachmentId }, { singletonKey: attachmentId });
  return true;
}
