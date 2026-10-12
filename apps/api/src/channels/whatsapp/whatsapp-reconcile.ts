import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { channelEvents, messages } from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { webhookProcessQueue } from '../../queue/queues.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ChannelWatch } from '../channel-watch.js';
import { RECENT_MESSAGES_MAX, type WahaClient } from './waha-client.js';
import { type WahaMessage, WahaMessageSchema } from './waha-events.js';
import { canonicalMessageId, chatIdOf, chatOf } from './waha-ids.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest one run asks WAHA for: within the worker's 20 s to stop. */
export const RECONCILE_TIMEOUT_MS = 15_000;
/** What the chats of one listed number may take: a slow one does not eat the others' time. */
export const RECONCILE_NUMBER_TIMEOUT_MS = 8_000;
/** The window starts this much before the end of the last one: a message stored late is found. */
export const RECONCILE_MARGIN_MS = 10 * 60_000;
/** The first window (none read before) goes back this far. */
export const RECONCILE_FIRST_WINDOW_MS = 60 * 60_000;
/** A window never goes further back than this: the reconcile is not an import of history. */
export const RECONCILE_MAX_WINDOW_MS = 24 * 60 * 60_000;
/** The `source_id` of an event the reconcile adds: its prefix, then the id of the message. */
export const RECONCILE_SOURCE_PREFIX = 'reconcile:';

/**
 * `channel.reconcile` (spec, section 8 «Сверка»; stage 3, part 5): adds the messages of the listed
 * chats that the webhook lost (WAHA gave up its retries, the platform was down). Only the chats of
 * the numbers on the allow-list as stored now are read — `<number>@c.us`, and `<lid>@lid` where
 * WAHA gave the number a LID (GOWS may keep a chat under it) — never a list of the account's chats.
 * The window is limited: from the end of the last complete reconcile less RECONCILE_MARGIN_MS (the
 * first one: an hour back), never before the first connection of the number, never more than a day.
 *
 * A message found is compared with what is stored by its WhatsApp id without the chat prefix (one
 * chat comes now with the number, now with the LID), without a lock; one not stored becomes an
 * event of its own (`message.any`, `reconcile:<id>`, only the fields the gateway reads) with its
 * `webhook.process` job, in one transaction: from there it is read as any message — the allow-list
 * again, nothing older than the connection, `late` when the AI is not to answer it, its file
 * fetched. The reconcile only adds: stored messages, edits and deletions are left as they are.
 *
 * Nothing is asked while WAHA is not configured, the session does not work or the moment of the
 * connection is not known. One number failing fails that number only; the run fails at the end so
 * the job is retried, and the window does not move. The log names counts only.
 */
