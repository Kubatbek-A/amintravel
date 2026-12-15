import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { avatarKeyOf } from '../channels/whatsapp/whatsapp-profiles.js';
import { announce } from '../db/change-notifications.js';
import type { Db, Tx } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  aiRuns,
  attachments,
  channelEvents,
  conversations,
  customerChanges,
  customerIdentities,
  customerNotes,
  customers,
  customerTags,
  DEAL_IS_OPEN,
  dealEvents,
  deals,
  favouriteSearches,
  favouriteTours,
  followUps,
  leadEvents,
  leads,
  messages,
  toolCalls,
  whatsappContacts,
} from '../db/schema.js';
import { queueFileRemovals, removeQueuedFiles } from '../files/file-removals.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { ActorNotAdminError, underAdminAccessLock } from '../managers/manager-accounts.service.js';
import { inBackupWindow } from './attachment-retention.js';
import { withoutCustomerData } from './data-error.js';
import { lockIdentitiesOfCustomers } from './identity-locks.js';

/** The name a lead of an erased customer keeps: the column takes no empty name. */
export const ERASED_LEAD_NAME = '—';

/** How much of a customer one erasure changed: numbers only, for the log. */
interface ErasureCounts {
  conversations: number;
  messages: number;
  attachments: number;
  leads: number;
  channelEvents: number;
  toolCalls: number;
  dealsClosed: number;
  dealEvents: number;
  customerNotes: number;
  customerTags: number;
}

interface Erased {
  erasedAt: Date;
  keys: string[];
  counts: ErasureCounts;
}

/** A number or a LID of WhatsApp as the events name the chat: digits before `@`. */
const DIGITS = /^[0-9]{1,20}$/;

/**
 * «Удалить данные клиента» (stage 6, part 4; the map of stage 6, section 3): an administrator erases
 * what the platform keeps of a customer, at the customer's request. One transaction, under the
 * access lock of the administrators (only an active administrator acts), then the locks of the
 * customer's identities (lockIdentities: a message of the customer being stored waits, or is
 * erased with the rest), then the rows of the customer and the conversations (a reply of the AI or
 * a manager being queued waits, then finds the conversation closed and the contact without
 * identities):
 *
 * - the messages stay as rows — their direction, author, type, time, status and the channel's id
 *   (a random id without the number: by it the reconcile and the store know the message and never
 *   add it again) — without their text, the versions of it, the transcript, the reaction, the code
 *   of a failure; a reply still queued is cancelled;
 * - the attachments become `expired`: without the file, its name, the transcript or description;
 *   the files of the volume and the profile picture go after the commit (file_removals), not in
 *   the window of the nightly backup (they wait in the queue for the cleanup after it);
 * - the calls of the AI's tools of the conversations go (the name of a lead is in them), the passes
 *   stay (`ai_runs`, `media_runs`: counts and cost, by day);
 * - the events of the channel whose payload names the customer's number or LID (`<digits>@…`) go
 *   — of Instagram, those that name the customer's IGSID —,
 *   and so do the customer's identities (the LIDs the list of the allowed numbers knows for the
 *   customer's number are searched too; its rows are the administrator's data and stay);
 * - the leads stay for the accounts of the agency, named ERASED_LEAD_NAME, without the phone, the
 *   note and the comments of their history;
 * - the deals stay for the accounts (stage 8): an open one without leads closes as `lost` with
 *   `customer_erased`, one with a lead keeps its stage for a manager to close; the comments of the
 *   deals and of their history go, the notes and the tags of the customer go, and `source_note`
 *   (`source` stays: a category);
 * - the customer stays as «Удалённый клиент» (`erased_at`, the first one on a repeat), without the
 *   names, the number and the language; the conversations go to a manager, closed, with no turn of
 *   the AI due.
 *
 * Done again it changes nothing more (zeros in the log). The log names the administrator, the
 * customer and the counts — never a number, a name or a text.
 */
