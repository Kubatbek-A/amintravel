import * as z from 'zod';

/*
 * «Обновить» of the «Диалоги» section (stage 3, part 4c): one conversation, or all of them, read
 * again — what WhatsApp has of the last day, the events that brought no message, the files that
 * failed, the customer's profile. It runs in the background; the panel asks how it went until it
 * ends. Every signed-in manager, of either role. Only counts come back.
 */

/** A conversation is refreshed at most this often; all of them, at most every REFRESH_ALL_EVERY_SECONDS. */
export const REFRESH_ONE_EVERY_SECONDS = 30;
export const REFRESH_ALL_EVERY_SECONDS = 120;

/**
 * Response of `POST /api/conversations/:id/refresh` and `POST /api/conversations/refresh`: the
 * refresh under way — a new one, or the one started less than the interval ago (a second press).
 */
export const RefreshResponseSchema = z.object({ refreshId: z.uuid() });
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;

/** What a refresh did: counts only. */
export const RefreshResultSchema = z.object({
  /** Conversations refreshed. */
  conversations: z.int().min(0),
  /** Stored events read again. */
  events: z.int().min(0),
  /** Messages stored now that were not. */
  messages: z.int().min(0),
  /** Files that had failed and are stored now. */
  files: z.int().min(0),
  /** Steps that failed. */
  failed: z.int().min(0),
});
export type RefreshResult = z.infer<typeof RefreshResultSchema>;

export const REFRESH_STATES = ['running', 'done', 'failed'] as const;
export type RefreshState = (typeof REFRESH_STATES)[number];

/** Response of `GET /api/conversations/refresh/:refreshId`: `result` once it is `done`. */
export const RefreshStatusSchema = z.object({
  state: z.enum(REFRESH_STATES),
  result: RefreshResultSchema.nullable(),
});
export type RefreshStatus = z.infer<typeof RefreshStatusSchema>;
