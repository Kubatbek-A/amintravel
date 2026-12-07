import { Inject, Injectable, Optional } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
import { removeOldAiTurns } from '../ai/ai-turn-retention.js';
import { removeOldTestChatTurns } from '../ai/test-chat/test-chat-retention.js';
import { removeOldToolCalls } from '../ai/tool-call-retention.js';
import { removeOldToolTraces } from '../ai/tool-trace.js';
import { expireOldFiles, inBackupWindow } from '../conversations/attachment-retention.js';
import { removeOldChannelEvents } from '../conversations/channel-event-retention.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { removeQueuedFiles } from '../files/file-removals.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { loginAttempts, managers, managerSessions } from '../db/schema.js';
import { removeOldFavourites } from '../favourites/favourites-store.js';
import { removeOldSearches } from '../search/search-retention.js';
import { SettingsService } from '../settings/settings.service.js';
import { removeOldSupplierErrors } from '../suppliers/supplier-error-retention.js';

export interface CleanupResult {
  loginAttempts: number;
  sessions: number;
  /** Searches older than 30 days removed, and their offers. */
  searches: number;
  offers: number;
  /** Failed requests to suppliers older than 30 days removed. */
  supplierErrors: number;
  /** Events of the channels received more than 30 days ago removed. */
  channelEvents: number;
  /** Calls of the AI's tools made more than 90 days ago removed. */
  toolCalls: number;
  /** The trace of the calls without the customer's data older than 30 days (stage 10, part 49). */
  toolTraces: number;
  /** Turns of the AI started more than 180 days ago (and over) removed (their passes stay). */
  aiTurns: number;
  /** Turns of the test chat of the «AI» section older than a day removed (stage 6, part 5b). */
  testChatTurns: number;
  /**
   * Files of messages stored more than `storage.attachmentDays` ago expired, and profile pictures
   * of customers without a message in those days (stage 6, part 4); none while the days are 0.
   */
  expiredAttachments: number;
  expiredAvatars: number;
  /** Queued files removed after their rows let them go; those that failed stay queued. */
  removedFiles: number;
  failedFiles: number;
  /** Files of messages left half-written more than a day ago removed. */
  partialFiles: number;
  /**
   * Saved tours whose departure passed more than 30 days ago, and the favourites of accounts
   * switched off (stage 10, part 63).
   */
  favouriteTours: number;
  favouriteSearches: number;
}

/** A half-written file older than this belongs to no write still under way. */
export const PARTIAL_FILE_MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * Removes what the sign-in part leaves behind: login attempts older than the window they are
 * counted over, and sessions that are expired, older than the absolute limit, or belong to a
 * deactivated manager. Two statements; at the sizes the sign-in limits allow, scanning both tables
 * every 15 minutes is cheap, so no index is added for these predicates. Then the customer's data
 * first, so no later step that fails puts it off: the calls of the AI's tools made more than 90 days
 * ago (`removeOldToolCalls`: their input has the customer's name), the files of messages older than
 * `storage.attachmentDays` (`expireOldFiles`, stage 6, part 4: none while the days are 0) and the
 * queued files of the storage (`removeQueuedFiles`: after their rows, what this run expired and
 * what a failure or the erasure of a customer left) — neither in the window of the nightly backup
 * nor without a storage. Then the searches older than 30 days with their offers, in bounded batches
 * (`removeOldSearches`; a lead made meanwhile on one of their offers puts its search off, not the
 * cleanup), the failed requests to suppliers older than 30 days (`removeOldSupplierErrors`), the
 * events of the channels received more than 30 days ago (`removeOldChannelEvents`), the turns of
 * the AI started more than 180 days ago and over (`removeOldAiTurns`; their passes stay), the trace
 * of the calls of the tools older than 30 days (`removeOldToolTraces`, stage 10, part 49), the
 * turns of the test chat older than a day (`removeOldTestChatTurns`, stage 6, part 5b), and the
 * files of messages a killed worker left half-written more than a day ago (FileStorage.sweep; none
 * without a storage; in the first quarter of every hour only).
 */
@Injectable()
export class CleanupService {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CleanupService.name) private readonly logger: PinoLogger,
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
    @Optional()
    @Inject(SettingsService)
    private readonly settings: Pick<SettingsService, 'current'> | null = null,
  ) {}

  async run(now = new Date()): Promise<CleanupResult> {
    const attemptsBefore = new Date(now.getTime() - LOGIN_WINDOW_MS);
    const createdBefore = new Date(now.getTime() - SESSION_ABSOLUTE_MS);
    const deletedAttempts = await this.db
      .delete(loginAttempts)
      .where(lt(loginAttempts.createdAt, attemptsBefore));
    const inactiveManagers = this.db
      .select({ id: managers.id })
      .from(managers)
      .where(eq(managers.active, false));
    const deletedSessions = await this.db
      .delete(managerSessions)
      .where(
        or(
          lt(managerSessions.expiresAt, now),
          lt(managerSessions.createdAt, createdBefore),
          sql`${managerSessions.managerId} IN ${inactiveManagers}`,
        ),
      );
    // The customer's data first: a step that fails after it does not put it off.
    const removedToolCalls = await removeOldToolCalls(this.db, now);
    // Files go neither while the nightly backup counts and copies them nor without a storage.
    const filesStill = this.storage === null || inBackupWindow(now);
    const days =
      filesStill || this.settings === null
        ? 0
        : await this.settings.current('storage.attachmentDays');
    const expired = await expireOldFiles(this.db, now, days);
    const files = filesStill
      ? { removed: 0, failed: 0 }
      : await removeQueuedFiles(this.db, this.storage);
    const removedSearches = await removeOldSearches(this.db, now);
    const removedSupplierErrors = await removeOldSupplierErrors(this.db, now);
    const removedChannelEvents = await removeOldChannelEvents(this.db, now);
    const removedAiTurns = await removeOldAiTurns(this.db, now);
    const removedToolTraces = await removeOldToolTraces(this.db, now);
    const removedTestChatTurns = await removeOldTestChatTurns(this.db, now);
    const removedFavourites = await removeOldFavourites(this.db, now);
    // Once an hour is enough for files a day old: the tree is not walked every 15 minutes.
    const partialFiles =
      now.getUTCMinutes() < 15
        ? ((await this.storage?.sweep?.(new Date(now.getTime() - PARTIAL_FILE_MAX_AGE_MS))) ?? 0)
        : 0;
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result: CleanupResult = {
      loginAttempts: deletedAttempts.rowCount ?? 0,
      sessions: deletedSessions.rowCount ?? 0,
      ...removedSearches,
      supplierErrors: removedSupplierErrors,
      channelEvents: removedChannelEvents,
      toolCalls: removedToolCalls,
      toolTraces: removedToolTraces,
      aiTurns: removedAiTurns,
      testChatTurns: removedTestChatTurns,
      ...removedFavourites,
      expiredAttachments: expired.attachments,
      expiredAvatars: expired.avatars,
      removedFiles: files.removed,
      failedFiles: files.failed,
      partialFiles,
    };
    this.logger.info(result, 'cleanup done');
    return result;
  }
}
