import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, gte } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  type ContactIdentity,
  ContactPolicy,
  type ContactRule,
  ruleAdmits,
} from '../../conversations/contact-policy.js';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  type AccountId,
  channelEvents,
  conversations,
  customerIdentities,
  FIRST_ACCOUNT,
  messages,
} from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { webhookProcessQueue } from '../../queue/queues.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ChannelWatch } from '../channel-watch.js';
import { RECENT_MESSAGES_MAX, type WahaClient, sessionClient } from './waha-client.js';
import { isAlbumHead, type WahaMessage, WahaMessageSchema } from './waha-events.js';
import { canonicalMessageId, chatIdOf, chatOf } from './waha-ids.js';
import { accountField } from './waha-names.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppAccounts } from './whatsapp-accounts.js';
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
/** The window of the reconcile of one number for «Обновить» (stage 3, part 4c): the last day. */
export const RECONCILE_NUMBER_WINDOW_MS = 24 * 60 * 60_000;
/**
 * The job of an event the reconcile of one number adds waits this long, in seconds: «Обновить»
 * reads the event itself at once; the job is there in case it could not.
 */
export const RECONCILE_NUMBER_JOB_DELAY_SECONDS = 60;

/**
 * «Отвечать всем»: the most customers one run reads the chats of (the latest first) — two chats
 * each, one by one, within RECONCILE_TIMEOUT_MS: ≈ 250 ms a call.
 */
export const RECONCILE_CONTACTS_MAX = 30;

/** The chats of one contact: its number and its LID, either of them none. */
interface ReconcileTarget {
  number: string | null;
  lid: string | null;
}

/** What one run found: chats asked, messages found, events added. */
interface Counts {
  chats: number;
  found: number;
  added: number;
}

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
 *
 * `reconcileNumber` reads the chats of one listed number over the last day (RECONCILE_NUMBER_WINDOW_MS,
 * never before the connection) for «Обновить» of the «Диалоги» section (stage 3, part 4c): the same
 * comparison and the same events, but the window of the reconcile and its mark (`channel_watch`)
 * stay as they are, and the job of an added event waits (RECONCILE_NUMBER_JOB_DELAY_SECONDS) — the
 * caller reads the event itself.
 *
 * While «Отвечать всем» is on (stage 6, part 5) the chats read are those of the conversations with
 * a message within the last day (RECONCILE_MAX_WINDOW_MS; RECONCILE_CONTACTS_MAX customers, the
 * latest first; a run whose time is spent leaves the rest for the next one, and its window stays): a
 * customer's first number and LID — a LID alone for a customer known by it — but an exception's;
 * never the list of the account's chats (a message lost of a contact with no conversation yet is
 * not found). `reconcileContact` reads one contact so (a LID alone too).
 *
 * Each number of the agency is reconciled on its own (stage 10, part 54): its session, its moment
 * of connection, its window (`channel_watch` of the number), its conversations; the time of a run is
 * shared between the numbers watched, and a failure of one fails the run after the other is read.
 */
