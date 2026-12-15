import { HOTEL_PHOTOS_TO_SEND } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type pg from 'pg';
import { channelAiOff } from '../conversations/channel-ai.js';
import { ContactPolicy } from '../conversations/contact-policy.js';
import { claimCustomerOfConversation } from '../customers/customer-holder.js';
import {
  cancelQueuedAiReplies,
  modeBefore,
  modeChangedAtFor,
} from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { filesForChannel, type ReplyFile } from '../conversations/reply-files.js';
import type { ReplyList } from '../conversations/reply-list.js';
import { photoCaption, type ReplyPhotos } from '../conversations/reply-photos.js';
import { type AiHandoff, addModeNote } from '../conversations/system-notes.js';
import { announce } from '../db/change-notifications.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  customers,
  messages,
} from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { messageSendQueue } from '../queue/queues.js';
import { SettingsService } from '../settings/settings.service.js';

/**
 * A reply to put in the queue: the AI's (stage 4) or a manager's from the panel (part 6). An AI
 * reply with `handoff` is its last before the conversation goes to a manager (stage 4, part 3).
 */
export type OutgoingReply =
  | {
      conversationId: string;
      author: 'ai';
      text: string;
      handoff?: AiHandoff;
      /** The photos of a hotel to send after the reply (stage 6, part 5c). */
      photos?: ReplyPhotos;
      /** The list of the offers to send before the reply (part 5g; stage 10, part 55). */
      list?: ReplyList;
      /** The files to send after the reply (stage 10, part 99: the PDF of a program). */
      files?: ReplyFile[];
    }
  | {
      conversationId: string;
      author: 'manager';
      managerId: string;
      text: string;
      /** Our id of the message of the conversation it quotes (stage 3, live fixes). */
      replyToId?: string;
    };

/**
 * What became of a reply: `queued` — the message and its `message.send` job are stored;
 * `missing` — no such conversation; `refused` — its contact is not on the allow-list; `not-ai` — an
 * AI reply to a conversation a manager answers; `late` — an AI reply to a conversation marked for a
 * manager (a message of the customer came too late for the AI: spec, section 8 «Сверка»);
 * `disabled` — an AI reply (not its handoff) while the AI is switched off (`ai.enabled`, read from
 * the database, not the cache: the switch is an emergency stop), or switched off in the channel of
 * the conversation (stage 10, part 85: «AI отвечает на этом номере», «AI отвечает в Instagram»);
 * `closed` — an AI reply to a closed conversation (stage 4, part 4); `superseded` — an AI reply to
 * a message that is no longer the customer's latest (the customer wrote while the turn ran: spec,
 * section 7); `no-target` — the message it quotes is not of the conversation, or WhatsApp does not
 * have it (not gone out: no id to quote it by). Nothing is written but for `queued`.
 */
export type QueueOutcome =
  | { outcome: 'queued'; messageId: string }
  | {
      outcome:
        | 'missing'
        | 'refused'
        | 'not-ai'
        | 'late'
        | 'closed'
        | 'disabled'
        | 'superseded'
        | 'no-target';
    };

/** What else is written with the reply. */
export interface QueueOptions {
  /**
   * Runs in the transaction that queues the reply, once it is stored: what the caller writes with
   * it commits with it or not at all (part 4: the AI's pass ends with its reply). Its failure
   * fails the whole.
   */
  inTransaction?: (tx: Tx, messageId: string) => Promise<void>;
  /**
   * An AI reply: the customer's message it answers — the latest the turn read. Another one, later,
   * stored meanwhile makes the reply `superseded` (spec, section 7: the turn starts over with all the
   * messages). Read as the turn reads them: the messages the customer deleted do not count.
   */
  answers?: string;
  /**
   * An AI reply: when its turn began to show the customer "typing…" (stage 4, part 4). Its job of
   * message.send carries it: the first claim types only what is left of the typing time.
   */
  typingSince?: Date;
}

/** The statuses of a message WhatsApp has, so a reply may quote it. */
const QUOTABLE = ['received', 'sent', 'delivered', 'read'] as const;

/**
 * Puts outgoing messages in the queue (spec, section 8 «Общее»: `queued` → `message.send` → the
 * channel → `sent`): the message and its job in one short transaction, under the lock of the
 * conversation's row. Only to a contact the allow-list has, and only as an answer — the system
 * never writes first (spec, section 8): a conversation exists only once the customer wrote.
 *
 * A manager's reply hands the conversation to the manager — to the one who wrote, unless another
 * holds it — and cancels the AI's replies not sent yet (spec, section 11); an AI reply to a
 * conversation in `human` is refused. The AI's last reply (`handoff`: a lead, `handoff_to_human`,
 * a turn failed twice) hands the conversation to a manager in the same transaction: the reply is
 * queued marked `handoff_final` — message.send sends it although the mode is `human` now, while a
 * manager's reply or «взять» still cancel it — the mode goes to `human`, the note of the system is
 * written and the managers are told (`conversation.handoff`). The allow-list is read through the
 * transaction (stage 3, part 6): not through a second connection of the pool while this one is
 * held.
 */
