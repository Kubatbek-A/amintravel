import { Injectable } from '@nestjs/common';
import { type AnyColumn, and, eq, inArray, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db, Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type AccountId,
  type Channel,
  type ChannelRestriction,
  type ChannelSessionState,
  type ChannelWatchRow,
  channelWatch,
  conversations,
  messages,
  type RestartReason,
} from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { messageSendQueue } from '../queue/queues.js';

/** Why message.send holds a message instead of sending it. */
export type HoldReason = 'session' | 'restriction';

/**
 * A fall of the session this soon after a restart for send failures or silence continues that row
 * of restarts (ChannelWatch.record); a later one starts a row of its own.
 */
export const RESTART_ROW_MS = 60 * 60_000;

/** What the watchdog saw of a channel, to record. */
export interface WatchedState {
  session: ChannelSessionState;
  restriction: ChannelRestriction | null;
  restrictedUntil: Date | null;
  /** A restart the watchdog made now, and why. */
  restart?: RestartReason;
  /** The restart made earlier for send failures or silence has done its work (see record). */
  recovered?: boolean;
}

/**
 * A conversation with a new contact, in WhatsApp's sense: one the account had no chat with before
 * it was connected (`preexisting`), and that none of our messages reached yet. WhatsApp's limits of
 * errors 463 and 475 are on messages to such contacts (stage 3, part 5: checked on the live number
 * in part 4).
 */
function isNewContact(conversationId: AnyColumn | string): SQL {
  return sql`not exists (
    select 1 from ${conversations} c
    where c.id = ${conversationId} and (c.preexisting or exists (
      select 1 from ${messages} m
      where m.conversation_id = c.id and m.direction = 'out'
        and m.status in ('sent', 'delivered', 'read')
    ))
  )`;
}

/** Whether a restriction is in force at `now`: no end known, or an end still to come. */
export function isRestricted(
  row: Pick<ChannelWatchRow, 'restriction' | 'restrictedUntil'>,
  now: Date,
): boolean {
  return (
    row.restriction !== null &&
    (row.restrictedUntil === null || row.restrictedUntil.getTime() > now.getTime())
  );
}

/**
 * Whether message.send holds the message of a conversation now, and why: the channel's session
 * does not work (as the watchdog last saw it), or WhatsApp restricts messages to new contacts and
 * the conversation is with one. Null: it goes. A channel the watchdog never saw is taken as working.
 * Read in the claim's transaction; nothing is locked.
 */
export async function holdOf(
  tx: Tx,
  channel: Channel,
  conversationId: string,
  now: Date,
): Promise<HoldReason | null> {
  // The number of the conversation (stage 10, part 54): each number has its own watch.
  const [row] = await tx
    .select({
      session: channelWatch.session,
      restriction: channelWatch.restriction,
      restrictedUntil: channelWatch.restrictedUntil,
    })
    .from(channelWatch)
    .where(
      and(
        eq(channelWatch.channel, channel),
        sql`${channelWatch.account} = (select c.account from ${conversations} c where c.id = ${conversationId}::uuid)`,
      ),
    );
  if (row === undefined) return null;
  if (row.session !== 'WORKING') return 'session';
  if (!isRestricted(row, now)) return null;
  const { rows } = await tx.execute<{ fresh: boolean }>(
    sql`select ${isNewContact(conversationId)} as fresh`,
  );
  return rows[0]?.fresh === true ? 'restriction' : null;
}

/**
 * A send ran into a restriction of WhatsApp: it is in force for an hour at least
 * (RESTRICTION_AFTER_SEND), longer when the watchdog reads a later end. A restriction of the same
 * kind or the other keeps the end already known when it is later.
 */
export async function restrictChannel(
  db: Db,
  channel: Channel,
  restriction: ChannelRestriction,
  account: AccountId = 1,
): Promise<void> {
  await withoutCustomerData('record a restriction of a channel', () =>
    db
      .insert(channelWatch)
      .values({
        channel,
        account,
        session: 'WORKING',
        sessionSince: sql`now()`,
        restriction,
        // WhatsApp refused a send: held for an hour at least, whatever /timelock and /capping say
        // meanwhile (they are informational) — a 463/475 is never retried blindly.
        restrictedUntil: sql`now() + interval '1 hour'`,
        checkedAt: sql`now()`,
      })
      .onConflictDoUpdate({
        target: [channelWatch.channel, channelWatch.account],
        set: {
          restriction,
          restrictedUntil: sql`greatest(case when ${channelWatch.restrictedUntil} > now() then ${channelWatch.restrictedUntil} end, now() + interval '1 hour')`,
        },
      }),
  );
}

