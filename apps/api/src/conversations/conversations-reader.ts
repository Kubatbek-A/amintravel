import {
  CONVERSATIONS_PAGE_SIZE,
  type ConversationFilter,
  type ConversationNumbers,
  type ConversationSummary,
  type ConversationsResponse,
  MESSAGES_PAGE_SIZE,
  type MessagesResponse,
  type MessageView,
  PREVIEW_MAX_LENGTH,
  type UnreadConversations,
} from '@amin/contracts';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type AccountId,
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  customers,
  managers,
  messages,
  whatsappAccounts,
} from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import { AiTurnSchedule, answersOnReturn, SAID } from './ai-turn-schedule.js';
import { ContactPolicy, type ContactIdentity } from './contact-policy.js';
import { waitsForHolder } from '../customers/customer-holder.js';
import { contains, searchOf } from '../customers/customer-search.js';
import { withinWindow } from '../deals/today-sources/today-source.js';
import { OPEN_NOTE } from './ai-questions.js';
import { withoutCustomerData } from './data-error.js';

/** The message a message answers, read beside it. */
const quoted = alias(messages, 'quoted');

/**
 * Where the panel gets a customer's profile picture: our own API, with the time it was fetched, so
 * a new picture is a new address (the browser keeps the old one meanwhile). Null for none.
 */
export function avatarUrlOf(
  customerId: string,
  avatarKey: string | null,
  checkedAt: Date | null,
): string | null {
  if (avatarKey === null) return null;
  return `/api/customers/${customerId}/avatar?v=${checkedAt?.getTime() ?? 0}`;
}

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;

/** The columns of a conversation the section shows, with its customer and assigned manager. */
/**
 * The customer's conversation of WhatsApp on the other number of the agency (stage 10, part 54):
 * one at most (the unique key of the customer, the channel and the number).
 */
const otherOfWhatsApp = (column: SQL) =>
  sql<string | null>`(select ${column} from ${conversations} o
    join ${whatsappAccounts} a on a.id = o.account
    where o.customer_id = ${conversations.customerId} and o.channel = 'whatsapp'
      and ${conversations.channel} = 'whatsapp' and o.account <> ${conversations.account}
    limit 1)`;

const SUMMARY = {
  id: conversations.id,
  channel: conversations.channel,
  account: conversations.account,
  accountName: whatsappAccounts.name,
  otherId: otherOfWhatsApp(sql`o.id::text`),
  otherName: otherOfWhatsApp(sql`a.name`),
  customerId: customers.id,
  customerName: customers.name,
  manualName: customers.manualName,
  customerPhone: customers.phone,
  contactName: customers.contactName,
  whatsappName: customers.whatsappName,
  avatarKey: customers.avatarKey,
  profileCheckedAt: customers.profileCheckedAt,
  erasedAt: customers.erasedAt,
  aiOff: customers.aiOff,
  notCustomer: customers.notCustomer,
  mode: conversations.mode,
  status: conversations.status,
  preexisting: conversations.preexisting,
  assignedId: managers.id,
  assignedName: managers.name,
  unreadCount: conversations.unreadCount,
  attention: conversations.attention,
  attentionAt: conversations.attentionAt,
  lastMessageAt: conversations.lastMessageAt,
  createdAt: conversations.createdAt,
  cursorMicros: microsOf(conversations.lastMessageAt),
  // A note of the AI waits for a manager, as the queue counts it (stage 10, part 103).
  aiQuestion: sql<boolean>`(${conversations.status} = 'open' and ${conversations.mode} = 'ai' and exists (select 1 from ${messages} where ${OPEN_NOTE} and ${withinWindow(sql`${messages.occurredAt}`)}))`,
};

/** Conversations with their customer and its holder, newest first by the latest message. */
function summariesOf(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select(SUMMARY)
    .from(conversations)
    .innerJoin(customers, eq(customers.id, conversations.customerId))
    .leftJoin(managers, eq(managers.id, customers.managerId))
    .leftJoin(whatsappAccounts, eq(whatsappAccounts.id, conversations.account))
    .where(where)
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.id))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

/**
 * The customers whose name or number holds `q` (searchOf of the deals), or whose Instagram username
 * does: the search of the list of the conversations.
 */
function customerMatches(q: string): SQL {
  const pattern = contains(q);
  return sql`(${searchOf(q)} or exists (select 1 from ${customerIdentities} where ${customerIdentities.customerId} = ${customers.id} and ${customerIdentities.kind} = 'instagram_username' and ${customerIdentities.externalId} ilike ${pattern}))`;
}

