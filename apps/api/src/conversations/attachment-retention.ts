import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';

/**
 * How much one cleanup expires: FILE_RETENTION_BATCH attachments per statement, at most
 * FILE_RETENTION_MAX_BATCHES statements per run (2 000 files every 15 minutes — a working number
 * gets 60–100 a day), and one batch of profile pictures.
 */
export const FILE_RETENTION_BATCH = 200;
export const FILE_RETENTION_MAX_BATCHES = 10;

export interface FileRetentionLimits {
  batch: number;
  maxBatches: number;
}

/** What one run expired: attachments, and profile pictures of quiet customers. */
export interface FileRetentionResult {
  attachments: number;
  avatars: number;
}

/**
 * The minutes of the day, UTC, when files are neither expired nor removed: the nightly backup
 * (deploy/backup.sh, 21:00 UTC) counts the files of the volume before it copies them, and the
 * weekly restore check expects the snapshot to have at least as many (the map of stage 6, «Переносы
 * из части 1»). From five minutes before the backup until it is surely done.
 */
export const BACKUP_WINDOW_UTC = { from: 20 * 60 + 55, to: 21 * 60 + 30 } as const;

/** True in the window of the nightly backup (BACKUP_WINDOW_UTC). */
export function inBackupWindow(now: Date): boolean {
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  return minute >= BACKUP_WINDOW_UTC.from && minute < BACKUP_WINDOW_UTC.to;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The days files of messages are kept (`storage.attachmentDays`, stage 6, part 4; 0 — for good,
 * nothing is done). An attachment stored more than `days` days ago becomes `expired`: its key, the
 * name of its file, its transcript or description and their state go; the message and its text
 * stay. A customer whose conversations have no message in those days loses the profile picture.
 * Each batch is one statement — the oldest first, by `attachments_stored_created_at_idx`, rows
 * another transaction holds skipped — that changes the rows and queues their files
 * (`file_removals`) together: the files themselves go after it (removeQueuedFiles), never before.
 * No row is deleted: the counts of the nightly backup stay true.
 */
export async function expireOldFiles(
  db: Db,
  now: Date,
  days: number,
  limits: FileRetentionLimits = {
    batch: FILE_RETENTION_BATCH,
    maxBatches: FILE_RETENTION_MAX_BATCHES,
  },
): Promise<FileRetentionResult> {
  if (days <= 0) return { attachments: 0, avatars: 0 };
  const before = new Date(now.getTime() - days * DAY_MS);
  let attachments = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const { rows } = await db.execute<{ count: number }>(sql`
      WITH picked AS (
        SELECT id, storage_key FROM attachments
        WHERE status = 'stored' AND created_at < ${before}
        ORDER BY created_at
        LIMIT ${limits.batch}
        FOR UPDATE SKIP LOCKED
      ), queued AS (
        INSERT INTO file_removals (storage_key)
        SELECT storage_key FROM picked
        ON CONFLICT DO NOTHING
      ), expired AS (
        UPDATE attachments a
        SET status = 'expired', storage_key = NULL, file_name = NULL, extract_status = NULL,
          extracted_text = NULL, extract_language = NULL, extract_error = NULL, extracted_at = NULL
        FROM picked
        WHERE a.id = picked.id
        RETURNING a.id
      )
      SELECT count(*)::int AS count FROM expired`);
    const count = rows[0]?.count ?? 0;
    attachments += count;
    if (count < limits.batch) break;
  }
  const { rows } = await db.execute<{ count: number }>(sql`
    WITH picked AS (
      SELECT c.id, c.avatar_key FROM customers c
      WHERE c.avatar_key IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM conversations v
          WHERE v.customer_id = c.id AND v.last_message_at >= ${before}
        )
      ORDER BY c.id
      LIMIT ${limits.batch}
      FOR UPDATE OF c SKIP LOCKED
    ), queued AS (
      INSERT INTO file_removals (storage_key)
      SELECT avatar_key FROM picked
      ON CONFLICT DO NOTHING
    ), cleared AS (
      UPDATE customers c SET avatar_key = NULL
      FROM picked
      WHERE c.id = picked.id
      RETURNING c.id
    )
    SELECT count(*)::int AS count FROM cleared`);
  return { attachments, avatars: rows[0]?.count ?? 0 };
}