/**
 * What the watchdog knows of each channel (`channel_watch`, stage 3 part 5) and the messages held
 * for it. The watchdog records what it saw; message.send records a restriction a send ran into
 * (restrictChannel); the reconcile records how far it read; the alerts of the admin panel read it. Errors of the
 * database say nothing of the customers (withoutCustomerData).
 */
@Injectable()
export class ChannelWatch {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly queue: QueueService,
  ) {}

  /** What the watchdog last saw of a number of the channel; undefined before its first run. */
  async read(channel: Channel, account: AccountId = 1): Promise<ChannelWatchRow | undefined> {
    const [row] = await withoutCustomerData('read the watch of a channel', () =>
      this.db
        .select()
        .from(channelWatch)
        .where(and(eq(channelWatch.channel, channel), eq(channelWatch.account, account))),
    );
    return row;
  }

  /**
   * Records what the watchdog saw at `now`: the session (its time kept while it stays the same), a
   * restriction, a restart made now. Gives the row as written.
   */
  async record(
    channel: Channel,
    state: WatchedState,
    now: Date,
    account: AccountId = 1,
  ): Promise<ChannelWatchRow> {
    return withoutCustomerData('record the watch of a channel', () =>
      this.db.transaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(channelWatch)
          .where(and(eq(channelWatch.channel, channel), eq(channelWatch.account, account)))
          .for('update');
        // A restriction recorded meanwhile (a send ran into 463/475 while WAHA was asked) whose end
        // is still ahead is not lifted by a reading that says none.
        const aheadEnd =
          before?.restrictedUntil != null && before.restrictedUntil.getTime() > now.getTime()
            ? before.restrictedUntil
            : null;
        const kept = state.restriction === null && aheadEnd !== null && before !== undefined;
        // A reading never shortens an end still ahead (a send's, or one recorded earlier).
        const later =
          state.restrictedUntil !== null &&
          (aheadEnd === null || state.restrictedUntil.getTime() >= aheadEnd.getTime())
            ? state.restrictedUntil
            : aheadEnd;
        // A session that works again clears the count of restarts in a row, unless the last restart
        // was for send failures or silence: those are made while it works, and are cleared only by
        // what they were for (state.recovered) — otherwise RESTARTS_MAX would not bound them.
        const reset =
          state.session === 'WORKING' &&
          state.restart === undefined &&
          (before?.restartReason === undefined ||
            before.restartReason === null ||
            before.restartReason === 'session' ||
            state.recovered === true);
        // A restart for the session's sake within a row that began for send failures or silence
        // keeps that reason: the row is cleared only by what it began for, not by the session
        // working again after it fell meanwhile (part 5 «Итоги», part 7) — otherwise every fall
        // would start RESTARTS_MAX anew while the sends still fail. The alert names that reason.
        const unfinished =
          before !== undefined &&
          (before.restartReason === 'send_failures' || before.restartReason === 'silence') &&
          before.restartsInRow > 0 &&
          before.restartedAt !== null &&
          now.getTime() - before.restartedAt.getTime() < RESTART_ROW_MS;
        // A fall of the session long after such a row's last restart begins a row of its own.
        const ownRow =
          state.restart === 'session' &&
          !unfinished &&
          (before?.restartReason === 'send_failures' || before?.restartReason === 'silence');
        const values = {
          session: state.session,
          sessionSince:
            before !== undefined && before.session === state.session ? before.sessionSince : now,
          restriction: kept ? before.restriction : state.restriction,
          restrictedUntil: kept
            ? before.restrictedUntil
            : state.restriction === null
              ? null
              : later,
          restartedAt: state.restart === undefined ? (before?.restartedAt ?? null) : now,
          restartReason:
            state.restart === undefined || (state.restart === 'session' && unfinished)
              ? (before?.restartReason ?? null)
              : state.restart,
          restartsInRow: reset
            ? 0
            : ownRow
              ? 1
              : (before?.restartsInRow ?? 0) + (state.restart === undefined ? 0 : 1),
          checkedAt: now,
        };
        await tx
          .insert(channelWatch)
          .values({ channel, account, ...values })
          .onConflictDoUpdate({
            target: [channelWatch.channel, channelWatch.account],
            set: values,
          });
        return { channel, account, ...values, reconciledAt: before?.reconciledAt ?? null };
      }),
    );
  }

  /** The reconcile read everything up to `at`. */
  async markReconciled(channel: Channel, at: Date, account: AccountId = 1): Promise<void> {
    await withoutCustomerData('record the reconcile of a channel', () =>
      this.db
        .update(channelWatch)
        .set({ reconciledAt: at })
        .where(and(eq(channelWatch.channel, channel), eq(channelWatch.account, account))),
    );
  }

  /**
   * Gives the held messages of the channel back to message.send (spec, section 11: the queue is
   * sent once the session works again): a job each, in the transaction that clears their mark.
   * `exceptNewContacts`: WhatsApp still restricts messages to new contacts — theirs stay held.
   * Returns how many were given back.
   */
  async releaseHeld(
    channel: Channel,
    exceptNewContacts: boolean,
    maxReplyAgeMinutes?: number,
    account: AccountId = 1,
  ): Promise<number> {
    return withoutCustomerData('release the held messages', () =>
      this.db.transaction(async (tx) => {
        if (maxReplyAgeMinutes !== undefined) {
          await this.#cancelStale(tx, channel, account, maxReplyAgeMinutes);
        }
        const released = await tx
          .update(messages)
          .set({ heldAt: null, typingUntil: null, sendingUntil: null })
          .where(
            and(
              isNotNull(messages.heldAt),
              eq(messages.channel, channel),
              eq(messages.account, account),
              eq(messages.status, 'queued'),
              exceptNewContacts ? sql`not ${isNewContact(messages.conversationId)}` : undefined,
            ),
          )
          .returning({ id: messages.id });
        // In the order they were written: the update gives its rows in no order.
        const ordered = await tx
          .select({ id: messages.id })
          .from(messages)
          .where(
            inArray(
              messages.id,
              released.map((m) => m.id),
            ),
          )
          .orderBy(messages.occurredAt, messages.id);
        for (const message of ordered) {
          await this.queue.enqueue(messageSendQueue, { messageId: message.id }, { tx });
        }
        return released.length;
      }),
    );
  }

  /**
   * The AI's replies held longer than `minutes` (`whatsapp.maxReplyAgeMinutes`) do not go when the
   * channel is back (stage 3, part 5 «Переносы»; stage 4, part 4): an answer that late would come
   * out of the blue. They are cancelled, and their conversations wait for a manager
   * (`late_message`). A manager's reply goes whatever its age: the manager wrote it. The rows of the
   * conversations are locked first, in one order, then the messages': the order of every writer of
   * both.
   */
  async #cancelStale(tx: Tx, channel: Channel, account: AccountId, minutes: number): Promise<void> {
    const stale = await tx
      .select({ id: messages.id, conversationId: messages.conversationId })
      .from(messages)
      .where(
        and(
          isNotNull(messages.heldAt),
          eq(messages.channel, channel),
          eq(messages.account, account),
          eq(messages.status, 'queued'),
          eq(messages.author, 'ai'),
          sql`${messages.createdAt} < now() - ${minutes}::int * interval '1 minute'`,
        ),
      );
    if (stale.length === 0) return;
    const conversationIds = [...new Set(stale.map((row) => row.conversationId))].sort();
    await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(inArray(conversations.id, conversationIds))
      .orderBy(conversations.id)
      .for('update');
    await tx
      .update(messages)
      .set({ status: 'cancelled', heldAt: null })
      .where(
        and(
          inArray(
            messages.id,
            stale.map((row) => row.id),
          ),
          eq(messages.status, 'queued'),
        ),
      );
    await tx
      .update(conversations)
      .set({ attention: 'late_message', attentionAt: sql`now()` })
      .where(and(inArray(conversations.id, conversationIds), isNull(conversations.attention)));
  }

  /** How many messages of a number of the channel are held now. */
  async heldCount(channel: Channel, account: AccountId = 1): Promise<number> {
    const [row] = await withoutCustomerData('count the held messages', () =>
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            isNotNull(messages.heldAt),
            eq(messages.channel, channel),
            eq(messages.account, account),
            eq(messages.status, 'queued'),
          ),
        ),
    );
    return row?.count ?? 0;
  }
}
