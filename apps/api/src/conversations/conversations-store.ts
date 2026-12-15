import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { changeOf, markText, recordChanges } from '../customers/customer-changes.js';
import { announce } from '../db/change-notifications.js';
import { createDb, type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  type AccountId,
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  customers,
  messages,
  type MessageType,
} from '../db/schema.js';
import { AiTurnSchedule, type TurnPace } from './ai-turn-schedule.js';
import { ContactPolicy, type ContactIdentity } from './contact-policy.js';
import {
  cancelHandoffReplies,
  cancelQueuedAiReplies,
  cancelStaleAiReplies,
  handToManagers,
  modeBefore,
} from './conversation-modes.js';
import { withoutCustomerData } from './data-error.js';
import { inboundAiOff } from './channel-ai.js';
import { lockIdentities } from './identity-locks.js';
import { addModeNote } from './system-notes.js';

/** A file of an incoming message, as the channel describes it before `media.fetch` copies it. */
export interface InboundAttachment {
  mimeType?: string;
  fileName?: string;
  /** Bytes. */
  size?: number;
  /** Seconds. */
  duration?: number;
}

/** A message a customer wrote, as a channel read it from its event. */
export interface InboundMessage {
  channel: Channel;
  /**
   * The number of the agency it came to (WhatsApp, stage 10, part 54): its conversation is that
   * number's; unset — the first.
   */
  account?: AccountId;
  /** How the channel names the sender; at least one. The first one known finds the customer. */
  identities: readonly ContactIdentity[];
  /** The name the channel shows (WhatsApp: the push name); kept only while the customer has none. */
  name?: string;
  /**
   * The contact existed in the channel before the number was connected (part 3): a conversation
   * started by this message is a manager's (`human`), not the AI's. Ignored for a conversation that
   * exists.
   */
  preexisting?: boolean;
  /** The channel's id of the message: a repeated delivery is recognised by it. */
  externalId: string;
  type: MessageType;
  /** The text, or the caption of a file; null for none. */
  text: string | null;
  /** When the customer wrote it, by the channel's clock. */
  occurredAt: Date;
  attachments?: readonly InboundAttachment[];
  /**
   * The channel's id of the message this one quotes (stage 3, live fixes): linked when that one is
   * stored, in the same conversation; otherwise the message is stored without the link.
   */
  replyTo?: string;
  /**
   * The message came too late for the AI to answer it (older than `whatsapp.maxReplyAgeMinutes`
   * when it is stored: the reconcile found it after an outage). A conversation the AI answers is
   * marked for a manager (`attention`) and no turn is set; the customer's next message in time
   * sets one, which answers both (stage 10, part 85: MARKS_THE_CUSTOMER_LIFTS), unless a manager
   * answered or took the conversation meanwhile.
   */
  late?: boolean;
}

/**
 * A message a manager wrote from the phone (WhatsApp: `fromMe` with `source: app`), as the channel
 * read it: it is already sent. The identities name the customer it was written to.
 */
export type PhoneMessage = Omit<InboundMessage, 'name' | 'preexisting' | 'late'> & {
  /**
   * How far WhatsApp had brought it when the channel read it (stage 4, part 7): `delivered` or
   * `read`; none — `sent`. A receipt that came before the message was stored changed nothing, so
   * the message starts with what the channel says of it.
   */
  status?: 'delivered' | 'read';
};

export type InboundOutcome =
  /** The allow-list does not have the contact: nothing was written. */
  | { outcome: 'refused' }
  /** `created` — stored now; `duplicate` — stored before, nothing changed. */
  | {
      outcome: 'created' | 'duplicate';
      customerId: string;
      conversationId: string;
      messageId: string;
      /**
       * Other customers the message's identities name (the number one customer's, the LID
       * another's): the first known decided, the rest are only reported — a manager merges them.
       */
      otherCustomers?: string[];
    };

