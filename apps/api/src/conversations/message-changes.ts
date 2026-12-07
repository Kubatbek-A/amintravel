import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type AccountId,
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  type MessageStatus,
  type MessageVersion,
  messages,
} from '../db/schema.js';
import { AiTurnSchedule } from './ai-turn-schedule.js';
import { ContactPolicy, type ContactIdentity } from './contact-policy.js';
import { withoutCustomerData } from './data-error.js';

/** Names a stored message the way its channel does. */
export interface MessageRef {
  channel: Channel;
  /** The number of the agency (WhatsApp, stage 10, part 54): ids are unique within one; unset — 1. */
  account?: AccountId;
  externalId: string;
}

/**
 * What became of a change: `missing` — no such message is stored (yet, or ever); `refused` — the
 * allow-list no longer has the message's contact, nothing was written.
 */
export type EditOutcome = 'edited' | 'unchanged' | 'stale' | 'missing' | 'refused';
export type RevokeOutcome = 'revoked' | 'unchanged' | 'missing' | 'refused';
export type StatusOutcome = 'updated' | 'unchanged' | 'missing' | 'refused';
export type ReactionOutcome = 'updated' | 'unchanged' | 'missing' | 'refused';

/** A message of the customer that an edit changed: what may start a turn of the AI. */
interface EditedByCustomer {
  conversationId: string;
  messageId: string;
}

/** The statuses a channel reports of an outgoing message. */
export type DeliveryStatus = Extract<MessageStatus, 'sent' | 'delivered' | 'read' | 'failed'>;

/** The order of the statuses of an outgoing message that is on its way. */
const PROGRESS: readonly MessageStatus[] = ['queued', 'sent', 'delivered', 'read'];
const PROGRESS_SQL = sql.raw(`ARRAY[${PROGRESS.map((status) => `'${status}'`).join(', ')}]`);

/** The longest reason of a failure kept with a message: a sentence, not a dump. */
export const MESSAGE_ERROR_MAX_LENGTH = 300;

/**
 * What a file of a message the customer deleted is marked with, unless it was stored (stage 5, part
 * 6c): it begins with `gone:` (GONE_PREFIX of MediaFetcher), so the refresh of the conversations
 * never asks the channel for it again.
 */
export const DELETED_FILE_ERROR = 'gone: the message was deleted';

/**
 * What happens to a stored message after it is stored, as the channel reports it (spec, section 8):
 * the author edits it, the customer deletes it or reacts to it, an outgoing message is sent,
 * delivered and read.
 * Every change names the message by the channel's id and is safe to repeat; a change of a message
 * that is not stored changes nothing — it was never admitted (the allow-list), or its own event has
 * not come yet, which the caller may retry. A message of a contact the allow-list no longer has
 * (ContactPolicy) is not changed either: the last line of defence, as in ConversationsStore.
 */
