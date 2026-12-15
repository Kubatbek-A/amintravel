import { Injectable } from '@nestjs/common';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { numberNameOfConversation } from '../../channels/whatsapp/whatsapp-accounts.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, customers, DEAL_IS_OPEN, deals, followUps } from '../../db/schema.js';
import {
  inAudience,
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
} from './today-source.js';

/** A follow-up that is due: its day in Bishkek is today or before. */
export const FOLLOW_UP_DUE = sql`${followUps.dueOn} <= (now() at time zone 'Asia/Bishkek')::date`;
/** Its deal, if any, is open: one whose deal closed ended with it (FollowUpSweep). */
const DEAL_STILL_OPEN = sql`(${followUps.dealId} is null or exists (select 1 from deals x where x.id = ${followUps.dealId} and x.stage not in ('returned', 'lost')))`;
/** Since the start of its day in Bishkek. */
const SINCE = sql<Date>`(${followUps.dueOn}::timestamp at time zone 'Asia/Bishkek')`.mapWith(
  followUps.sinceAt,
);

/**
 * The open follow-ups that are due, of the customers in the CRM, the earliest first: the open deal
 * of the customer and the conversation to write in (the deal's, else the one they wrote to last).
 * Who holds the case — the manager chosen for it, else the customer's holder.
 */
export function followUpCasesQuery(db: Db, audience: TodayAudience, limit: number) {
  const holder = sql<string | null>`coalesce(${followUps.assigneeId}, ${customers.managerId})`;
  const deal = db
    .select({ id: deals.id, stage: deals.stage, conversationId: deals.conversationId })
    .from(deals)
    .where(and(eq(deals.customerId, followUps.customerId), DEAL_IS_OPEN))
    .limit(1)
    .as('deal');
  return db
    .select({
      id: followUps.id,
      customerId: followUps.customerId,
      dealId: deal.id,
      stage: deal.stage,
      conversationId: conversations.id,
      channel: conversations.channel,
      numberName: numberNameOfConversation,
      assignedManagerId: holder,
      since: SINCE,
      dueOn: followUps.dueOn,
      dueTime: followUps.dueTime,
      reason: followUps.reason,
      approx: followUps.approx,
      note: followUps.note,
      setAt: followUps.sinceAt,
    })
    .from(followUps)
    .innerJoin(
      customers,
      and(
        eq(customers.id, followUps.customerId),
        isNull(customers.erasedAt),
        isNull(customers.archivedAt),
        isNull(customers.notCustomer),
      ),
    )
    .leftJoinLateral(deal, sql`true`)
    .leftJoin(
      conversations,
      sql`${conversations.id} = coalesce(${deal.conversationId}, (select w.id from conversations w where w.customer_id = ${followUps.customerId} order by w.last_message_at desc nulls last, w.id desc limit 1))`,
    )
    .where(
      and(isNull(followUps.doneAt), FOLLOW_UP_DUE, DEAL_STILL_OPEN, inAudience(audience, holder)),
    )
    .orderBy(asc(followUps.dueOn), sql`${followUps.dueTime} nulls last`, asc(followUps.id))
    .limit(limit);
}

/**
 * The follow-ups of the calendar that are due (stage 10, part 107; before it — the reminders of the
 * deals of part 46): from their day in Bishkek until a manager marks them done, moves them, or they
 * end by themselves. One case for each customer: the earliest of theirs.
 */
@Injectable()
export class ReminderSource implements TodaySource {
  readonly kind = 'reminder' as const;
  readonly rank = TODAY_RANK.reminder;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const rows = await followUpCasesQuery(this.db, audience, limit);
    const seen = new Set<string>();
    const cases: TodayRow[] = [];
    for (const row of rows) {
      if (seen.has(row.customerId)) continue;
      seen.add(row.customerId);
      cases.push({
        kind: this.kind,
        since: row.since,
        conversationId: row.conversationId,
        customerId: row.customerId,
        channel: row.channel,
        numberName: row.numberName,
        dealId: row.dealId,
        stage: row.stage,
        assignedManagerId: row.assignedManagerId,
        attention: null,
        cause: null,
        question: null,
        paymentDueOn: null,
        reminder: {
          id: row.id,
          on: row.dueOn,
          text: row.note ?? '',
          reason: row.reason,
          approx: row.approx,
          time: row.dueTime,
          setAt: row.setAt.toISOString(),
        },
      });
    }
    return cases;
  }
}