/**
 * Customers, their conversations and their messages: the only way the channels write them (spec,
 * section 3, module `conversations`). Every write is one short transaction without calls outside
 * the database; every one is safe to repeat (a job retried, an event delivered twice).
 *
 * A contact the allow-list does not have (ContactPolicy) is refused before anything is written:
 * the channel's own check where the event comes in (parts 2–3) is the first line, this the last.
 *
 * The customer's new message sets when the AI's turn is due and queues it, in the transaction that
 * stores it (AiTurnSchedule, stage 4 part 4): a store built without the schedule (the tests of
 * stage 3) starts no turn.
 */
@Injectable()
export class ConversationsStore {
  readonly #db: Db;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly policy: ContactPolicy,
    @Optional() private readonly turns?: AiTurnSchedule,
  ) {
    this.#db = createDb(pool);
  }

  /**
   * Stores a message a customer wrote: finds or creates the customer by any of the identities (and
   * adds the ones that are new), finds or creates the conversation with them in the channel — in
   * `ai` mode, or `human` for a preexisting contact — and adds the message with its files, once.
   * A new message opens a closed conversation, moves its times forward (never back: events come
   * in any order) and adds one to its unread count. A late message (`late`) marks a conversation
   * the AI answers for a manager; any other new one of a conversation of the AI sets when its turn
   * is due (AiTurnSchedule).
   */
  async recordInbound(message: InboundMessage): Promise<InboundOutcome> {
    return this.#record(message, 'customer');
  }

  /**
   * Stores a message a manager wrote from the phone (spec, section 8): already sent, by a manager.
   * The manager answers from now on: the conversation goes to `human` — a conversation the phone
   * starts is a manager's from the outset — and the AI's replies not sent yet are cancelled (spec,
   * section 11). The customer's unread count and time stay as they are. A message older than the
   * conversation's last change of mode (`mode_changed_at`: a manager gave it back to the AI after
   * it; the reconcile brings old messages) is stored and changes neither the mode nor the replies.
   * Taking the conversation from the AI writes a note of the system at the message's time, right
   * after it (stage 4, part 3).
   */
  async recordFromPhone(message: PhoneMessage): Promise<InboundOutcome> {
    return this.#record(message, 'phone');
  }

  async #record(
    message: InboundMessage | PhoneMessage,
    from: 'customer' | 'phone',
  ): Promise<InboundOutcome> {
    if (message.identities.length === 0) throw new Error('a message needs an identity');
    if (!(await this.policy.admits(message.channel, message.identities))) {
      return { outcome: 'refused' };
    }
    // A repeat — the channel's retry, the echo of our own message, the reconcile finding what the
    // webhook brought — is told without a lock: the transaction below locks the identities and the
    // conversation, which a repeat need not wait for. It stays the fallback for a race.
    const stored = await this.#stored(message);
    if (stored !== undefined) return stored;
    // Read before the transaction (the settings' cache): the pace of the AI's answer, or null.
    const late = 'late' in message && message.late === true;
    const pace: TurnPace | null =
      from === 'customer' && !late && this.turns !== undefined ? await this.turns.pace() : null;
    // The list of the regular customers (stage 10, part 20): read before the transaction too.
    const regular = await this.policy.regular(message.channel, message.identities);
    return withoutCustomerData('store a message', () =>
      withTransaction(this.pool, async (tx) => {
        const { customerId, otherCustomers } = await this.#customerOf(tx, message, from);
        const { aiOff, notCustomer } = await this.#aiOff(
          tx,
          customerId,
          regular || (await this.#knownRegular(tx, message.channel, customerId)),
        );
        // «AI отвечает на этом номере» (stage 10, part 54) or «AI отвечает в Instagram» (part 85)
        // off in «Каналы»: the same as for the customer, for the conversations of that number, or
        // of Instagram, alone.
        const channelOff = await inboundAiOff(tx, message.channel, message.account ?? 1);
        const { id: conversation, created } = await this.#conversationOf(
          tx,
          message,
          customerId,
          from,
          aiOff || notCustomer || channelOff !== null,
        );
        // The AI does not answer the customer (stage 10, part 20), nor a contact marked «Не клиент»
        // (part 106): a conversation of the AI goes to the managers — marked by the list now, or
        // meanwhile; no turn is set below.
        if (aiOff || notCustomer || channelOff !== null) {
          if (await handToManagers(tx, conversation, null)) {
            await addModeNote(
              tx,
              conversation,
              notCustomer
                ? { reason: 'not_customer', managerId: null }
                : aiOff
                  ? { reason: 'ai_off', managerId: null }
                  : { reason: channelOff! },
            );
          } else if (!aiOff && !notCustomer && created && from === 'customer') {
            // A conversation the customer begins while the AI is off in the channel is the
            // managers' from the outset: the note says why the AI is silent (part 85).
            await addModeNote(tx, conversation, { reason: channelOff! });
          }
        }
        const replyToId =
          message.replyTo === undefined
            ? null
            : await this.#messageOf(tx, conversation, message.channel, message.replyTo);
        const [inserted] = await tx
          .insert(messages)
          .values({
            conversationId: conversation,
            channel: message.channel,
            direction: from === 'customer' ? 'in' : 'out',
            author: from === 'customer' ? 'customer' : 'manager',
            type: message.type,
            text: message.text,
            externalId: message.externalId,
            status:
              from === 'customer'
                ? 'received'
                : (('status' in message ? message.status : undefined) ?? 'sent'),
            occurredAt: message.occurredAt,
            replyToId,
          })
          .onConflictDoNothing({
            target: [messages.channel, messages.account, messages.externalId],
          })
          .returning({ id: messages.id });
        if (inserted === undefined) {
          const [existing] = await tx
            .select({ id: messages.id, conversationId: messages.conversationId })
            .from(messages)
            .where(
              and(
                eq(messages.channel, message.channel),
                eq(messages.account, message.account ?? 1),
                eq(messages.externalId, message.externalId),
              ),
            );
          return {
            outcome: 'duplicate',
            customerId,
            conversationId: existing!.conversationId,
            messageId: existing!.id,
            ...(otherCustomers.length > 0 ? { otherCustomers } : {}),
          };
        }
        const files = message.attachments ?? [];
        if (files.length > 0) {
          await tx.insert(attachments).values(
            files.map((file, position) => ({
              messageId: inserted.id,
              position,
              mimeType: file.mimeType,
              fileName: file.fileName,
              size: file.size,
              duration: file.duration,
            })),
          );
        }
        const latest = sql`greatest(${conversations.lastMessageAt}, ${message.occurredAt})`;
        if (from === 'customer') {
          await tx
            .update(conversations)
            .set({
              status: 'open',
              lastMessageAt: latest,
              lastCustomerMessageAt: sql`greatest(${conversations.lastCustomerMessageAt}, ${message.occurredAt})`,
              unreadCount: sql`${conversations.unreadCount} + 1`,
            })
            .where(eq(conversations.id, conversation));
          if (late) {
            await tx
              .update(conversations)
              .set({ attention: 'late_message', attentionAt: sql`now()` })
              .where(
                and(
                  eq(conversations.id, conversation),
                  eq(conversations.mode, 'ai'),
                  isNull(conversations.attention),
                ),
              );
          }
          if (pace !== null && this.turns !== undefined) {
            // A fragment («C») waits longer for the rest (stage 10, part 34c).
            const due = await this.turns.schedule(
              tx,
              conversation,
              pace,
              message.type === 'text' ? message.text : null,
            );
            // The AI's replies that wait for the limit of the contact's hour are stale now: the
            // turn that comes answers once, all of it (stage 10, part 36).
            if (due !== null) await cancelStaleAiReplies(tx, conversation);
          }
        } else {
          // The manager's decision of this moment, unless the mode changed after it.
          const handed = await tx
            .update(conversations)
            .set({
              status: 'open',
              mode: 'human',
              modeChangedAt: message.occurredAt,
              lastMessageAt: latest,
              // An answer, as one from the panel: the mark for a manager goes (stage 10, part 103).
              attention: null,
              attentionAt: null,
            })
            .where(
              and(
                eq(conversations.id, conversation),
                sql`(${conversations.modeChangedAt} is null or ${conversations.modeChangedAt} < ${message.occurredAt})`,
              ),
            )
            .returning({ before: modeBefore });
          if (handed[0] !== undefined) {
            if (handed[0].before === 'ai') {
              await addModeNote(tx, conversation, { reason: 'phone' }, message.occurredAt);
            }
            await cancelQueuedAiReplies(tx, conversation);
          } else {
            await tx
              .update(conversations)
              .set({ lastMessageAt: latest })
              .where(eq(conversations.id, conversation));
            // The AI's last reply before a manager does not go after a manager's message.
            await cancelHandoffReplies(tx, conversation);
          }
        }
        return {
          outcome: 'created',
          customerId,
          conversationId: conversation,
          messageId: inserted.id,
          ...(otherCustomers.length > 0 ? { otherCustomers } : {}),
        };
      }),
    );
  }

  /**
   * The message as stored before, with its conversation and customer; undefined when it is new.
   * A repeat found here adds no identity and reports no other customer: the first event of the
   * message did.
   */
  async #stored(message: InboundMessage | PhoneMessage): Promise<InboundOutcome | undefined> {
    const [row] = await withoutCustomerData('find a message', () =>
      this.#db
        .select({
          messageId: messages.id,
          conversationId: messages.conversationId,
          customerId: conversations.customerId,
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(
          and(
            eq(messages.channel, message.channel),
            eq(messages.account, message.account ?? 1),
            eq(messages.externalId, message.externalId),
          ),
        ),
    );
    return row === undefined ? undefined : { outcome: 'duplicate', ...row };
  }

  /**
   * The customer one of the identities names, or a new one. The identities are locked first (a
   * transaction-level advisory lock on each, in one order), so two first messages of a new contact
   * arriving at once make one customer, not two.
   */
  async #customerOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
    from: 'customer' | 'phone',
  ): Promise<{ customerId: string; otherCustomers: string[] }> {
    // The same locks as the erasure of a customer (stage 6, part 4): lockIdentities.
    await lockIdentities(
      tx,
      message.identities.map((identity) => ({ channel: message.channel, ...identity })),
    );
    const known = await tx
      .select({
        customerId: customerIdentities.customerId,
        kind: customerIdentities.kind,
        externalId: customerIdentities.externalId,
      })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.channel, message.channel),
          inArray(
            customerIdentities.externalId,
            message.identities.map((identity) => identity.externalId),
          ),
        ),
      );
    const match = (identity: ContactIdentity) =>
      known.find((row) => row.kind === identity.kind && row.externalId === identity.externalId);
    const phone = message.identities.find((identity) => identity.kind === 'phone')?.externalId;
    const name = 'name' in message ? message.name : undefined;
    // The first identity of the message that is known decides: the channel names its best first.
    const found = message.identities.map(match).find((row) => row !== undefined);
    let customerId: string;
    if (found === undefined) {
      const [created] = await tx
        .insert(customers)
        .values({ phone: phone ?? null, name: name ?? null })
        .returning({ id: customers.id });
      customerId = created!.id;
    } else {
      customerId = found.customerId;
      // A customer in the archive who writes again is back in the list (stage 10, part 46); a
      // message of a manager from the phone leaves them there (stage 10, part 103).
      const [back] =
        from === 'customer'
          ? await tx
              .update(customers)
              .set({ archivedAt: null, updatedAt: sql`now()` })
              .where(and(eq(customers.id, customerId), isNotNull(customers.archivedAt)))
              .returning({ id: customers.id })
          : [];
      if (back !== undefined) {
        await recordChanges(
          tx,
          customerId,
          null,
          changeOf('archived', markText(true), markText(false)),
        );
        await announce(tx, { type: 'customer.updated', customerId });
      }
      // What the customer did not have yet: a number, a name. Written only when there is one to
      // add; the condition is built here, so the statement never reaches another customer's row.
      const fill = [
        ...(phone === undefined ? [] : [isNull(customers.phone)]),
        ...(name === undefined ? [] : [isNull(customers.name)]),
      ];
      if (fill.length > 0) {
        await tx
          .update(customers)
          .set({
            phone: sql`coalesce(${customers.phone}, ${phone ?? null})`,
            name: sql`coalesce(${customers.name}, ${name ?? null})`,
          })
          .where(and(eq(customers.id, customerId), or(...fill)));
      }
    }
    const missing = message.identities.filter((identity) => match(identity) === undefined);
    if (missing.length > 0) {
      await tx
        .insert(customerIdentities)
        .values(
          missing.map((identity) => ({
            customerId,
            channel: message.channel,
            kind: identity.kind,
            externalId: identity.externalId,
          })),
        )
        .onConflictDoNothing();
    }
    const otherCustomers = [
      ...new Set(
        message.identities
          .map(match)
          .filter((row) => row !== undefined && row.customerId !== customerId)
          .map((row) => row!.customerId),
      ),
    ];
    return { customerId, otherCustomers };
  }

  /**
   * Whether a number the customer is already known by (`customers.phone`, the identities of the
   * kind `phone`) is in the list of the regular customers: a message that came with a LID alone
   * names no number itself.
   */
  async #knownRegular(tx: Tx, channel: Channel, customerId: string): Promise<boolean> {
    if (channel !== 'whatsapp') return false;
    const known: ContactIdentity[] = (
      await tx
        .select({ externalId: customerIdentities.externalId })
        .from(customerIdentities)
        .where(
          and(eq(customerIdentities.customerId, customerId), eq(customerIdentities.kind, 'phone')),
        )
    ).map((row) => ({ kind: 'phone', externalId: row.externalId }));
    const [customer] = await tx
      .select({ phone: customers.phone })
      .from(customers)
      .where(eq(customers.id, customerId));
    if (customer?.phone != null) known.push({ kind: 'phone', externalId: customer.phone });
    return known.length > 0 && (await this.policy.regular(channel, known, tx));
  }

  /**
   * Whether the AI does not answer the customer (`customers.ai_off`, stage 10, part 20), and
   * whether the customer is marked «Не клиент» (part 106). A number of `whatsapp.regularNumbers`
   * (`listed`) marks the customer first — at the first message, or at the next one after the
   * number was added; the mark a manager cleared comes back so while the number stays listed.
   */
  async #aiOff(
    tx: Tx,
    customerId: string,
    listed: boolean,
  ): Promise<{ aiOff: boolean; notCustomer: boolean }> {
    if (listed) {
      await tx
        .update(customers)
        .set({ aiOff: true, updatedAt: sql`now()` })
        .where(and(eq(customers.id, customerId), eq(customers.aiOff, false)));
    }
    const [row] = await tx
      .select({ aiOff: customers.aiOff, notCustomer: customers.notCustomer })
      .from(customers)
      .where(eq(customers.id, customerId));
    return {
      aiOff: row?.aiOff === true,
      notCustomer: row !== undefined && row.notCustomer !== null,
    };
  }

  /**
   * The conversation with the customer in the channel, or a new one — the AI's, unless the contact
   * is preexisting, the AI does not answer the customer (`aiOff`, stage 10, part 20; or in the
   * channel, part 54 and part 85) or a manager starts it from the phone; locked until the commit.
   * `created` — made now.
   */
  async #conversationOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
    customerId: string,
    from: 'customer' | 'phone',
    aiOff: boolean,
  ): Promise<{ id: string; created: boolean }> {
    const preexisting = 'preexisting' in message && message.preexisting === true;
    const made = await tx
      .insert(conversations)
      .values({
        customerId,
        channel: message.channel,
        account: message.account ?? 1,
        mode: preexisting || aiOff || from === 'phone' ? 'human' : 'ai',
        preexisting,
      })
      .onConflictDoNothing({
        target: [conversations.customerId, conversations.channel, conversations.account],
      })
      .returning({ id: conversations.id });
    const [row] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.customerId, customerId),
          eq(conversations.channel, message.channel),
          eq(conversations.account, message.account ?? 1),
        ),
      )
      .for('update');
    return { id: row!.id, created: made.length > 0 };
  }

  /** Our id of the message of the conversation the channel names so; null when none is stored. */
  async #messageOf(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    externalId: string,
  ): Promise<string | null> {
    const [row] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.channel, channel),
          eq(messages.externalId, externalId),
          eq(messages.conversationId, conversationId),
        ),
      );
    return row?.id ?? null;
  }
}