@Injectable()
export class MessageChanges {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly policy: ContactPolicy,
    @Optional() private readonly turns?: AiTurnSchedule,
  ) {}

  /**
   * A new version of the message's text, written at `editedAt`: the current text goes to the
   * history, the new one becomes current. The same text again is `unchanged`; an edit older than the
   * one in force (events come in any order) is `stale` and changes nothing, so the newest version
   * always wins. A deleted message is edited too: the manager sees both marks. The customer's edit
   * of a message the AI already answered sets a turn due, once the edit is stored (AiTurnSchedule,
   * stage 4 part 4: spec, section 8).
   */
  async recordEdit(ref: MessageRef, text: string, editedAt: Date): Promise<EditOutcome> {
    const { outcome, customers } = await withoutCustomerData('record an edit', () =>
      withTransaction(
        this.pool,
        async (tx): Promise<{ outcome: EditOutcome; customers?: EditedByCustomer }> => {
          const edited = await this.#edit(tx, ref, text, editedAt);
          return typeof edited === 'string' ? { outcome: edited } : edited;
        },
      ),
    );
    if (customers !== undefined && this.turns !== undefined) {
      const turns = this.turns;
      await withoutCustomerData('start a turn after an edit', () =>
        turns.afterEdit(customers.conversationId, customers.messageId),
      );
    }
    return outcome;
  }

  /** The edit in the transaction: its outcome, with the message when the customer edited it. */
  async #edit(
    tx: Tx,
    ref: MessageRef,
    text: string,
    editedAt: Date,
  ): Promise<EditOutcome | { outcome: 'edited'; customers?: EditedByCustomer }> {
    const admitted = await this.#admitted(tx, ref);
    if (admitted !== 'admitted') return admitted;
    const [message] = await tx
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        direction: messages.direction,
        text: messages.text,
        editHistory: messages.editHistory,
        editedAt: messages.editedAt,
      })
      .from(messages)
      .where(
        and(
          eq(messages.channel, ref.channel),
          eq(messages.account, ref.account ?? 1),
          eq(messages.externalId, ref.externalId),
        ),
      )
      .for('update');
    if (message === undefined) return 'missing';
    if (message.editedAt !== null && editedAt.getTime() <= message.editedAt.getTime()) {
      return message.text === text ? 'unchanged' : 'stale';
    }
    if (message.text === text) return 'unchanged';
    const previous: MessageVersion = { text: message.text, replacedAt: editedAt.toISOString() };
    await tx
      .update(messages)
      .set({ text, editedAt, editHistory: [...message.editHistory, previous] })
      .where(eq(messages.id, message.id));
    return message.direction === 'in'
      ? {
          outcome: 'edited',
          customers: { conversationId: message.conversationId, messageId: message.id },
        }
      : { outcome: 'edited' };
  }

  /**
   * The customer deleted the message at `revokedAt`: it is marked, its text stays. Its files not
   * stored yet are marked gone in the same transaction (DELETED_FILE_ERROR): WhatsApp gives them no
   * more (stage 5, part 6c: «Обновить» asked for the photo of a deleted message at every press).
   */
  async recordRevoke(ref: MessageRef, revokedAt: Date): Promise<RevokeOutcome> {
    return withoutCustomerData('record a deletion', async () => {
      const admitted = await this.#admitted(this.db, ref);
      if (admitted !== 'admitted') return admitted;
      const revoked = await withTransaction(this.pool, async (tx) => {
        const [updated] = await tx
          .update(messages)
          .set({ deletedAt: revokedAt })
          .where(
            and(
              eq(messages.channel, ref.channel),
              eq(messages.account, ref.account ?? 1),
              eq(messages.externalId, ref.externalId),
              sql`${messages.deletedAt} is null`,
            ),
          )
          .returning({ id: messages.id });
        if (updated === undefined) return false;
        await tx
          .update(attachments)
          .set({ status: 'failed', error: DELETED_FILE_ERROR })
          .where(
            and(
              eq(attachments.messageId, updated.id),
              inArray(attachments.status, ['pending', 'failed']),
            ),
          );
        return true;
      });
      if (revoked) return 'revoked';
      return (await this.#exists(ref)) ? 'unchanged' : 'missing';
    });
  }

  /**
   * What the channel says of an outgoing message. Statuses only move forward — `queued` → `sent`
   * → `delivered` → `read` — whatever order they come in; `failed` (with its reason, cut to
   * MESSAGE_ERROR_MAX_LENGTH) only before delivery. A failed or cancelled message, and an incoming
   * one, never change. The reason must not carry the customer's data: the «Ошибки» section shows
   * it (stage 2, part 6).
   */
  async recordStatus(
    ref: MessageRef,
    status: DeliveryStatus,
    error?: string,
  ): Promise<StatusOutcome> {
    return withoutCustomerData('record a status', async () => {
      const admitted = await this.#admitted(this.db, ref);
      if (admitted !== 'admitted') return admitted;
      const allowed =
        status === 'failed'
          ? sql`${messages.status} in ('queued', 'sent')`
          : sql`array_position(${PROGRESS_SQL}, ${messages.status}::text) < array_position(${PROGRESS_SQL}, ${status}::text)`;
      const updated = await this.db
        .update(messages)
        .set({
          status,
          error: status === 'failed' ? (error?.slice(0, MESSAGE_ERROR_MAX_LENGTH) ?? null) : null,
        })
        .where(
          and(
            eq(messages.channel, ref.channel),
            eq(messages.account, ref.account ?? 1),
            eq(messages.externalId, ref.externalId),
            eq(messages.direction, 'out'),
            allowed,
          ),
        )
        .returning({ id: messages.id });
      if (updated.length > 0) return 'updated';
      return (await this.#exists(ref)) ? 'unchanged' : 'missing';
    });
  }

  /**
   * The customer's reaction to the message at `reactedAt` (an emoji; null — taken back). The newest
   * reaction wins whatever order they come in; of two at the same instant (WhatsApp dates them in
   * seconds) the one applied last — a reaction taken back in the second it was given is not lost.
   * The same one again is `unchanged`.
   */
  async recordReaction(
    ref: MessageRef,
    emoji: string | null,
    reactedAt: Date,
  ): Promise<ReactionOutcome> {
    return withoutCustomerData('record a reaction', async () => {
      const admitted = await this.#admitted(this.db, ref);
      if (admitted !== 'admitted') return admitted;
      const updated = await this.db
        .update(messages)
        .set({ reaction: emoji, reactedAt })
        .where(
          and(
            eq(messages.channel, ref.channel),
            eq(messages.account, ref.account ?? 1),
            eq(messages.externalId, ref.externalId),
            sql`(${messages.reactedAt} is null or ${messages.reactedAt} < ${reactedAt} or (${messages.reactedAt} = ${reactedAt} and ${messages.reaction} is distinct from ${emoji}))`,
          ),
        )
        .returning({ id: messages.id });
      return updated.length > 0 ? 'updated' : 'unchanged';
    });
  }

  /**
   * Whether the allow-list still has the contact the message belongs to, judged by the customer's
   * identities in the channel. `missing` — no such message; `refused` — the contact is not on the
   * list (a customer without identities is never admitted): the caller writes nothing.
   */
  async #admitted(executor: Db | Tx, ref: MessageRef): Promise<'admitted' | 'missing' | 'refused'> {
    const rows = await executor
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(messages)
      .innerJoin(conversations, eq(conversations.id, messages.conversationId))
      .innerJoin(
        customerIdentities,
        and(
          eq(customerIdentities.customerId, conversations.customerId),
          eq(customerIdentities.channel, messages.channel),
        ),
      )
      .where(
        and(
          eq(messages.channel, ref.channel),
          eq(messages.account, ref.account ?? 1),
          eq(messages.externalId, ref.externalId),
        ),
      );
    if (rows.length === 0) return (await this.#exists(ref, executor)) ? 'refused' : 'missing';
    const identities: ContactIdentity[] = rows;
    // Through the caller's transaction, when it has one: not a second connection of the pool.
    return (await this.policy.admits(ref.channel, identities, executor)) ? 'admitted' : 'refused';
  }

  async #exists(ref: MessageRef, executor: Db | Tx = this.db): Promise<boolean> {
    const [row] = await executor
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.channel, ref.channel),
          eq(messages.account, ref.account ?? 1),
          eq(messages.externalId, ref.externalId),
        ),
      );
    return row !== undefined;
  }
}