/**
 * What the «Диалоги» section reads (stage 3, part 6): the lists of conversations, newest first by
 * the latest message, and the messages of one, newest first — both page by page by a cursor of the
 * time and the id, without OFFSET, by the indexes of migrations 0012 and 0017. Only what the
 * platform stored: the conversations of the WhatsApp allow-list (nothing else is ever stored); a
 * contact taken off the list keeps its conversation, shown as not listed (no reply goes to it).
 * Nothing here calls WAHA.
 */
@Injectable()
export class ConversationsReader {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly policy: ContactPolicy,
    /** Whether the AI answers a return at once (stage 10, part 14); none — never. */
    @Optional()
    @Inject(AiTurnSchedule)
    private readonly turns?: Pick<AiTurnSchedule, 'returnConditions'>,
  ) {}

  /**
   * A page of a list; `mine` is the open conversations of the customers `managerId` holds. `q` narrows it to
   * the customers whose name (any of them, the Instagram username too) or number holds it, never
   * by the text of the messages; `channel` — to one channel (stage 9, part 2).
   */
  async list(
    filter: ConversationFilter,
    managerId: string,
    before?: string,
    narrow: {
      q?: string | undefined;
      channel?: Channel | undefined;
      account?: AccountId | undefined;
    } = {},
  ): Promise<ConversationsResponse> {
    const of: Record<ConversationFilter, SQL | undefined> = {
      open: eq(conversations.status, 'open'),
      mine: and(eq(conversations.status, 'open'), eq(customers.managerId, managerId)),
      unheld: and(eq(conversations.status, 'open'), waitsForHolder()),
      // As the queue: a mark of the AI in its own open conversation (stage 10, part 103), not of
      // a contact marked «Не клиент» (part 106).
      attention: and(
        isNotNull(conversations.attention),
        eq(conversations.mode, 'ai'),
        eq(conversations.status, 'open'),
        isNull(customers.notCustomer),
      ),
      closed: eq(conversations.status, 'closed'),
      // Every conversation of the contacts marked «Не клиент» (stage 10, part 106).
      not_customers: isNotNull(customers.notCustomer),
    };
    const rows = await withoutCustomerData('read the conversations', () =>
      summariesOf(
        this.db,
        and(
          of[filter],
          isNotNull(conversations.lastMessageAt),
          narrow.channel === undefined ? undefined : eq(conversations.channel, narrow.channel),
          // One number of WhatsApp (stage 10, part 54).
          narrow.channel === 'whatsapp' && narrow.account !== undefined
            ? eq(conversations.account, narrow.account)
            : undefined,
          narrow.q === undefined ? undefined : customerMatches(narrow.q),
          before === undefined
            ? undefined
            : olderThan(conversations.lastMessageAt, conversations.id, readTimeCursor(before)),
        ),
        // One more than a page: whether an older page exists, without counting.
        CONVERSATIONS_PAGE_SIZE + 1,
      ),
    );
    const page = rows.slice(0, CONVERSATIONS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      conversations: await this.#views(page),
      nextBefore:
        rows.length > CONVERSATIONS_PAGE_SIZE && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.id })
          : null,
    };
  }

  /** The numbers of WhatsApp and their names (stage 10, part 54): the filter of the list. */
  async numbers(): Promise<ConversationNumbers> {
    const rows = await withoutCustomerData('read the numbers of WhatsApp', () =>
      this.db
        .select({ id: whatsappAccounts.id, name: whatsappAccounts.name })
        .from(whatsappAccounts)
        .orderBy(asc(whatsappAccounts.id)),
    );
    return { numbers: rows };
  }

  /** One conversation; undefined when there is none. */
  async get(id: string): Promise<ConversationSummary | undefined> {
    const rows = await withoutCustomerData('read a conversation', () =>
      summariesOf(this.db, eq(conversations.id, id), 1),
    );
    const [view] = await this.#views(rows);
    return view;
  }

  /**
   * How many conversations have messages of the customer no manager read (stage 5, part 6c): the
   * badge of «Диалоги» in the menu. One count over the partial index `conversations_unread_idx`
   * (migration 0035) — as many rows as there are such conversations, however many there are in all.
   * The condition is a literal, never a parameter: the planner then always sees the index fits.
   */
  async unread(): Promise<UnreadConversations> {
    const [row] = await withoutCustomerData('count the unread conversations', () =>
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(conversations)
        .where(and(sql`${conversations.unreadCount} > 0`, isNotNull(conversations.lastMessageAt))),
    );
    return { conversations: row?.count ?? 0 };
  }

  /** A page of the messages of a conversation, newest first; undefined when there is none. */
  async messages(conversationId: string, before?: string): Promise<MessagesResponse | undefined> {
    return withoutCustomerData('read the messages', async () => {
      const [exists] = await this.db
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.id, conversationId));
      if (exists === undefined) return undefined;
      const rows = await this.db
        .select({
          message: messages,
          managerName: managers.name,
          cursorMicros: microsOf(messages.occurredAt),
          quotedId: quoted.id,
          quotedAuthor: quoted.author,
          quotedType: quoted.type,
          quotedText: sql<string | null>`left(${quoted.text}, ${PREVIEW_MAX_LENGTH})`,
          quotedDeletedAt: quoted.deletedAt,
        })
        .from(messages)
        .leftJoin(managers, eq(managers.id, messages.managerId))
        .leftJoin(quoted, eq(quoted.id, messages.replyToId))
        .where(
          and(
            eq(messages.conversationId, conversationId),
            before === undefined
              ? undefined
              : olderThan(messages.occurredAt, messages.id, readTimeCursor(before)),
          ),
        )
        .orderBy(desc(messages.occurredAt), desc(messages.id))
        .limit(MESSAGES_PAGE_SIZE + 1);
      const page = rows.slice(0, MESSAGES_PAGE_SIZE);
      const files =
        page.length === 0
          ? []
          : await this.db
              .select()
              .from(attachments)
              .where(
                inArray(
                  attachments.messageId,
                  page.map((row) => row.message.id),
                ),
              )
              .orderBy(asc(attachments.messageId), asc(attachments.position));
      const last = page.at(-1);
      return {
        messages: page.map(({ message, managerName, ...quote }): MessageView => ({
          id: message.id,
          direction: message.direction,
          author: message.author,
          managerId: message.managerId,
          managerName,
          type: message.type,
          text: message.text,
          editHistory: message.editHistory.map((version) => ({
            text: version.text,
            replacedAt: version.replacedAt,
          })),
          editedAt: isoOrNull(message.editedAt),
          deletedAt: isoOrNull(message.deletedAt),
          status: message.status,
          error: message.error,
          heldAt: isoOrNull(message.heldAt),
          // Stage 10, part 36: the wait for the limit of a contact in an hour, why it was cancelled.
          deferredUntil: message.status === 'queued' ? isoOrNull(message.deferredUntil) : null,
          cancelReason: message.status === 'cancelled' ? message.cancelReason : null,
          reaction: message.reaction,
          occurredAt: iso(message.occurredAt),
          attachments: files
            .filter((file) => file.messageId === message.id)
            .map((file) => ({
              id: file.id,
              mimeType: file.mimeType,
              fileName: file.fileName,
              size: file.size,
              duration: file.duration,
              status: file.status,
              // A photo of a hotel sent to the customer (stage 6, part 5c): at its address.
              ...(file.sourceUrl === null ? {} : { sourceUrl: file.sourceUrl }),
              // The transcript or the description (stage 5, parts 4 and 5): a manager reads it too.
              extract:
                file.extractStatus === null
                  ? null
                  : {
                      status: file.extractStatus,
                      text: file.extractedText,
                      error: file.extractError,
                    },
            })),
          replyTo:
            quote.quotedId === null || quote.quotedAuthor === null || quote.quotedType === null
              ? null
              : {
                  id: quote.quotedId,
                  author: quote.quotedAuthor,
                  type: quote.quotedType,
                  text: quote.quotedText,
                  deleted: quote.quotedDeletedAt !== null,
                },
        })),
        nextBefore:
          rows.length > MESSAGES_PAGE_SIZE && last !== undefined
            ? writeTimeCursor({ micros: last.cursorMicros, id: last.message.id })
            : null,
      };
    });
  }

  /**
   * The rows as the section shows them: with the latest message of each (one query, by the index
   * of a conversation's messages) and whether its contact is on the allow-list as stored now — by
   * the rule of the allow-list itself (ContactPolicy.listedContacts).
   */
  async #views(rows: readonly SummaryRow[]): Promise<ConversationSummary[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    // Whether a return answers at once (stage 10, part 14): of the conversations a manager holds.
    const held = rows.filter((row) => row.mode === 'human').map((row) => row.id);
    const [latest, identities, said, conditions] = await withoutCustomerData(
      'read the conversations',
      () =>
        Promise.all([
          this.db
            .selectDistinctOn([messages.conversationId], {
              conversationId: messages.conversationId,
              author: messages.author,
              type: messages.type,
              text: sql<string | null>`left(${messages.text}, ${PREVIEW_MAX_LENGTH})`,
              deletedAt: messages.deletedAt,
            })
            .from(messages)
            .where(inArray(messages.conversationId, ids))
            .orderBy(messages.conversationId, desc(messages.occurredAt), desc(messages.id)),
          this.db
            .select({
              customerId: customerIdentities.customerId,
              channel: customerIdentities.channel,
              kind: customerIdentities.kind,
              externalId: customerIdentities.externalId,
            })
            .from(customerIdentities)
            .where(
              and(
                inArray(
                  customerIdentities.customerId,
                  rows.map((row) => row.customerId),
                ),
                inArray(customerIdentities.channel, [...new Set(rows.map((row) => row.channel))]),
              ),
            ),
          held.length === 0
            ? Promise.resolve([])
            : this.db
                .selectDistinctOn([messages.conversationId], {
                  conversationId: messages.conversationId,
                  author: messages.author,
                  occurredAt: messages.occurredAt,
                })
                .from(messages)
                .where(and(inArray(messages.conversationId, held), SAID))
                .orderBy(messages.conversationId, desc(messages.occurredAt), desc(messages.id)),
          this.turns?.returnConditions() ?? Promise.resolve(null),
        ]),
    );
    // The contacts of each channel, by the rule of their channel (a customer is named per channel).
    const contacts = new Map<Channel, Map<string, ContactIdentity[]>>();
    for (const { customerId, channel, kind, externalId } of identities) {
      const ofChannel = contacts.get(channel) ?? new Map<string, ContactIdentity[]>();
      ofChannel.set(customerId, [...(ofChannel.get(customerId) ?? []), { kind, externalId }]);
      contacts.set(channel, ofChannel);
    }
    const listed = new Set<string>();
    for (const [channel, ofChannel] of contacts) {
      for (const customerId of await this.policy.listedContacts(channel, ofChannel)) {
        listed.add(`${channel}:${customerId}`);
      }
    }
    const now = new Date();
    return rows.map((row) => {
      const message = latest.find((entry) => entry.conversationId === row.id);
      const listedNow = listed.has(`${row.channel}:${row.customerId}`);
      return {
        id: row.id,
        channel: row.channel,
        whatsappNumber:
          row.channel === 'whatsapp'
            ? { id: row.account, name: row.accountName ?? String(row.account) }
            : null,
        otherNumber:
          row.otherId === null ? null : { conversationId: row.otherId, name: row.otherName ?? '' },
        customer: {
          id: row.customerId,
          name: row.customerName,
          manualName: row.manualName,
          phone: row.customerPhone,
          contactName: row.contactName,
          whatsappName: row.whatsappName,
          avatarUrl: avatarUrlOf(row.customerId, row.avatarKey, row.profileCheckedAt),
          erasedAt: isoOrNull(row.erasedAt),
        },
        mode: row.mode,
        status: row.status,
        preexisting: row.preexisting,
        aiOff: row.aiOff,
        notCustomer: row.notCustomer,
        assignedManager:
          row.assignedId === null || row.assignedName === null
            ? null
            : { id: row.assignedId, name: row.assignedName },
        unreadCount: row.unreadCount,
        attention: row.attention,
        attentionAt: isoOrNull(row.attentionAt),
        lastMessageAt: iso(row.lastMessageAt ?? row.createdAt),
        lastMessage:
          message === undefined
            ? null
            : {
                author: message.author,
                type: message.type,
                text: message.text,
                deleted: message.deletedAt !== null,
              },
        listed: listedNow,
        aiAnswersOnReturn:
          row.mode === 'human' &&
          !row.aiOff &&
          row.notCustomer === null &&
          listedNow &&
          answersOnReturn(
            said.find((entry) => entry.conversationId === row.id),
            row.channel,
            conditions,
            now,
          ),
        aiQuestion: row.aiQuestion,
      };
    });
  }
}
