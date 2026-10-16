import * as z from 'zod';

/**
 * One kind of the status of the backups (`deploy/backup-lib.sh`, stage 6, part 1): how its last
 * run ended and when it last went well. The numbers of the run are not read.
 */
const BackupPartSchema = z.object({
  outcome: z.enum(['ok', 'failed', 'off']),
  target: z.string().nullable(),
  lastOkAt: z.iso.datetime({ offset: true }).nullable(),
  error: z.string().nullable(),
});

/** `status.json` of the backups: the nightly backup and the weekly restore check. */
export const BackupStatusSchema = z.object({
  version: z.literal(1),
  backup: BackupPartSchema.nullable(),
  check: BackupPartSchema.nullable(),
});
export type BackupStatus = z.infer<typeof BackupStatusSchema>;
export type BackupPart = z.infer<typeof BackupPartSchema>;

/** The status as its file says it; `unreadable` — not JSON, or not of this form. */
export function parseBackupStatus(text: string): BackupStatus | 'unreadable' {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return 'unreadable';
  }
  const parsed = BackupStatusSchema.safeParse(value);
  return parsed.success ? parsed.data : 'unreadable';
}
