import type { CustomerMergeRefusal } from '@amin/contracts';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { avatarKeyOf } from '../channels/whatsapp/whatsapp-profiles.js';
import { inBackupWindow } from '../conversations/attachment-retention.js';
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { lockIdentitiesOfCustomers } from '../conversations/identity-locks.js';
import { addModeNote } from '../conversations/system-notes.js';
import { announce } from '../db/change-notifications.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  aiTurns,
  conversations,
  type DealRow,
  customerChanges,
  customerIdentities,
  customerMerges,
  customerNotes,
  customers,
  customerTags,
  dealEvents,
  deals,
  favouriteSearches,
  favouriteTours,
  followUpEvents,
  followUps,
  leads,
  type NewDeal,
} from '../db/schema.js';
import {
  isClosedStage,
  leadsOfDeal,
  lostValues,
  type NewDealEvent,
  recomputedDetails,
  type SettableStage,
} from '../deals/deal-links.js';
import { queueFileRemovals, removeQueuedFiles } from '../files/file-removals.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import {
  keptDeal,
  mergedCustomerValues,
  mergeNoteText,
  mergeRefusal,
  type MergeSide,
} from './customer-merge-rules.js';
import { recordChanges } from './customer-changes.js';
import { setHolder } from './customer-holder.js';
import { survivorOf } from './merged-customers.js';

export type CustomerMergeOutcome =
  | { kind: 'merged'; customerId: string }
  | { kind: 'already'; customerId: string }
  | { kind: 'missing' }
  | { kind: 'refused'; refusal: CustomerMergeRefusal };

/** How many rows a merge moved: numbers only, for the log and the trace. */
interface MergeCounts {
  conversations: number;
  leads: number;
  deals: number;
  notes: number;
  tags: number;
  identities: number;
  leadsMovedToKeptDeal: number;
  dealsClosed: number;
}

type Done = Exclude<CustomerMergeOutcome, { kind: 'merged' }>;
type Merged = { kind: 'merged'; customerId: string; counts: MergeCounts; files: string[] };

/** The entry of the history of the deal that stays. */
const MERGE_EVENT_COMMENT = 'Объединены две записи клиента';

/**
 * The merge of two customers (stage 8, part 9; the spec of the CRM, section 11.3): `survivorId`
 * stays, `otherId` goes, and it cannot be undone. One transaction; a refusal is decided before the
 * first write. The order of the locks is this part's own (its plan says why): the records of both
 * (an erasure waits), the identities of both (a message of either waits), the conversations
 * `FOR NO KEY UPDATE` (no turn of the AI may be under way on those of `otherId`; a reply of the
 * AI, which locks one and then writes the customer, waits or finishes first; the job's reference
 * to a conversation is not stopped), the customers `FOR UPDATE`, the deals, the leads. The deal
 * that closes hands over its leads before it closes, so `merged` cancels none of them (section
 * 5.6).
 * The log names the manager, the two ids and the counts — never a name, a number or a tag.
 */