@Injectable()
export class WhatsAppReconciler {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppReconciler.name) private readonly logger: PinoLogger,
  ) {}

  async run(now = new Date()): Promise<void> {
    if (this.client === null) return;
    const client = this.client;
    const signal = AbortSignal.timeout(RECONCILE_TIMEOUT_MS);
    let session: string;
    try {
      session = (await client.session(signal))?.status ?? 'none';
    } catch {
      session = 'unavailable';
    }
    if (session !== 'WORKING') {
      this.logger.info({ session }, 'whatsapp not reconciled: the session does not work');
      return;
    }
    const connectedAt = await this.contacts.connectedAt();
    if (connectedAt === undefined) {
      this.logger.info({}, 'whatsapp not reconciled: the moment of connection is not known');
      return;
    }
    const watched = await this.watch.read('whatsapp');
    const last = watched?.reconciledAt?.getTime() ?? now.getTime() - RECONCILE_FIRST_WINDOW_MS;
    const from = new Date(
      Math.max(
        connectedAt.getTime(),
        last - RECONCILE_MARGIN_MS,
        now.getTime() - RECONCILE_MAX_WINDOW_MS,
      ),
    );
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    const known = new Map((await this.contacts.all()).map((row) => [row.number, row.lid]));
    const seen = new Set<string>();
    const counts = { chats: 0, found: 0, added: 0 };
    let failed = 0;
    let full = false;
    for (const number of numbers) {
      try {
        const own = AbortSignal.any([signal, AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS)]);
        const lid = known.get(number) ?? null;
        for (const chatId of [`${number}@c.us`, ...(lid === null ? [] : [`${lid}@lid`])]) {
          counts.chats += 1;
          const items = await client.recentMessages(chatId, from, RECENT_MESSAGES_MAX, own);
          for (const item of items) {
            const message = this.#ofChat(item, number, lid);
            if (message === undefined) continue;
            const externalId = canonicalMessageId(message.id);
            if (externalId === undefined || seen.has(externalId)) continue;
            // History the account had before the platform was connected is never added.
            if (message.timestamp < Math.floor(connectedAt.getTime() / 1000)) continue;
            seen.add(externalId);
            counts.found += 1;
            if (await this.#stored(externalId)) continue;
            if (await this.#add(message, externalId, now)) counts.added += 1;
          }
          if (items.length >= RECENT_MESSAGES_MAX) full = true;
        }
      } catch {
        // Neither the number nor the error (it may carry the address asked) is logged.
        failed += 1;
      }
    }
    if (failed > 0) {
      this.logger.warn(
        { numbers: numbers.length, ...counts, failed },
        'whatsapp partly reconciled',
      );
      throw new Error(`whatsapp reconcile: ${failed} of ${numbers.length} numbers failed`);
    }
    // A chat that filled its answer has more: the window does not move, the next run reads on.
    if (!full) await this.watch.markReconciled('whatsapp', now);
    else
      this.logger.warn({ numbers: numbers.length, ...counts }, 'whatsapp reconcile hit its limit');
    this.logger.info({ numbers: numbers.length, ...counts }, 'whatsapp reconciled');
  }

  /**
   * The message, when WAHA gave one of the form the gateway reads, of this number's chat (by the
   * number, or by its LID): anything else in an answer is not read further. The chat of a message
   * is read as the webhook reads it (chatIdOf: GOWS leaves `to` null). Only the chats of the listed
   * numbers are read; the account's chat with itself is one only if the owner lists their own
   * number, which the reconcile cannot tell (`from` of our own message is the chat itself in GOWS).
   */
  #ofChat(item: unknown, number: string, lid: string | null): WahaMessage | undefined {
    const parsed = WahaMessageSchema.safeParse(item);
    if (!parsed.success) return undefined;
    const chatId = chatIdOf(parsed.data);
    if (chatId === undefined) return undefined;
    const chat = chatOf(chatId);
    const ours =
      (chat.kind === 'phone' && chat.number === number) ||
      (chat.kind === 'lid' && lid !== null && chat.lid === lid);
    return ours ? parsed.data : undefined;
  }

  /** Whether the message is stored, read without a lock. */
  async #stored(externalId: string): Promise<boolean> {
    const [row] = await withoutCustomerData('find a message', () =>
      this.db
        .select({ id: messages.id })
        .from(messages)
        .where(and(eq(messages.channel, 'whatsapp'), eq(messages.externalId, externalId))),
    );
    return row !== undefined;
  }

  /**
   * Stores the message as an event of its own with its job. The payload keeps only what the
   * gateway reads of a `message.any`: never `_data`. False when the reconcile added it before and
   * it is still on its way.
   */
  async #add(message: WahaMessage, externalId: string, now: Date): Promise<boolean> {
    const payload = {
      id: message.id,
      timestamp: message.timestamp,
      from: message.from ?? null,
      to: message.to ?? null,
      fromMe: message.fromMe,
      body: message.body ?? null,
      hasMedia: message.hasMedia,
      media:
        message.media === undefined || message.media === null
          ? null
          : { mimetype: message.media.mimetype ?? null, filename: message.media.filename ?? null },
    };
    return withoutCustomerData('store a reconciled message', () =>
      this.db.transaction(async (tx) => {
        const [event] = await tx
          .insert(channelEvents)
          .values({
            channel: 'whatsapp',
            sourceId: `${RECONCILE_SOURCE_PREFIX}${externalId}`,
            event: 'message.any',
            payload: { timestamp: now.getTime(), payload },
          })
          .onConflictDoNothing({ target: [channelEvents.channel, channelEvents.sourceId] })
          .returning({ id: channelEvents.id });
        if (event === undefined) return false;
        await this.queue.enqueue(webhookProcessQueue, { eventId: event.id }, { tx });
        return true;
      }),
    );
  }
}
