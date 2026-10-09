import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { type Channel, type MessageStatus, type MessageVersion, messages } from '../db/schema.js';
import { withoutCustomerData } from './data-error.js';

/** Names a stored message the way its channel does. */
export interface MessageRef {
  channel: Channel;
  externalId: string;
}

/** What became of a change: `missing` — no such message is stored (yet, or ever). */
export type EditOutcome = 'edited' | 'unchanged' | 'stale' | 'missing';
export type RevokeOutcome = 'revoked' | 'unchanged' | 'missing';
export type StatusOutcome = 'updated' | 'unchanged' | 'missing';

/** The statuses a channel reports of an outgoing message. */
export type DeliveryStatus = Extract<MessageStatus, 'sent' | 'delivered' | 'read' | 'failed'>;

/** The order of the statuses of an outgoing message that is on its way. */
const PROGRESS: readonly MessageStatus[] = ['queued', 'sent', 'delivered', 'read'];
const PROGRESS_SQL = sql.raw(`ARRAY[${PROGRESS.map((status) => `'${status}'`).join(', ')}]`);

/** The longest reason of a failure kept with a message: a sentence, not a dump. */
export const MESSAGE_ERROR_MAX_LENGTH = 300;

/**
 * What happens to a stored message after it is stored, as the channel reports it (spec, section 8):
 * the author edits it, the customer deletes it, an outgoing message is sent, delivered and read.
 * Every change names the message by the channel's id and is safe to repeat; a change of a message
 * that is not stored changes nothing — it was never admitted (the allow-list), or its own event has
 * not come yet, which the caller may retry.
 */
@Injectable()
export class MessageChanges {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /**
   * A new version of the message's text, written at `editedAt`: the current text goes to the
   * history, the new one becomes current. The same text again is `unchanged`; an edit older than the
   * one in force (events come in any order) is `stale` and changes nothing, so the newest version
   * always wins. A deleted message is edited too: the manager sees both marks.
   */
  async recordEdit(ref: MessageRef, text: string, editedAt: Date): Promise<EditOutcome> {
    return withoutCustomerData('record an edit', () =>
      withTransaction(this.pool, async (tx) => {
        const [message] = await tx
          .select({
            id: messages.id,
            text: messages.text,
            editHistory: messages.editHistory,
            editedAt: messages.editedAt,
          })
          .from(messages)
          .where(and(eq(messages.channel, ref.channel), eq(messages.externalId, ref.externalId)))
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
        return 'edited';
      }),
    );
  }

  /** The customer deleted the message at `revokedAt`: it is marked, its text stays. */
  async recordRevoke(ref: MessageRef, revokedAt: Date): Promise<RevokeOutcome> {
    return withoutCustomerData('record a deletion', async () => {
      const updated = await this.db
        .update(messages)
        .set({ deletedAt: revokedAt })
        .where(
          and(
            eq(messages.channel, ref.channel),
            eq(messages.externalId, ref.externalId),
            sql`${messages.deletedAt} is null`,
          ),
        )
        .returning({ id: messages.id });
      if (updated.length > 0) return 'revoked';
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

  async #exists(ref: MessageRef): Promise<boolean> {
    const [row] = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.channel, ref.channel), eq(messages.externalId, ref.externalId)));
    return row !== undefined;
  }
}