@Injectable()
export class WhatsAppReconciler {
  readonly #policy: ContactPolicy;

  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppReconciler.name) private readonly logger: PinoLogger,
    /** The numbers reconciled; none (the tests of stage 3) — the first alone. */
    @Optional() private readonly accounts?: WhatsAppAccounts,
  ) {
    this.#policy = new ContactPolicy(settings);
  }

  async run(now = new Date(), timeoutMs = RECONCILE_TIMEOUT_MS): Promise<void> {
    if (this.client === null) return;
    const accounts = (await this.accounts?.watched()) ?? [FIRST_ACCOUNT];
    let failed: Error | undefined;
    for (const account of accounts) {
      try {
        await this.#run(
          sessionClient(this.client, account),
          account,
          now,
          Math.floor(timeoutMs / accounts.length),
        );
      } catch (error) {
        failed ??= error instanceof Error ? error : new Error(String(error));
      }
    }
    if (failed !== undefined) throw failed;
  }

  async #run(client: WahaClient, account: AccountId, now: Date, timeoutMs: number): Promise<void> {
    const signal = AbortSignal.timeout(timeoutMs);
    let session: string;
    try {
      session = (await client.session(signal))?.status ?? 'none';
    } catch {
      session = 'unavailable';
    }
    if (session !== 'WORKING') {
      this.logger.info(
        { ...accountField(account), session },
        'whatsapp not reconciled: the session does not work',
      );
      return;
    }
    const connectedAt = await this.contacts.connectedAt(account);
    if (connectedAt === undefined) {
      this.logger.info(
        accountField(account),
        'whatsapp not reconciled: the moment of connection is not known',
      );
      return;
    }
    const watched = await this.watch.read('whatsapp', account);
    const last = watched?.reconciledAt?.getTime() ?? now.getTime() - RECONCILE_FIRST_WINDOW_MS;
    const from = new Date(
      Math.max(
        connectedAt.getTime(),
        last - RECONCILE_MARGIN_MS,
        now.getTime() - RECONCILE_MAX_WINDOW_MS,
      ),
    );
    const rule = await this.#policy.rule('whatsapp');
    const numbers =
      rule.kind === 'list'
        ? await this.#listed(account, rule.numbers)
        : await this.#recent(account, rule, now);
    const seen = new Set<string>();
    const counts: Counts = { chats: 0, found: 0, added: 0 };
    let failed = 0;
    let full = false;
    /** «Отвечать всем»: the customers left for the next run when the time of this one is spent. */
    let skipped = 0;
    for (const { number, lid } of numbers) {
      if (rule.kind === 'all' && signal.aborted) {
        skipped += 1;
        continue;
      }
      try {
        const own = AbortSignal.any([signal, AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS)]);
        const read = await this.#readChats(client, {
          account,
          number,
          lid,
          from,
          connectedAt,
          signal: own,
          seen,
          counts,
          now,
        });
        if (read.full) full = true;
      } catch {
        // Neither the number nor the error (it may carry the address asked) is logged.
        if (rule.kind === 'all' && signal.aborted) skipped += 1;
        else failed += 1;
      }
    }
    if (failed > 0) {
      this.logger.warn(
        { ...accountField(account), numbers: numbers.length, ...counts, failed },
        'whatsapp partly reconciled',
      );
      throw new Error(`whatsapp reconcile: ${failed} of ${numbers.length} numbers failed`);
    }
    // «Отвечать всем»: the time of the run is spent — the window does not move, the next run reads
    // the latest conversations again; not a failure of WAHA.
    if (skipped > 0) {
      this.logger.warn(
        { ...accountField(account), numbers: numbers.length, ...counts, skipped },
        'whatsapp reconcile ran out of time',
      );
      return;
    }
    // A chat that filled its answer has more: the window does not move, the next run reads on.
    if (!full) await this.watch.markReconciled('whatsapp', now, account);
    else
      this.logger.warn(
        { ...accountField(account), numbers: numbers.length, ...counts },
        'whatsapp reconcile hit its limit',
      );
    this.logger.info(
      { ...accountField(account), numbers: numbers.length, ...counts },
      'whatsapp reconciled',
    );
  }

  /** The listed numbers, each with the LID WAHA gave it. */
  async #listed(account: AccountId, numbers: readonly string[]): Promise<ReconcileTarget[]> {
    const known = new Map((await this.contacts.all(account)).map((row) => [row.number, row.lid]));
    return numbers.map((number) => ({ number, lid: known.get(number) ?? null }));
  }

  /**
   * «Отвечать всем»: the customers of the conversations with a message within the last day, the
   * latest first — each by its first number and its first LID — but those the rule refuses.
   */
  async #recent(account: AccountId, rule: ContactRule, now: Date): Promise<ReconcileTarget[]> {
    const rows = await withoutCustomerData('read the recent conversations', () =>
      this.db
        .select({
          customerId: conversations.customerId,
          kind: customerIdentities.kind,
          externalId: customerIdentities.externalId,
        })
        .from(conversations)
        .innerJoin(
          customerIdentities,
          and(
            eq(customerIdentities.customerId, conversations.customerId),
            eq(customerIdentities.channel, 'whatsapp'),
          ),
        )
        .where(
          and(
            eq(conversations.channel, 'whatsapp'),
            eq(conversations.account, account),
            gte(conversations.lastMessageAt, new Date(now.getTime() - RECONCILE_MAX_WINDOW_MS)),
          ),
        )
        .orderBy(
          desc(conversations.lastMessageAt),
          conversations.id,
          asc(customerIdentities.createdAt),
        )
        .limit(RECONCILE_CONTACTS_MAX * 4),
    );
    const byCustomer = new Map<string, ContactIdentity[]>();
    for (const row of rows) {
      const identities = byCustomer.get(row.customerId) ?? [];
      identities.push({ kind: row.kind, externalId: row.externalId });
      byCustomer.set(row.customerId, identities);
    }
    return [...byCustomer.values()]
      .filter((identities) => ruleAdmits(rule, identities))
      .map((identities) => ({
        number: identities.find((identity) => identity.kind === 'phone')?.externalId ?? null,
        lid: identities.find((identity) => identity.kind === 'lid')?.externalId ?? null,
      }))
      .slice(0, RECONCILE_CONTACTS_MAX);
  }

  /** reconcileContact of a number, with the LID WAHA gave it (stage 3, part 4c). */
  reconcileNumber(
    number: string,
    now = new Date(),
    account: AccountId = FIRST_ACCOUNT,
  ): Promise<string[]> {
    return this.reconcileContact({ number, lid: null }, now, account);
  }

  /**
   * Reads the chats of one contact over the last day — its number, and its LID (given, or the one
   * WAHA gave the number) — and adds what is not stored, as `run` does, without moving the window
   * of the reconcile (stage 3, part 4c; a LID alone, stage 6, part 5). Our ids of the events it
   * added; none while WAHA is not configured, the session does not work, the moment of the
   * connection is not known or the rule of the contacts refuses the contact. A failure of WAHA is
   * thrown (without the number).
   */
  async reconcileContact(
    contact: ReconcileTarget,
    now = new Date(),
    account: AccountId = FIRST_ACCOUNT,
  ): Promise<string[]> {
    if (this.client === null) return [];
    // The session of the number of the conversation (stage 10, part 54).
    const client = sessionClient(this.client, account);
    const signal = AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS);
    let session: string | undefined;
    try {
      session = (await client.session(signal))?.status;
    } catch {
      session = undefined;
    }
    if (session !== 'WORKING') return [];
    const connectedAt = await this.contacts.connectedAt(account);
    if (connectedAt === undefined) return [];
    const identities: ContactIdentity[] = [
      ...(contact.number === null ? [] : [{ kind: 'phone' as const, externalId: contact.number }]),
      ...(contact.lid === null ? [] : [{ kind: 'lid' as const, externalId: contact.lid }]),
    ];
    if (!(await this.#policy.admits('whatsapp', identities))) return [];
    const from = new Date(
      Math.max(connectedAt.getTime(), now.getTime() - RECONCILE_NUMBER_WINDOW_MS),
    );
    const added: string[] = [];
    await this.#readChats(client, {
      account,
      number: contact.number,
      lid:
        contact.lid ??
        (contact.number === null
          ? null
          : ((await this.contacts.contactOf(contact.number, account))?.lid ?? null)),
      from,
      connectedAt,
      signal,
      seen: new Set(),
      counts: { chats: 0, found: 0, added: 0 },
      now,
      added,
    });
    return added;
  }

  /**
   * The chats of one number (`<number>@c.us`, and `<lid>@lid` where WAHA gave it a LID) from
   * `from`: each message not stored becomes an event of its own. `full`: a chat filled its answer.
   * `added`: where the ids of the added events go — their jobs then wait (reconcileNumber).
   */
  async #readChats(
    client: WahaClient,
    chats: {
      account: AccountId;
      number: string | null;
      lid: string | null;
      from: Date;
      connectedAt: Date;
      signal: AbortSignal;
      seen: Set<string>;
      counts: Counts;
      now: Date;
      added?: string[];
    },
  ): Promise<{ full: boolean }> {
    const { account, number, lid, from, connectedAt, signal, seen, counts, now, added } = chats;
    let full = false;
    const chatIds = [
      ...(number === null ? [] : [`${number}@c.us`]),
      ...(lid === null ? [] : [`${lid}@lid`]),
    ];
    for (const chatId of chatIds) {
      counts.chats += 1;
      const items = await client.recentMessages(chatId, from, RECENT_MESSAGES_MAX, signal);
      for (const item of items) {
        const message = this.#ofChat(item, number, lid);
        if (message === undefined) continue;
        const externalId = canonicalMessageId(message.id);
        if (externalId === undefined || seen.has(externalId)) continue;
        // History the account had before the platform was connected is never added.
        if (message.timestamp < Math.floor(connectedAt.getTime() / 1000)) continue;
        seen.add(externalId);
        counts.found += 1;
        if (await this.#stored(account, externalId)) continue;
        const eventId = await this.#add(account, message, externalId, now, added !== undefined);
        if (eventId === undefined) continue;
        counts.added += 1;
        added?.push(eventId);
      }
      if (items.length >= RECENT_MESSAGES_MAX) full = true;
    }
    return { full };
  }

  /**
   * The message, when WAHA gave one of the form the gateway reads, of this number's chat (by the
   * number, or by its LID): anything else in an answer is not read further. The chat of a message
   * is read as the webhook reads it (chatIdOf: GOWS leaves `to` null). Only the chats of the listed
   * numbers are read; the account's chat with itself is one only if the owner lists their own
   * number, which the reconcile cannot tell (`from` of our own message is the chat itself in GOWS).
   * The head of an album is no message (isAlbumHead, stage 4 part 7): the event the reconcile adds
   * keeps no `_data`, so it is left out here, where the sign is still there.
   */
  #ofChat(item: unknown, number: string | null, lid: string | null): WahaMessage | undefined {
    const parsed = WahaMessageSchema.safeParse(item);
    if (!parsed.success) return undefined;
    const chatId = chatIdOf(parsed.data);
    if (chatId === undefined) return undefined;
    const chat = chatOf(chatId);
    const ours =
      (chat.kind === 'phone' && number !== null && chat.number === number) ||
      (chat.kind === 'lid' && lid !== null && chat.lid === lid);
    return ours && !isAlbumHead(parsed.data) ? parsed.data : undefined;
  }

  /** Whether the message is stored, read without a lock. */
  async #stored(account: AccountId, externalId: string): Promise<boolean> {
    const [row] = await withoutCustomerData('find a message', () =>
      this.db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.channel, 'whatsapp'),
            eq(messages.account, account),
            eq(messages.externalId, externalId),
          ),
        ),
    );
    return row !== undefined;
  }

  /**
   * Stores the message as an event of its own with its job. The payload keeps only what the
   * gateway reads of a `message.any`: never `_data`; `ack` — a message from the phone starts with
   * the status WhatsApp gave it (stage 4, part 7). Our id of the event; undefined when the
   * reconcile added it before. `delayed`: its job waits RECONCILE_NUMBER_JOB_DELAY_SECONDS.
   */
  async #add(
    account: AccountId,
    message: WahaMessage,
    externalId: string,
    now: Date,
    delayed: boolean,
  ): Promise<string | undefined> {
    const payload = {
      id: message.id,
      timestamp: message.timestamp,
      from: message.from ?? null,
      to: message.to ?? null,
      fromMe: message.fromMe,
      body: message.body ?? null,
      hasMedia: message.hasMedia,
      ack: typeof message.ack === 'number' ? message.ack : null,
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
            account,
            sourceId: `${RECONCILE_SOURCE_PREFIX}${externalId}`,
            event: 'message.any',
            payload: { timestamp: now.getTime(), payload },
          })
          .onConflictDoNothing({
            target: [channelEvents.channel, channelEvents.account, channelEvents.sourceId],
          })
          .returning({ id: channelEvents.id });
        if (event === undefined) return undefined;
        await this.queue.enqueue(
          webhookProcessQueue,
          { eventId: event.id },
          { tx, ...(delayed ? { startAfter: RECONCILE_NUMBER_JOB_DELAY_SECONDS } : {}) },
        );
        return event.id;
      }),
    );
  }
}
