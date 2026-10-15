import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, like, lt, not, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ContactAllowList } from '../../conversations/contact-allow-list.js';
import { describeError, withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { attachments, conversations, customerIdentities, messages } from '../../db/schema.js';
import type { ConversationRefreshJob } from '../../queue/queues.js';
import { TerminalJobError } from '../../queue/terminal-job-error.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ChannelEventProcessor } from '../channel-event-processor.js';
import { ChannelCallError } from '../channel-gateway.js';
import { MediaFetcher } from '../media-fetcher.js';
import { chatsOf, LostMessages } from './lost-messages.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';
import { WhatsAppProfiles } from './whatsapp-profiles.js';
import { WhatsAppReconciler } from './whatsapp-reconcile.js';

/** The most failed files of one conversation one refresh fetches again (the newest first). */
export const REFRESH_FILES_MAX = 5;
/** The most conversations a refresh of all goes through (the latest first). */
export const REFRESH_ALL_MAX = 50;
/** A file waiting longer than this has lost its job (a worker fell meanwhile): fetched again. */
export const REFRESH_PENDING_STALE_MS = 5 * 60_000;

/** What a refresh did: counts only — the output of its job, shown to the manager. */
export interface RefreshCounts {
  /** Conversations refreshed. */
  conversations: number;
  /** Stored events read again (the reconcile's new ones included). */
  events: number;
  /** Messages stored now that were not. */
  messages: number;
  /** Files that had failed and are stored now. */
  files: number;
  /** Steps that failed (an event, a file, the reconcile of a number); never which. */
  failed: number;
}

/**
 * `conversation.refresh` (stage 3, part 4c; the owner's words: «кнопку рефреш чтобы все обновить
 * проверить и отобразить»): one conversation of WhatsApp, or every one of the allow-list
 * (REFRESH_ALL_MAX, one after another). Only a conversation whose customer has a number on the
 * allow-list as stored now; for it, in this order:
 *
 * 1. the reconcile of each listed number over the last day (WhatsAppReconciler.reconcileNumber —
 *    the window of the reconcile stays as it was);
 * 2. the stored events of its chats (by number and by LID) that brought no message are read again
 *    the way they were (ChannelEventProcessor.replay: the allow-list, the own chat, groups, statuses,
 *    the moment of the connection — as on arrival); nothing is stored twice;
 *    an event of a form the gateway does not read is not counted as a failure (it is in «Ошибки»
 *    already);
 * 3. its failed files, REFRESH_FILES_MAX at most, are fetched again from the event that brought them
 *    (MediaFetcher, as the file's last attempt) — not those the channel no longer has or that are
 *    too large (their error begins with `gone:`), nor those of a message the customer deleted
 *    (stage 5, part 6c: WhatsApp gives them no more), and those waiting for over REFRESH_PENDING_STALE_MS
 *    with them (a worker that fell between the two steps left them waiting);
 * 4. the customer's WhatsApp profile — asked about now for one conversation (WhatsAppProfiles,
 *    `force`); for all of them only where it is due (once a day), as whatsapp.contacts does.
 *
 * A failing step is counted and logged — `refresh step failed`: its kind, the error's name and code,
 * the channel's HTTP status (stage 5, part 6c) — and the next goes on: the job fails only when the
 * database does. A refresh of all stops between conversations when its job is aborted (`signal`). The
 * result and the log are counts only — never a number, a LID, a text or anything of WAHA.
 */
/** The steps of a refresh that may fail on their own (RefreshCounts.failed). */
type RefreshStep = 'reconcile' | 'event' | 'file';

/**
 * How a step failed, for the log (stage 5, part 6c): for a call of the channel, what could not be
 * done and the error's name (ChannelCallError); else the error's name and code; and the HTTP status
 * the channel answered with, when it did. Never an address, a number or a text.
 */
function failureOf(error: unknown): { error: string; status?: number } {
  const status = (error as { status?: unknown } | null | undefined)?.status;
  return {
    error: error instanceof ChannelCallError ? error.message : describeError(error),
    ...(typeof status === 'number' ? { status } : {}),
  };
}

@Injectable()
export class ConversationRefresher {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly allowList: ContactAllowList,
    private readonly settings: SettingsService,
    private readonly contacts: WhatsAppContacts,
    private readonly lost: LostMessages,
    private readonly events: ChannelEventProcessor,
    private readonly media: MediaFetcher,
    private readonly reconciler: WhatsAppReconciler,
    private readonly profiles: WhatsAppProfiles,
    @InjectPinoLogger(ConversationRefresher.name) private readonly logger: PinoLogger,
  ) {}

  async refresh(
    job: ConversationRefreshJob,
    now = new Date(),
    signal?: AbortSignal,
  ): Promise<RefreshCounts> {
    const counts: RefreshCounts = { conversations: 0, events: 0, messages: 0, files: 0, failed: 0 };
    const ids = job.conversationId === undefined ? await this.#listed() : [job.conversationId];
    for (const id of ids) {
      if (signal?.aborted === true) break;
      await this.#refreshOne(id, now, counts, job.conversationId !== undefined);
    }
    this.logger.info(
      { ...counts, all: job.conversationId === undefined },
      'conversations refreshed',
    );
    return counts;
  }

  /** The WhatsApp conversations of the customers with a number on the list, the latest first. */
  async #listed(): Promise<string[]> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    if (numbers.length === 0) return [];
    const rows = await withoutCustomerData('read the listed conversations', () =>
      this.db
        .selectDistinct({ id: conversations.id, lastMessageAt: conversations.lastMessageAt })
        .from(conversations)
        .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
        .where(
          and(
            eq(conversations.channel, 'whatsapp'),
            eq(customerIdentities.channel, 'whatsapp'),
            eq(customerIdentities.kind, 'phone'),
            inArray(customerIdentities.externalId, [...numbers]),
          ),
        )
        .orderBy(desc(conversations.lastMessageAt), conversations.id)
        .limit(REFRESH_ALL_MAX),
    );
    return rows.map((row) => row.id);
  }

  /** `one`: the refresh of this conversation alone — its profile is asked about now, due or not. */
  async #refreshOne(
    conversationId: string,
    now: Date,
    counts: RefreshCounts,
    one: boolean,
  ): Promise<void> {
    const [conversation] = await withoutCustomerData('read a conversation', () =>
      this.db
        .select({ customerId: conversations.customerId, channel: conversations.channel })
        .from(conversations)
        .where(eq(conversations.id, conversationId)),
    );
    if (conversation?.channel !== 'whatsapp') return;
    const identities = await withoutCustomerData('read the customer', () =>
      this.db
        .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.customerId, conversation.customerId),
            eq(customerIdentities.channel, 'whatsapp'),
          ),
        ),
    );
    const numbers = await this.allowList.listedNumbers('whatsapp', identities);
    if (numbers.length === 0) return;
    counts.conversations += 1;
    const lids = new Set(
      identities
        .filter((identity) => identity.kind === 'lid')
        .map((identity) => identity.externalId),
    );
    for (const number of numbers) {
      const lid = (await this.contacts.contactOf(number))?.lid;
      if (lid !== undefined) lids.add(lid);
    }
    const chats = chatsOf(numbers, [...lids]);

    // 1. What WhatsApp has of the last day that is not stored becomes events (read just below).
    const added: string[] = [];
    for (const number of numbers) {
      try {
        added.push(...(await this.reconciler.reconcileNumber(number, now)));
      } catch (error) {
        counts.failed += 1;
        this.#stepFailed(conversationId, 'reconcile', error);
      }
    }
    // 2. The events that brought no message, read again.
    const lost = await this.lost.events(chats, now);
    for (const eventId of [...new Set([...added, ...lost])]) {
      counts.events += 1;
      try {
        if (await this.events.replay(eventId)) counts.messages += 1;
      } catch (error) {
        // An event of a form the gateway does not read is in «Ошибки» already; no press mends it.
        if (!(error instanceof TerminalJobError)) {
          counts.failed += 1;
          this.#stepFailed(conversationId, 'event', error);
        }
      }
    }
    // 3. The failed files, fetched again.
    counts.files += await this.#fetchFailed(conversationId, chats, counts, now);
    // 4. The profile (a courtesy: it never throws) — now for one conversation; for all of them only
    // where it is due, so «Обновить все» never asks WhatsApp about 50 profiles at once.
    await this.profiles.refresh(numbers, now, one);
  }

  /** A step that failed: a line of the log — the conversation, the kind of step, how it failed. */
  #stepFailed(conversationId: string, step: RefreshStep, error: unknown): void {
    this.logger.warn({ conversationId, step, ...failureOf(error) }, 'refresh step failed');
  }

  /** Fetches the failed files of the conversation again; how many are stored now. */
  async #fetchFailed(
    conversationId: string,
    chats: readonly string[],
    counts: RefreshCounts,
    now: Date,
  ): Promise<number> {
    const failed = await withoutCustomerData('read the failed files', () =>
      this.db
        .select({ id: attachments.id, externalId: messages.externalId })
        .from(attachments)
        .innerJoin(messages, eq(messages.id, attachments.messageId))
        .where(
          and(
            eq(messages.conversationId, conversationId),
            isNull(messages.deletedAt),
            or(
              and(
                eq(attachments.status, 'failed'),
                or(isNull(attachments.error), not(like(attachments.error, 'gone:%'))),
              ),
              and(
                eq(attachments.status, 'pending'),
                lt(attachments.createdAt, new Date(now.getTime() - REFRESH_PENDING_STALE_MS)),
              ),
            ),
          ),
        )
        .orderBy(desc(attachments.createdAt), attachments.id)
        .limit(REFRESH_FILES_MAX),
    );
    let stored = 0;
    for (const file of failed) {
      if (file.externalId === null) continue;
      const eventId = await this.lost.eventOf(chats, file.externalId);
      if (eventId === undefined) continue;
      const [waiting] = await withoutCustomerData('fetch a file again', () =>
        this.db
          .update(attachments)
          .set({ status: 'pending', error: null })
          .where(
            and(eq(attachments.id, file.id), inArray(attachments.status, ['failed', 'pending'])),
          )
          .returning({ id: attachments.id }),
      );
      if (waiting === undefined) continue;
      try {
        await this.media.fetch({ attachmentId: file.id, eventId }, true);
      } catch (error) {
        counts.failed += 1;
        this.#stepFailed(conversationId, 'file', error);
      }
      const [after] = await this.db
        .select({ stored: sql<boolean>`${attachments.status} = 'stored'` })
        .from(attachments)
        .where(eq(attachments.id, file.id));
      if (after?.stored === true) stored += 1;
    }
    return stored;
  }
}