@Injectable()
export class CustomerMerge {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CustomerMerge.name) private readonly logger: PinoLogger,
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
  ) {}

  async merge(
    survivorId: string,
    otherId: string,
    managerId: string,
    now: Date = new Date(),
  ): Promise<CustomerMergeOutcome> {
    const done = await withoutCustomerData('merge two customers', () =>
      withTransaction(this.pool, (tx) => this.#merge(tx, survivorId, otherId, managerId)),
    );
    if (done.kind !== 'merged') {
      if (done.kind === 'refused') {
        this.logger.warn(
          { managerId, customerId: survivorId, mergedCustomerId: otherId, reason: done.refusal },
          'customer merge refused',
        );
      }
      return done;
    }
    // After the commit: as an erasure, no file goes while its row could still be rolled back, and
    // in the window of the nightly backup the files wait for the cleanup after it.
    const files = inBackupWindow(now)
      ? { removed: 0, failed: 0 }
      : await removeQueuedFiles(this.db, this.storage, { keys: done.files });
    this.logger.info(
      {
        managerId,
        customerId: survivorId,
        mergedCustomerId: otherId,
        ...done.counts,
        filesRemoved: files.removed,
        filesFailed: files.failed,
      },
      'customers merged',
    );
    return { kind: 'merged', customerId: done.customerId };
  }

  /** A merge done before: the customer the record lives on as. */
  async #already(tx: Tx, survivorId: string, otherId: string): Promise<string | undefined> {
    const [trace] = await tx
      .select({ into: customerMerges.intoCustomerId })
      .from(customerMerges)
      .where(eq(customerMerges.mergedCustomerId, otherId));
    return trace?.into === survivorId ? survivorOf(tx, survivorId) : undefined;
  }

  async #merge(
    tx: Tx,
    survivorId: string,
    otherId: string,
    managerId: string,
  ): Promise<Done | Merged> {
    if (survivorId === otherId) return { kind: 'refused', refusal: 'same' };
    const before = await this.#already(tx, survivorId, otherId);
    if (before !== undefined) return { kind: 'already', customerId: before };

    const both = [survivorId, otherId];
    // The two records first: a customer without identities has nothing else that puts an erasure
    // and a merge one after the other.
    for (const id of [...both].sort()) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`customer:${id}`}, 0))`);
    }
    await lockIdentitiesOfCustomers(tx, both);
    await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(inArray(conversations.customerId, both))
      .orderBy(asc(conversations.id))
      .for('no key update');
    // A turn of the AI under way on a conversation of the record that goes would lose the lead it
    // makes (ai-leads.ts reads that customer `FOR SHARE` and finds the row gone: the turn fails).
    // No turn starts meanwhile: taking one locks the conversation, held here.
    const [busy] = await tx
      .select({ id: aiTurns.id })
      .from(aiTurns)
      .innerJoin(conversations, eq(conversations.id, aiTurns.conversationId))
      .where(
        and(
          eq(conversations.customerId, otherId),
          eq(aiTurns.status, 'running'),
          gt(aiTurns.leaseUntil, sql`clock_timestamp()`),
        ),
      )
      .limit(1);
    if (busy !== undefined) return { kind: 'refused', refusal: 'busy' };
    const rows = await tx
      .select()
      .from(customers)
      .where(inArray(customers.id, both))
      .orderBy(asc(customers.id))
      .for('update');
    const survivor = rows.find((row) => row.id === survivorId);
    const other = rows.find((row) => row.id === otherId);
    if (survivor === undefined || other === undefined) {
      // The same merge, sent twice at once, finished while this one waited.
      const twin = await this.#already(tx, survivorId, otherId);
      return twin === undefined ? { kind: 'missing' } : { kind: 'already', customerId: twin };
    }

    const refusal = mergeRefusal(
      await this.#side(tx, survivorId, survivor),
      await this.#side(tx, otherId, other),
    );
    if (refusal !== null) return { kind: 'refused', refusal };

    const allDeals = await tx
      .select()
      .from(deals)
      .where(inArray(deals.customerId, both))
      .orderBy(asc(deals.id))
      .for('update');
    await tx
      .select({ id: leads.id })
      .from(leads)
      .where(inArray(leads.customerId, both))
      .orderBy(asc(leads.id))
      .for('update');

    const at = new Date();
    const open = allDeals.filter((deal) => !isClosedStage(deal.stage));
    const [first, second] = open;
    const kept = first !== undefined && second !== undefined ? keptDeal(first, second) : first;
    const closing = open.find((deal) => deal.id !== kept?.id);

    const counts: MergeCounts = {
      conversations: 0,
      leads: 0,
      deals: 0,
      notes: 0,
      tags: 0,
      identities: 0,
      leadsMovedToKeptDeal: 0,
      dealsClosed: 0,
    };
    // In this order: the leads leave the deal before it closes, it closes before it changes hands
    // (one open deal per customer), and the other rows follow.
    if (kept !== undefined && closing !== undefined) {
      counts.leadsMovedToKeptDeal =
        (await tx.update(leads).set({ dealId: kept.id }).where(eq(leads.dealId, closing.id)))
          .rowCount ?? 0;
      await tx
        .update(deals)
        .set({
          ...lostValues(closing.stage as SettableStage, 'merged', null, at),
          touchedAt: at,
        })
        .where(eq(deals.id, closing.id));
      await tx.insert(dealEvents).values({
        dealId: closing.id,
        at,
        kind: 'lost',
        actor: 'manager',
        managerId,
        fromStage: closing.stage,
        toStage: 'lost',
      });
      counts.dealsClosed = 1;
    }

    counts.conversations =
      (
        await tx
          .update(conversations)
          .set({ customerId: survivorId })
          .where(eq(conversations.customerId, otherId))
      ).rowCount ?? 0;
    // The panels read the name of a conversation from its customer: all of them show the new one.
    await tx
      .update(conversations)
      .set({ updatedAt: sql`now()` })
      .where(eq(conversations.customerId, survivorId));
    counts.leads =
      (await tx.update(leads).set({ customerId: survivorId }).where(eq(leads.customerId, otherId)))
        .rowCount ?? 0;
    counts.deals =
      (await tx.update(deals).set({ customerId: survivorId }).where(eq(deals.customerId, otherId)))
        .rowCount ?? 0;
    // The favourites of the managers follow the customer (stage 10, part 63).
    await tx
      .update(favouriteTours)
      .set({ customerId: survivorId })
      .where(eq(favouriteTours.customerId, otherId));
    await tx
      .update(favouriteSearches)
      .set({ customerId: survivorId })
      .where(eq(favouriteSearches.customerId, otherId));
    // The follow-ups and their history follow the customer (stage 10, part 107); the open ones of
    // the deal the merge closed go to the deal kept, which goes on.
    if (kept !== undefined && closing !== undefined) {
      await tx
        .update(followUps)
        .set({ dealId: kept.id })
        .where(and(eq(followUps.dealId, closing.id), isNull(followUps.doneAt)));
    }
    await tx
      .update(followUps)
      .set({ customerId: survivorId })
      .where(eq(followUps.customerId, otherId));
    await tx
      .update(followUpEvents)
      .set({ customerId: survivorId })
      .where(eq(followUpEvents.customerId, otherId));
    counts.notes =
      (
        await tx
          .update(customerNotes)
          .set({ customerId: survivorId })
          .where(eq(customerNotes.customerId, otherId))
      ).rowCount ?? 0;
    // Both have the same tag often: one row each, and the cascade below finds none of the other's.
    await tx.execute(sql`
      insert into customer_tags (customer_id, tag)
      select ${survivorId}::uuid, tag from customer_tags where customer_id = ${otherId}::uuid
      on conflict do nothing`);
    counts.tags =
      (await tx.delete(customerTags).where(eq(customerTags.customerId, otherId))).rowCount ?? 0;
    // The history of the other (stage 10, part 46) goes with its rows: the cascade would delete it.
    await tx
      .update(customerChanges)
      .set({ customerId: survivorId })
      .where(eq(customerChanges.customerId, otherId));
    counts.identities =
      (
        await tx
          .update(customerIdentities)
          .set({ customerId: survivorId })
          .where(eq(customerIdentities.customerId, otherId))
      ).rowCount ?? 0;

    if (kept !== undefined) await this.#settleKeptDeal(tx, kept, closing, managerId, at);

    const merged = mergedCustomerValues(survivor, other);
    // «Не клиент» of the record that stays goes, the other a customer (stage 10, part 106).
    if (survivor.notCustomer !== null && merged.notCustomer === null) {
      await recordChanges(tx, survivorId, managerId, [
        { field: 'notCustomer', before: survivor.notCustomer, after: null },
      ]);
    }
    const note = mergeNoteText(survivor, other, merged);
    if (note !== null) {
      await tx.insert(customerNotes).values({ customerId: survivorId, managerId, text: note });
    }
    await tx
      .update(customers)
      .set({ ...merged, updatedAt: sql`now()` })
      .where(eq(customers.id, survivorId));
    // The holder (stage 10, part 57; task 10, item 9): the record's that stays; nobody there — the
    // other's, if they are still active. In the history of the customer, by the manager merging.
    if (survivor.managerId === null && other.managerId !== null) {
      await setHolder(tx, survivorId, other.managerId, managerId);
    }
    if (merged.aiOff) {
      // «AI не отвечает этому клиенту» of either record (stage 10, part 20): the conversations of
      // the AI of the record that stays go to the managers; their rows are locked above.
      const ofAi = await tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(and(eq(conversations.customerId, survivorId), eq(conversations.mode, 'ai')))
        .orderBy(asc(conversations.id));
      for (const { id } of ofAi) {
        await handToManagers(tx, id, null);
        await addModeNote(tx, id, { reason: 'ai_off', managerId: null });
      }
    }

    // The picture of the other is a file named after it, whether its row knew of it or not.
    const files = [
      ...new Set([avatarKeyOf(otherId), ...(other.avatarKey === null ? [] : [other.avatarKey])]),
    ];
    await queueFileRemovals(tx, files);
    await tx.insert(customerMerges).values({
      mergedCustomerId: otherId,
      intoCustomerId: survivorId,
      managerId,
      counts: { ...counts },
    });
    await tx.delete(customers).where(eq(customers.id, otherId));
    await announce(tx, { type: 'customer.updated', customerId: survivorId });
    await announce(tx, { type: 'customer.updated', customerId: otherId });
    return { kind: 'merged', customerId: survivorId, counts, files };
  }

  async #side(tx: Tx, id: string, row: { erasedAt: Date | null; phone: string | null }) {
    // One after the other: a transaction has one connection.
    const chats = await tx
      .select({ channel: conversations.channel })
      .from(conversations)
      .where(eq(conversations.customerId, id));
    const identities = await tx
      .select({ channel: customerIdentities.channel })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, id));
    const tags = await tx
      .select({ tag: customerTags.tag })
      .from(customerTags)
      .where(eq(customerTags.customerId, id));
    const side: MergeSide = {
      id,
      erasedAt: row.erasedAt,
      phone: row.phone,
      channels: [...new Set([...chats, ...identities].map((item) => item.channel))],
      tags: tags.map((item) => item.tag),
    };
    return side;
  }

  /**
   * The deal that stays: the main lead, the sum and the dates again (4.1 and 5.3, unless a manager
   * wrote them), what the closing deal alone knew, and the job reads it afresh (its conversations
   * and leads have changed).
   */
  async #settleKeptDeal(
    tx: Tx,
    kept: DealRow,
    closing: DealRow | undefined,
    managerId: string,
    at: Date,
  ): Promise<void> {
    const values: Partial<NewDeal> = {
      ...recomputedDetails(kept, await leadsOfDeal(tx, kept.id)),
      syncedAt: null,
      touchedAt: at,
    };
    const events: NewDealEvent[] = [
      {
        dealId: kept.id,
        at,
        kind: 'comment',
        actor: 'manager',
        managerId,
        comment: MERGE_EVENT_COMMENT,
      },
    ];
    if (closing !== undefined) {
      if (kept.stage === 'booked' && kept.paymentDueOn === null) {
        values.paymentDueOn = closing.paymentDueOn;
      }
    }
    await tx.update(deals).set(values).where(eq(deals.id, kept.id));
    await tx.insert(dealEvents).values(events);
  }
}
