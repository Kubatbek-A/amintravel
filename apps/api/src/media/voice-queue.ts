import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { attachments, messages } from '../db/schema.js';
import type { QueueService } from '../queue/queue.module.js';
import { mediaTranscribeQueue } from '../queue/queues.js';

/**
 * Queues the transcription of a voice message of the customer once its file is stored (stage 5,
 * part 4; MediaFetcher): `extract_status` becomes `pending` — a due turn of its series waits for it
 * (AiTurns) — and the job `media.transcribe` is put in. A file of another kind, of the AI or a
 * manager, one not stored, or one whose transcription ended, is left alone. Run again (a retry of
 * media.fetch after the job could not be put in), it puts the job in again: one per attachment at a
 * time (`exclusive`). True when the job was asked for.
 */
export async function queueTranscription(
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
        sql`exists (select 1 from ${messages} m where m.id = ${attachments.messageId} and m.type = 'audio' and m.direction = 'in')`,
      ),
    )
    .returning({ id: attachments.id });
  if (marked === undefined) return false;
  await queue.enqueue(mediaTranscribeQueue, { attachmentId }, { singletonKey: attachmentId });
  return true;
}
