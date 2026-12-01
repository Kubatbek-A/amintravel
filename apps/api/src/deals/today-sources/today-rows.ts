import { and, asc, desc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { conversations, customers, DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { inAudience, type TodayAudience, type TodayRow } from './today-source.js';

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
      dealId: deal.id,
      stage: deal.stage,
      assignedManagerId: holder,
      since,
      attention: sql<
        TodayRow['attention']
      >`case when ${conversations.mode} = 'ai' then ${conversations.attention} end`,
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
      dealId: deals.id,
      stage: deals.stage,
      assignedManagerId: holder,
      since,
      paymentDueOn: deals.paymentDueOn,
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