@Injectable()
export class CustomerErasure {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CustomerErasure.name) private readonly logger: PinoLogger,
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
  ) {}

  /** Erases the customer's data; undefined when there is no such customer. */
  async erase(
    actorId: string,
    customerId: string,
    now: Date = new Date(),
  ): Promise<{ erasedAt: Date } | undefined> {
    let erased: Erased | undefined;
    try {
      erased = await underAdminAccessLock(this.pool, actorId, (tx) =>
        withoutCustomerData('erase a customer', () => this.#erase(tx, customerId)),
      );
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn({ actorId, customerId, reason: error.name }, 'customer erase refused');
      }
      throw error;
    }
    if (erased === undefined) return undefined;
    // After the commit: no file goes while its row could still be rolled back. In the window of the
    // nightly backup they wait in the queue: the cleanup after it removes them (BACKUP_WINDOW_UTC),
    // so the restore check never counts fewer files than the backup did.
    const files = inBackupWindow(now)
      ? { removed: 0, failed: 0 }
      : await removeQueuedFiles(this.db, this.storage, { keys: erased.keys });
    this.logger.info(
      {
        actorId,
        customerId,
        ...erased.counts,
        filesRemoved: files.removed,
        filesFailed: files.failed,
      },
      'customer erased',
    );
    return { erasedAt: erased.erasedAt };
  }

  async #erase(tx: Tx, customerId: string): Promise<Erased | undefined> {
    const identitiesOf = () =>
      tx
        .select({
          channel: customerIdentities.channel,
          kind: customerIdentities.kind,
          externalId: customerIdentities.externalId,
        })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, customerId));
    // The record first, as a merge takes it (stage 8, part 9): a customer without identities has
    // nothing else that puts the two one after the other.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`customer:${customerId}`}, 0))`,
    );
    // The identities first, the rows after: the order in which a message is stored.
    await lockIdentitiesOfCustomers(tx, [customerId]);
    const [customer] = await tx
      .select({ id: customers.id, phone: customers.phone, avatarKey: customers.avatarKey })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for('update');
    if (customer === undefined) return undefined;
    const conversationIds = (
      await tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.customerId, customerId))
        .for('update')
    ).map((row) => row.id);
    // After the conversations: the order of every path that writes a deal (the spec of the CRM).
    const dealIds = (
      await tx
        .select({ id: deals.id })
        .from(deals)
        .where(eq(deals.customerId, customerId))
        .for('update')
    ).map((row) => row.id);
    const identities = await identitiesOf();
    const whatsapp = identities.filter((identity) => identity.channel === 'whatsapp');
    const phones = [
      ...new Set([
        ...whatsapp
          .filter((identity) => identity.kind === 'phone')
          .map((identity) => identity.externalId),
        ...(customer.phone === null ? [] : [customer.phone]),
      ]),
    ].filter((digits) => DIGITS.test(digits));
    // The LIDs of the number the list of the allowed numbers knows, too: the events may name the
    // chat by a LID the customer's identities do not have (the messages came by the number).
    const listed =
      phones.length === 0
        ? []
        : await tx
            .select({ lid: whatsappContacts.lid })
            .from(whatsappContacts)
            .where(inArray(whatsappContacts.number, phones));
    const lids = [
      ...new Set([
        ...whatsapp
          .filter((identity) => identity.kind === 'lid')
          .map((identity) => identity.externalId),
        ...listed.flatMap((row) => (row.lid === null ? [] : [row.lid])),
      ]),
    ].filter((digits) => DIGITS.test(digits));
    // Instagram's events name the person by IGSID (stage 7, the quick test).
    const igsids = [
      ...new Set(
        identities
          .filter((identity) => identity.channel === 'instagram' && identity.kind === 'instagram')
          .map((identity) => identity.externalId),
      ),
    ].filter((digits) => DIGITS.test(digits));
    // Under Zernio the identity is `zernio:<conversation id>`, whole, in the event's JSON.
    const zernioAddresses = identities
      .filter(
        (identity) =>
          identity.channel === 'instagram' &&
          identity.kind === 'instagram' &&
          identity.externalId.startsWith('zernio:'),
      )
      .map((identity) => identity.externalId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    const ofConversations = tx
      .select({ id: messages.id })
      .from(messages)
      .where(inArray(messages.conversationId, conversationIds));
    const stored =
      conversationIds.length === 0
        ? []
        : await tx
            .select({ key: attachments.storageKey })
            .from(attachments)
            .where(
              and(
                inArray(attachments.messageId, ofConversations),
                isNotNull(attachments.storageKey),
              ),
            );
    const keys = [
      ...stored.flatMap((row) => (row.key === null ? [] : [row.key])),
      ...(customer.avatarKey === null ? [] : [customer.avatarKey]),
      // The picture of the profile may be on the volume without the row knowing it (a profile
      // written while the row was cleared): its key is the customer's own.
      avatarKeyOf(customerId),
    ];
    await queueFileRemovals(tx, keys);

    const counts: ErasureCounts = {
      conversations: conversationIds.length,
      messages: 0,
      attachments: 0,
      leads: 0,
      channelEvents: 0,
      toolCalls: 0,
      dealsClosed: 0,
      dealEvents: 0,
      customerNotes: 0,
      customerTags: 0,
    };
    if (conversationIds.length > 0) {
      counts.attachments =
        (
          await tx
            .update(attachments)
            .set({
              status: 'expired',
              storageKey: null,
              // A photo of a hotel sent by its link (`linked`): the check of the table wants no link
              // without that status.
              sourceUrl: null,
              fileName: null,
              error: null,
              extractStatus: null,
              extractedText: null,
              extractLanguage: null,
              extractError: null,
              extractedAt: null,
            })
            .where(
              and(
                inArray(attachments.messageId, ofConversations),
                or(
                  sql`${attachments.status} <> 'expired'`,
                  isNotNull(attachments.fileName),
                  isNotNull(attachments.extractStatus),
                ),
              ),
            )
        ).rowCount ?? 0;
      counts.messages =
        (
          await tx
            .update(messages)
            .set({
              text: null,
              editHistory: [],
              transcript: null,
              reaction: null,
              reactedAt: null,
              error: null,
              heldAt: null,
              status: sql`case when ${messages.status} = 'queued' then 'cancelled' else ${messages.status} end`,
            })
            .where(
              and(
                inArray(messages.conversationId, conversationIds),
                or(
                  isNotNull(messages.text),
                  sql`${messages.editHistory} <> '[]'::jsonb`,
                  isNotNull(messages.transcript),
                  isNotNull(messages.reaction),
                  isNotNull(messages.error),
                  eq(messages.status, 'queued'),
                ),
              ),
            )
        ).rowCount ?? 0;
      counts.toolCalls =
        (
          await tx
            .delete(toolCalls)
            .where(
              inArray(
                toolCalls.aiRunId,
                tx
                  .select({ id: aiRuns.id })
                  .from(aiRuns)
                  .where(inArray(aiRuns.conversationId, conversationIds)),
              ),
            )
        ).rowCount ?? 0;
    }
    const digits = [...phones, ...lids];
    if (digits.length > 0) {
      // `<digits>@` with no digit before: the number or the LID of a chat, never a longer number
      // that ends with these digits.
      const pattern = `(^|[^0-9])(${digits.join('|')})@`;
      counts.channelEvents =
        (
          await tx
            .delete(channelEvents)
            .where(
              and(
                eq(channelEvents.channel, 'whatsapp'),
                sql`${channelEvents.payload}::text ~ ${pattern}`,
              ),
            )
        ).rowCount ?? 0;
    }
    if (igsids.length > 0 || zernioAddresses.length > 0) {
      // `"<igsid>"`: the id as a whole value of the event's JSON, never a longer one.
      const pattern = `"(${[...igsids, ...zernioAddresses].join('|')})"`;
      counts.channelEvents +=
        (
          await tx
            .delete(channelEvents)
            .where(
              and(
                eq(channelEvents.channel, 'instagram'),
                sql`${channelEvents.payload}::text ~ ${pattern}`,
              ),
            )
        ).rowCount ?? 0;
    }
    const erasedLeads = await tx
      .update(leads)
      // The tour of a lead by hand (stage 10, part 46) is a manager's free words: it goes too.
      .set({ customerName: ERASED_LEAD_NAME, phone: null, note: null, tour: null })
      .where(
        and(
          eq(leads.customerId, customerId),
          or(
            sql`${leads.customerName} <> ${ERASED_LEAD_NAME}`,
            isNotNull(leads.phone),
            isNotNull(leads.note),
            isNotNull(leads.tour),
          ),
        ),
      )
      .returning({ id: leads.id });
    counts.leads = erasedLeads.length;
    await tx
      .update(leadEvents)
      .set({ comment: null })
      .where(
        and(
          inArray(
            leadEvents.leadId,
            tx.select({ id: leads.id }).from(leads).where(eq(leads.customerId, customerId)),
          ),
          isNotNull(leadEvents.comment),
        ),
      );
    if (dealIds.length > 0) {
      const closed = await tx
        .update(deals)
        .set({
          stage: 'lost',
          stageSource: 'auto',
          stageChangedAt: sql`now()`,
          lostReason: 'customer_erased',
          lostFromStage: sql`${deals.stage}`,
          closedAt: sql`now()`,
        })
        .where(
          and(
            inArray(deals.id, dealIds),
            DEAL_IS_OPEN,
            sql`not exists (select 1 from ${leads} where ${leads.dealId} = ${deals.id})`,
          ),
        )
        .returning({ id: deals.id, fromStage: deals.lostFromStage });
      counts.dealsClosed = closed.length;
      if (closed.length > 0) {
        await tx.insert(dealEvents).values(
          closed.map((row) => ({
            dealId: row.id,
            kind: 'lost' as const,
            actor: 'auto' as const,
            fromStage: row.fromStage,
            toStage: 'lost' as const,
          })),
        );
      }
      // A reminder is a manager's free words too (stage 10, part 46): «перезвонить Айгуль».
      await tx
        .update(deals)
        .set({ lostComment: null, reminderOn: null, reminderText: null })
        .where(
          and(
            inArray(deals.id, dealIds),
            or(isNotNull(deals.lostComment), isNotNull(deals.reminderText)),
          ),
        );
      counts.dealEvents =
        (
          await tx
            .update(dealEvents)
            .set({ comment: null })
            .where(and(inArray(dealEvents.dealId, dealIds), isNotNull(dealEvents.comment)))
        ).rowCount ?? 0;
    }
    counts.customerNotes =
      (await tx.delete(customerNotes).where(eq(customerNotes.customerId, customerId))).rowCount ??
      0;
    counts.customerTags =
      (await tx.delete(customerTags).where(eq(customerTags.customerId, customerId))).rowCount ?? 0;
    await tx.delete(customerIdentities).where(eq(customerIdentities.customerId, customerId));
    // The history of the customer holds the names, the numbers and the notes (stage 10, part 46).
    await tx.delete(customerChanges).where(eq(customerChanges.customerId, customerId));
    // The words of the follow-ups (stage 10, part 107): what the customer said, a manager's note.
    await tx
      .update(followUps)
      .set({ note: null })
      .where(and(eq(followUps.customerId, customerId), isNotNull(followUps.note)));
    // The favourites of the managers keep the tour without the link (stage 10, part 63).
    await tx
      .update(favouriteTours)
      .set({ customerId: null })
      .where(eq(favouriteTours.customerId, customerId));
    await tx
      .update(favouriteSearches)
      .set({ customerId: null })
      .where(eq(favouriteSearches.customerId, customerId));
    const [done] = await tx
      .update(customers)
      .set({
        name: null,
        manualName: null,
        phone: null,
        language: null,
        contactName: null,
        whatsappName: null,
        avatarKey: null,
        profileCheckedAt: null,
        sourceNote: null,
        // A manager's words about a contact marked «Не клиент» (stage 10, part 106); the mark stays.
        notCustomerNote: null,
        instagram: null,
        extraPhones: [],
        email: null,
        birthday: null,
        city: null,
        erasedAt: sql`coalesce(${customers.erasedAt}, now())`,
      })
      .where(eq(customers.id, customerId))
      .returning({ erasedAt: customers.erasedAt });
    if (conversationIds.length > 0) {
      await tx
        .update(conversations)
        .set({
          mode: 'human',
          status: 'closed',
          modeChangedAt: sql`now()`,
          attention: null,
          attentionAt: null,
          aiDueAt: null,
          aiSeriesStartedAt: null,
          aiFailures: 0,
          unreadCount: 0,
        })
        .where(inArray(conversations.id, conversationIds));
    }
    // Open tables of the deals and queues keep the name otherwise (stage 8, part 8).
    await announce(tx, { type: 'customer.updated', customerId });
    return { erasedAt: done!.erasedAt!, keys, counts };
  }
}
