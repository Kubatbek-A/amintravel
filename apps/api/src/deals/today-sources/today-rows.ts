import { numberNameOfConversation } from '../../channels/whatsapp/whatsapp-accounts.js';
import { and, asc, desc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { conversations, customers, DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { inAudience, type TodayAudience, type TodayRow } from './today-source.js';

/** A reminder of a deal that is due: its day in Bishkek is today or before (stage 10, part 46). */
export const REMINDER_DUE = sql`${deals.reminderOn} <= (now() at time zone 'Asia/Bishkek')::date`;

/**
 * The cases over the conversations: the customers' erased ones are out, and each row carries the
 * deal of its customer — the open one, or the newest closed one (the quiet term of section 4.3).
 * A case is held by the holder of the open deal, otherwise by the holder of the conversation.
 */
export function conversationRowsQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  condition: SQL,
  since: SQL<Date>,
) {
  const deal = db
    .select({
      id: deals.id,
      stage: deals.stage,
      assignedManagerId: deals.assignedManagerId,
      isOpen: sql<boolean>`${DEAL_IS_OPEN}`.as('is_open'),
      reminderOn: sql<
        string | null
      >`case when ${DEAL_IS_OPEN} and ${REMINDER_DUE} then ${deals.reminderOn}::text end`.as(
        'reminder_on',
      ),
      reminderText: sql<
        string | null
      >`case when ${DEAL_IS_OPEN} and ${REMINDER_DUE} then ${deals.reminderText} end`.as(
        'reminder_text',
      ),
    })
    .from(deals)
    .where(eq(deals.customerId, conversations.customerId))
    .orderBy(sql`${DEAL_IS_OPEN} desc`, desc(deals.createdAt), desc(deals.id))
    .limit(1)
    .as('deal');
  const holder = sql<
    string | null
  >`coalesce(case when ${deal.isOpen} then ${deal.assignedManagerId} end, ${conversations.assignedManagerId})`;
  return db
    .select({
      conversationId: conversations.id,
      customerId: conversations.customerId,
      channel: conversations.channel,
      numberName: numberNameOfConversation,
      dealId: deal.id,
      stage: deal.stage,
      assignedManagerId: holder,
      since,
      attention: sql<
        TodayRow['attention']
      >`case when ${conversations.mode} = 'ai' then ${conversations.attention} end`,
      reminderOn: deal.reminderOn,
      reminderText: deal.reminderText,
    })
    .from(conversations)
    .innerJoin(
      customers,
      and(eq(customers.id, conversations.customerId), isNull(customers.erasedAt)),
    )
    .leftJoinLateral(deal, sql`true`)
    .where(and(condition, inAudience(audience, holder)))
    .orderBy(asc(since), asc(conversations.id))
    .limit(limit);
}

type ConversationRow = Awaited<ReturnType<typeof conversationRowsQuery>>[number];

export function fromConversations(
  kind: TodayRow['kind'],
  rows: readonly ConversationRow[],
): TodayRow[] {
  return rows.map((row) => ({ ...row, kind, paymentDueOn: null }));
}

/**
 * The cases over the open deals: the conversation of the deal gives the channel and the holder when
 * the deal has none; a deal without a conversation (stage 10, part 46) has neither. The customers'
 * erased ones are out.
 */
export function dealRowsQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  condition: SQL,
  since: SQL<Date>,
) {
  const holder = sql<
    string | null
  >`coalesce(${deals.assignedManagerId}, ${conversations.assignedManagerId})`;
  return db
    .select({
      conversationId: deals.conversationId,
      customerId: deals.customerId,
      channel: conversations.channel,
      numberName: numberNameOfConversation,
      dealId: deals.id,
      stage: deals.stage,
      assignedManagerId: holder,
      since,
      paymentDueOn: deals.paymentDueOn,
      reminderOn: sql<string | null>`case when ${REMINDER_DUE} then ${deals.reminderOn}::text end`,
      reminderText: sql<string | null>`case when ${REMINDER_DUE} then ${deals.reminderText} end`,
    })
    .from(deals)
    .leftJoin(conversations, eq(conversations.id, deals.conversationId))
    .innerJoin(customers, and(eq(customers.id, deals.customerId), isNull(customers.erasedAt)))
    .where(and(condition, inAudience(audience, holder)))
    .orderBy(asc(since), asc(deals.id))
    .limit(limit);
}

type DealRow = Awaited<ReturnType<typeof dealRowsQuery>>[number];

export function fromDeals(kind: TodayRow['kind'], rows: readonly DealRow[]): TodayRow[] {
  return rows.map((row) => ({ ...row, kind, attention: null }));
}