@Injectable()
export class OutgoingMessages {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly policy: ContactPolicy,
    private readonly queue: QueueService,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'current'>,
  ) {}

  /**
   * Whether the AI does not answer the customer: «AI не отвечает этому клиенту» (stage 10, part
   * 20), or the contact is marked «Не клиент» (part 106).
   */
  async #aiOff(tx: Tx, customerId: string): Promise<boolean> {
    const [row] = await tx
      .select({ aiOff: customers.aiOff, notCustomer: customers.notCustomer })
      .from(customers)
      .where(eq(customers.id, customerId));
    return row !== undefined && (row.aiOff || row.notCustomer !== null);
  }

  async queueReply(reply: OutgoingReply, options: QueueOptions = {}): Promise<QueueOutcome> {
    return withoutCustomerData('queue a message', () =>
      withTransaction(this.pool, async (tx) => {
        const [conversation] = await tx
          .select({
            channel: conversations.channel,
            customerId: conversations.customerId,
            mode: conversations.mode,
            status: conversations.status,
            attention: conversations.attention,
          })
          .from(conversations)
          .where(eq(conversations.id, reply.conversationId))
          .for('update');
        if (conversation === undefined) return { outcome: 'missing' };
        const identities = await tx
          .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
          .from(customerIdentities)
          .where(
            and(
              eq(customerIdentities.customerId, conversation.customerId),
              eq(customerIdentities.channel, conversation.channel),
            ),
          );
        if (!(await this.policy.admits(conversation.channel, identities, tx))) {
          return { outcome: 'refused' };
        }
        if (reply.author === 'ai' && conversation.mode === 'human') return { outcome: 'not-ai' };
        // The AI does not answer this customer (stage 10, part 20): the mark may be set while the
        // conversation is still the AI's (the second step of setting it failed). Its farewell goes.
        if (
          reply.author === 'ai' &&
          reply.handoff === undefined &&
          (await this.#aiOff(tx, conversation.customerId))
        ) {
          return { outcome: 'not-ai' };
        }
        if (reply.author === 'ai' && conversation.attention !== null) return { outcome: 'late' };
        if (reply.author === 'ai' && conversation.status === 'closed') return { outcome: 'closed' };
        // The AI was switched off while the turn ran: its reply does not go (its handoff does).
        if (
          reply.author === 'ai' &&
          reply.handoff === undefined &&
          !(await this.settings.current('ai.enabled', tx))
        ) {
          return { outcome: 'disabled' };
        }
        // Switched off in the channel of the conversation while the turn ran (stage 10, part 85):
        // as the AI switched off — its handoff goes.
        if (
          reply.author === 'ai' &&
          reply.handoff === undefined &&
          (await channelAiOff(tx, reply.conversationId)) !== null
        ) {
          return { outcome: 'disabled' };
        }
        if (
          reply.author === 'ai' &&
          options.answers !== undefined &&
          (await this.#latestOfCustomer(tx, reply.conversationId)) !== options.answers
        ) {
          return { outcome: 'superseded' };
        }
        const replyToId = reply.author === 'manager' ? reply.replyToId : undefined;
        if (
          replyToId !== undefined &&
          !(await this.#quotable(tx, reply.conversationId, replyToId))
        ) {
          return { outcome: 'no-target' };
        }
        if (reply.author === 'manager') {
          await this.#handToManager(tx, reply.conversationId, reply.managerId);
        }
        // The list goes first, the reply's text after it (stage 10, part 55): its messages are
        // written before the reply's, then tied to it.
        const listIds =
          reply.author !== 'ai' || reply.list === undefined
            ? []
            : await this.#queueList(
                tx,
                reply.conversationId,
                conversation.channel,
                reply.list,
                reply.handoff !== undefined,
                options.typingSince,
              );
        const [message] = await tx
          .insert(messages)
          .values({
            conversationId: reply.conversationId,
            channel: conversation.channel,
            direction: 'out',
            author: reply.author,
            managerId: reply.author === 'manager' ? reply.managerId : null,
            type: 'text',
            text: reply.text,
            status: 'queued',
            occurredAt: sql`now()`,
            replyToId: replyToId ?? null,
            handoffFinal: reply.author === 'ai' && reply.handoff !== undefined,
          })
          .returning({ id: messages.id });
        await this.queue.enqueue(
          messageSendQueue,
          {
            messageId: message!.id,
            // After a list: the short pause of a list, no "typing…" (stage 10, part 55).
            ...(listIds.length > 0
              ? { listPart: true }
              : options.typingSince === undefined
                ? {}
                : { typingSince: options.typingSince.toISOString() }),
          },
          { tx },
        );
        if (listIds.length > 0) {
          await tx
            .update(messages)
            .set({ partOf: message!.id })
            .where(inArray(messages.id, listIds));
        }
        if (reply.author === 'ai' && reply.photos !== undefined) {
          await this.#queuePhotos(
            tx,
            reply.conversationId,
            conversation.channel,
            reply.photos,
            reply.handoff !== undefined,
            message!.id,
          );
        }
        // The files after the reply and its photos (stage 10, part 99), each of the reply.
        if (reply.author === 'ai' && reply.files !== undefined) {
          for (const file of filesForChannel(reply.files, conversation.channel)) {
            const id = await this.#insertFile(
              tx,
              reply.conversationId,
              conversation.channel,
              file,
              reply.handoff !== undefined,
              message!.id,
            );
            await this.queue.enqueue(messageSendQueue, { messageId: id }, { tx });
          }
        }
        if (reply.author === 'ai' && reply.handoff !== undefined) {
          await this.#handOver(tx, reply.conversationId, reply.handoff);
        }
        await options.inTransaction?.(tx, message!.id);
        return { outcome: 'queued', messageId: message!.id };
      }),
    );
  }

  /**
   * The list of the offers of the AI's reply (stage 6, part 5g): messages of text of the AI of
   * their own, each with its own job of `message.send` — written before the reply's text, so they go
   * first (stage 10, part 55: the owner, «сперва надо отправлять подборку»; MessageSender keeps the
   * order of the messages written). The first carries the turn's `typingSince`: the customer saw
   * "typing…" all the turn long; the others, and the reply after them, the short pause of a list.
   * With the reply's `handoff_final`; the caller ties them to the reply (`part_of`, stage 10, part
   * 36): one message of the limit of a contact in an hour. Their ids, in order.
   */
  async #queueList(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    list: ReplyList,
    handoffFinal: boolean,
    typingSince: Date | undefined,
  ): Promise<string[]> {
    // Instagram's list in parts (stage 9, part 3): a message each, in order — MessageSender keeps
    // the order and the pace the pause between them (`listPart`, stage 10, part 32b). The files
    // of the list (stage 10, part 99) in their places among the parts, those the channel takes.
    const parts = list.parts ?? [list.text];
    const items: ({ text: string } | { file: ReplyFile })[] = [];
    for (let at = 0; at <= parts.length; at += 1) {
      const files = (list.files ?? []).filter((one) => one.after === at).map((one) => one.file);
      for (const file of filesForChannel(files, channel)) items.push({ file });
      if (at < parts.length) items.push({ text: parts[at]! });
    }
    const ids: string[] = [];
    for (const [at, item] of items.entries()) {
      const id =
        'file' in item
          ? await this.#insertFile(tx, conversationId, channel, item.file, handoffFinal, null)
          : await this.#insertListText(tx, conversationId, channel, item.text, handoffFinal);
      ids.push(id);
      await this.queue.enqueue(
        messageSendQueue,
        {
          messageId: id,
          ...(typingSince === undefined || at > 0
            ? {}
            : { typingSince: typingSince.toISOString() }),
          // The parts after the first (stage 10, part 32b): the short pause of a list.
          ...(at > 0 ? { listPart: true } : {}),
        },
        { tx },
      );
    }
    return ids;
  }

  /** A part of a list: a message of text of the AI. Its id. */
  async #insertListText(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    text: string,
    handoffFinal: boolean,
  ): Promise<string> {
    const [message] = await tx
      .insert(messages)
      .values({
        conversationId,
        channel,
        direction: 'out',
        author: 'ai',
        managerId: null,
        type: 'text',
        text,
        status: 'queued',
        occurredAt: sql`now()`,
        replyToId: null,
        handoffFinal,
      })
      .returning({ id: messages.id });
    return message!.id;
  }

  /**
   * A file of the AI's reply (stage 10, part 99): a message of its kind (`image`, `document`) with
   * its caption, its attachment at its address with no file of ours (`linked`), as a photo of a
   * hotel; of the reply `partOf` (null — the caller ties it, as a part of a list). Its id.
   */
  async #insertFile(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    file: ReplyFile,
    handoffFinal: boolean,
    partOf: string | null,
  ): Promise<string> {
    const [message] = await tx
      .insert(messages)
      .values({
        conversationId,
        channel,
        direction: 'out',
        author: 'ai',
        managerId: null,
        type: file.kind,
        text: file.caption,
        status: 'queued',
        occurredAt: sql`now()`,
        replyToId: null,
        handoffFinal,
        partOf,
      })
      .returning({ id: messages.id });
    await tx.insert(attachments).values({
      messageId: message!.id,
      position: 0,
      mimeType: file.mimeType,
      fileName: file.fileName,
      status: 'linked',
      sourceUrl: file.url,
    });
    return message!.id;
  }

  /**
   * The photos of a hotel after the AI's reply (stage 6, part 5c): a message of an image for each
   * address, at most HOTEL_PHOTOS_TO_SEND, the caption on the first, each with an attachment that
   * has the address and no file of ours (`linked`) and its own job of `message.send` — they go in
   * the order written, after the reply (MessageSender keeps the order). With the reply's
   * `handoff_final`: the AI's last messages go although the mode is `human` then. Of the reply
   * (`part_of` = `replyId`, stage 10, part 36), as the parts of its list.
   */
  async #queuePhotos(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    photos: ReplyPhotos,
    handoffFinal: boolean,
    replyId: string,
  ): Promise<void> {
    const urls = photos.urls.slice(0, HOTEL_PHOTOS_TO_SEND);
    for (const [index, url] of urls.entries()) {
      const [message] = await tx
        .insert(messages)
        .values({
          conversationId,
          channel,
          direction: 'out',
          author: 'ai',
          managerId: null,
          type: 'image',
          text: photoCaption(photos, index),
          status: 'queued',
          occurredAt: sql`now()`,
          replyToId: null,
          handoffFinal,
          partOf: replyId,
        })
        .returning({ id: messages.id });
      await tx.insert(attachments).values({
        messageId: message!.id,
        position: 0,
        mimeType: 'image/jpeg',
        fileName: `photo-${index + 1}.jpg`,
        status: 'linked',
        sourceUrl: url,
      });
      await this.queue.enqueue(messageSendQueue, { messageId: message!.id }, { tx });
    }
  }

  /**
   * The id of the customer's latest message of the conversation, as the AI's turn reads them (not
   * deleted); null when there is none. By `messages_conversation_id_occurred_at_idx`, backwards.
   */
  async #latestOfCustomer(tx: Tx, conversationId: string): Promise<string | null> {
    const [latest] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.direction, 'in'),
          isNull(messages.deletedAt),
        ),
      )
      .orderBy(desc(messages.occurredAt), desc(messages.id))
      .limit(1);
    return latest?.id ?? null;
  }

  /** Whether a reply may quote the message: of the conversation, and WhatsApp has it. */
  async #quotable(tx: Tx, conversationId: string, messageId: string): Promise<boolean> {
    const [row] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.id, messageId),
          eq(messages.conversationId, conversationId),
          isNotNull(messages.externalId),
          inArray(messages.status, [...QUOTABLE]),
        ),
      );
    return row !== undefined;
  }

  /**
   * The AI hands the conversation to a manager (spec, section 7 «Передача менеджеру»): `human`,
   * nobody assigned — every manager sees it (the owner's answer 4) — with its note, and the
   * managers are told when the transaction commits.
   */
  async #handOver(tx: Tx, conversationId: string, handoff: AiHandoff): Promise<void> {
    const [handed] = await tx
      .update(conversations)
      .set({ mode: 'human', modeChangedAt: modeChangedAtFor('human') })
      .where(eq(conversations.id, conversationId))
      .returning({ before: modeBefore });
    if (handed?.before !== 'ai') return;
    // The AI's earlier replies not sent yet go too (stage 4, part 4): they answered before the
    // handoff; a manager's reply or «взять» cancels them with the last one.
    await tx
      .update(messages)
      .set({ handoffFinal: true })
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.author, 'ai'),
          eq(messages.status, 'queued'),
          eq(messages.handoffFinal, false),
        ),
      );
    await addModeNote(tx, conversationId, handoff);
    await announce(tx, { type: 'conversation.handoff', conversationId, reason: handoff.reason });
  }

  /**
   * A manager answers: the conversation is a manager's, the AI's replies not sent yet are
   * cancelled, and it no longer waits for a manager. Taking it from the AI writes a note of the
   * system (stage 4, part 3). Stage 10, part 57: the customer becomes the manager's if nobody held
   * them; another manager's customer stays theirs (only «Взять себе» changes the holder).
   */
  async #handToManager(tx: Tx, conversationId: string, managerId: string): Promise<void> {
    const [handed] = await tx
      .update(conversations)
      .set({
        mode: 'human',
        status: 'open',
        modeChangedAt: modeChangedAtFor('human'),
        attention: null,
        attentionAt: null,
      })
      .where(eq(conversations.id, conversationId))
      .returning({ before: modeBefore });
    if (handed?.before === 'ai') {
      await addModeNote(tx, conversationId, { reason: 'manager_reply', managerId });
    }
    await claimCustomerOfConversation(tx, conversationId, managerId);
    await cancelQueuedAiReplies(tx, conversationId);
  }
}
