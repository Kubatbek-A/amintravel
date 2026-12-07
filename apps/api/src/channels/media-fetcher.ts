import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ContactPolicy } from '../conversations/contact-policy.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { MESSAGE_ERROR_MAX_LENGTH } from '../conversations/message-changes.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  messages,
} from '../db/schema.js';
import { FILE_STORAGE, type FileStorage, FileTooLargeError } from '../files/file-storage.js';
import { queueDescription } from '../media/photo-queue.js';
import { queueTranscription } from '../media/voice-queue.js';
import { QueueService } from '../queue/queue.module.js';
import type { MediaFetchJob } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
  type ChannelGateway,
  MediaUnavailableError,
} from './channel-gateway.js';

/** The largest file kept: 25 MiB (a photo, a voice message, a short video, a document). */
export const MEDIA_MAX_BYTES = 25 * 1024 * 1024;
/**
 * The longest one attempt takes to fetch and store a file: within the worker's 20 s to stop
 * (stage 2, part 5), so a stop never cuts a file in half; a slower one is tried again.
 */
export const MEDIA_FETCH_TIMEOUT_MS = 15_000;

/** Begins the error of an attachment that failed for good: the file is gone or too large. */
export const GONE_PREFIX = 'gone:';

/**
 * `media.fetch` (spec, section 8): copies the file of one attachment from the channel to our
 * storage, at once — the channel keeps it for minutes. The key names the channel, the month and
 * the attachment's id, nothing of the customer. A file is fetched only while its contact is on the
 * allow-list; an attachment that is stored or failed is left alone, so a repeated job changes
 * nothing.
 *
 * A file the channel no longer has, or one over MEDIA_MAX_BYTES, fails the attachment for good
 * (the manager sees it); any other failure is retried, and the last attempt fails the attachment
 * too. Without a file storage the attachment fails and the job goes to «Ошибки». The reasons are
 * about the channel or the file — never the customer's.
 *
 * A voice message of the customer, once stored, gets its transcription queued at once
 * (`media.transcribe`, stage 5, part 4): it runs during the silence before the AI's turn. A repeated
 * job of a file stored already queues it again if it was not (one per file at a time). A photo of
 * the customer gets its description queued the same way (`media.describe`, part 5).
 */
@Injectable()
export class MediaFetcher {
  readonly #gateways: ReadonlyMap<string, ChannelGateway>;
  /** How long one attempt may take. A test shortens it. */
  timeoutMs = MEDIA_FETCH_TIMEOUT_MS;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(CHANNEL_GATEWAYS) gateways: readonly ChannelGateway[],
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly policy: ContactPolicy,
    @InjectPinoLogger(MediaFetcher.name) private readonly logger: PinoLogger,
    /** Queues the transcriptions; the tests of the files alone leave it out. */
    @Optional() @Inject(QueueService) private readonly queue: QueueService | null = null,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /** `lastAttempt`: no retry follows a failure of this one. */
  async fetch(job: MediaFetchJob, lastAttempt: boolean): Promise<void> {
    const { attachmentId, eventId } = job;
    const [file] = await this.db
      .select({
        status: attachments.status,
        position: attachments.position,
        createdAt: attachments.createdAt,
        channel: messages.channel,
        customerId: conversations.customerId,
      })
      .from(attachments)
      .innerJoin(messages, eq(messages.id, attachments.messageId))
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .where(eq(attachments.id, attachmentId));
    if (file === undefined) {
      this.logger.warn({ attachmentId }, 'file skipped: no such attachment');
      return;
    }
    if (file.status !== 'pending') {
      if (file.status === 'stored') await this.#transcribe(attachmentId);
      return;
    }
    const identities = await this.db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.customerId, file.customerId),
          eq(customerIdentities.channel, file.channel),
        ),
      );
    if (!(await this.policy.admits(file.channel, identities))) {
      await this.#fail(attachmentId, 'the contact is not on the allow-list');
      return;
    }
    if (this.storage === null) {
      await this.#fail(attachmentId, 'no file storage is configured');
      throw new TerminalJobError(new Error('no file storage is configured (MEDIA_DIR)'));
    }
    const gateway = this.#gateways.get(file.channel);
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${file.channel} has no gateway`));
    }
    const [event] = await this.db
      .select({
        id: channelEvents.id,
        event: channelEvents.event,
        payload: channelEvents.payload,
        account: channelEvents.account,
      })
      .from(channelEvents)
      .where(eq(channelEvents.id, eventId));
    if (event === undefined) {
      await this.#fail(attachmentId, 'the event of the file is no longer stored');
      return;
    }
    const month = file.createdAt.toISOString().slice(0, 7).replace('-', '/');
    const key = `${file.channel}/${month}/${attachmentId}`;
    let size: number;
    let mimeType: string | undefined;
    try {
      const signal = AbortSignal.timeout(this.timeoutMs);
      const download = await gateway.fetchMedia(event, file.position, signal);
      ({ size } = await this.storage.put(key, download.stream, {
        maxBytes: MEDIA_MAX_BYTES,
        signal,
      }));
      mimeType = download.mimeType;
    } catch (error) {
      if (error instanceof MediaUnavailableError || error instanceof FileTooLargeError) {
        // `gone:` marks a failure no retry mends (the refresh of the conversations leaves it alone).
        await this.#fail(attachmentId, `${GONE_PREFIX} ${error.message}`);
        return;
      }
      if (lastAttempt) await this.#fail(attachmentId, 'the file could not be fetched');
      // The error of the channel's library may repeat the address of the file, which names the chat.
      throw new ChannelCallError('fetch the file', error);
    }
    // Outside the try: a database failure is not a failure to fetch. The file is on disk now, and
    // is removed unless a row took it (the attachment may have been failed meanwhile).
    let taken = false;
    try {
      const rows = await this.db
        .update(attachments)
        .set({
          status: 'stored',
          storageKey: key,
          size,
          mimeType: sql`coalesce(${attachments.mimeType}, ${mimeType ?? null})`,
          error: null,
        })
        .where(and(eq(attachments.id, attachmentId), eq(attachments.status, 'pending')))
        .returning({ id: attachments.id });
      taken = rows.length > 0;
    } finally {
      if (!taken) await this.storage.remove(key).catch(() => undefined);
    }
    if (!taken) {
      this.logger.warn({ attachmentId }, 'file dropped: the attachment is no longer waiting');
      return;
    }
    this.logger.info({ attachmentId, size }, 'file stored');
    await this.#transcribe(attachmentId);
  }

  /**
   * A voice message of the customer: its transcription is queued; a photo of the customer: its
   * description (stage 5, part 5). Nothing for any other file.
   */
  async #transcribe(attachmentId: string): Promise<void> {
    const queue = this.queue;
    if (queue === null) return;
    await withoutCustomerData('queue a transcription', () =>
      queueTranscription(this.db, queue, attachmentId),
    );
    await withoutCustomerData('queue a description', () =>
      queueDescription(this.db, queue, attachmentId),
    );
  }

  async #fail(attachmentId: string, reason: string): Promise<void> {
    await this.db
      .update(attachments)
      .set({ status: 'failed', error: reason.slice(0, MESSAGE_ERROR_MAX_LENGTH) })
      .where(and(eq(attachments.id, attachmentId), eq(attachments.status, 'pending')));
    this.logger.warn({ attachmentId, reason }, 'file not stored');
  }
}
