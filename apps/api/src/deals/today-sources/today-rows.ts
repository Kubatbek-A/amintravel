import type { TodayCause } from '@amin/contracts';
import { numberNameOfConversation } from '../../channels/whatsapp/whatsapp-accounts.js';
import { and, asc, desc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { conversations, customers, DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { inAudience, type TodayAudience, type TodayRow } from './today-source.js';

/** A reminder of a deal that is due: its day in Bishkek is today or before (stage 10, part 46). */
export const REMINDER_DUE = sql`${deals.reminderOn} <= (now() at time zone 'Asia/Bishkek')::date`;

/** The time of the last reply of a manager or the AI of the conversation that went or goes. */
const LAST_REPLY_AT = sql`coalesce((select max(r.occurred_at) from messages r where r.conversation_id = ${conversations.id} and r.direction = 'out' and r.author in ('manager', 'ai') and r.status not in ('failed', 'cancelled')), '-infinity'::timestamptz)`;

/**
 * Since when the customer of the conversation waits (stage 10, part 103): their first message after
 * the last reply that went or goes — a reply that failed or was cancelled is none; without such a
 * message (a word that came late, its time older than the reply) — their latest one.
 */
export const WAITS_SINCE = sql<Date>`coalesce((select min(f.occurred_at) from messages f where f.conversation_id = ${conversations.id} and f.author = 'customer' and f.occurred_at > ${LAST_REPLY_AT}), ${conversations.lastCustomerMessageAt}, ${conversations.createdAt})`;

/** What a source of conversations tells of each case: where it comes from, the AI's note. */
export interface CaseOf {
  readonly cause: SQL<TodayCause>;
  readonly question?: SQL<string | null>;
}

/**
 * The cases over the conversations: the customers' erased ones are out, and each row carries the
 * deal of its customer — the open one, or the newest closed one (the quiet term of section 4.3).
 * A case is held by the holder of the customer (stage 10, part 57). A customer in the archive has
 * none (stage 10, part 103): their new message takes them out of it (ConversationsStore). Nor has a
 * contact marked «Не клиент» (stage 10, part 106), whatever they write.
 */
export function conversationRowsQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  condition: SQL,
  since: SQL<Date>,
  of: CaseOf,
) {
  const deal = db
    .select({
      id: deals.id,
      stage: deals.stage,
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
  const holder = sql<string | null>`${customers.managerId}`;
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
      cause: of.cause,
      question: of.question ?? sql<string | null>`null`,
      reminderOn: deal.reminderOn,
      reminderText: deal.reminderText,
    })
    .from(conversations)
    .innerJoin(
      customers,
      and(
        eq(customers.id, conversations.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
        isNull(customers.notCustomer),
      ),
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
 * The cases over the open deals: the conversation of the deal gives the channel; a deal without a
 * conversation (stage 10, part 46) has none. The holder is the customer's. The customers' erased
 * ones are out, those in the archive (stage 10, part 103), those marked «Не клиент» (part 106).
 */
export function dealRowsQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  condition: SQL,
  since: SQL<Date>,
) {
  const holder = sql<string | null>`${customers.managerId}`;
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
    .innerJoin(
      customers,
      and(
        eq(customers.id, deals.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
        isNull(customers.notCustomer),
      ),
    )
    .where(and(condition, inAudience(audience, holder)))
    .orderBy(asc(since), asc(deals.id))
    .limit(limit);
}

type DealRow = Awaited<ReturnType<typeof dealRowsQuery>>[number];

export function fromDeals(kind: TodayRow['kind'], rows: readonly DealRow[]): TodayRow[] {
  return rows.map((row) => ({ ...row, kind, attention: null, cause: null, question: null }));
}
