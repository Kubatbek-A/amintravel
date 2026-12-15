import type { TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations, WAITS_SINCE } from './today-rows.js';
import {
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
  withinWindow,
} from './today-source.js';

/**
 * A word of the customer that came late (stage 10, part 103): a message of Instagram whose time is
 * older than the last reply leaves `last_message_at` at the reply, yet it was stored after the
 * latest reply of a manager or the AI that went or goes.
 */
const CAME_AFTER_REPLY = sql`${conversations.channel} = 'instagram' and exists (select 1 from messages l where l.conversation_id = ${conversations.id} and l.author = 'customer' and ${withinWindow(sql`l.occurred_at`)} and l.created_at > (select max(o.created_at) from messages o where o.conversation_id = ${conversations.id} and o.direction = 'out' and o.author in ('manager', 'ai') and o.status not in ('failed', 'cancelled')))`;

/**
 * A manager has the conversation and the customer's word is unanswered — its last word of the
 * window (stage 10, part 103: CASE_WINDOW_DAYS).
 */
const CUSTOMER_WROTE = sql`${conversations.mode} = 'human' and ${withinWindow(sql`${conversations.lastCustomerMessageAt}`)} and (${conversations.lastMessageAt} = ${conversations.lastCustomerMessageAt} or ${CAME_AFTER_REPLY})`;

const WAITING = sql`${conversations.status} = 'open' and ((${conversations.attention} is not null and ${conversations.mode} = 'ai') or (${CUSTOMER_WROTE}))`;

const SINCE =
  sql<Date>`coalesce(case when ${conversations.mode} = 'ai' then ${conversations.attentionAt} end, ${WAITS_SINCE})`.mapWith(
    conversations.createdAt,
  );

const CAUSE = sql<TodayCause>`case when ${conversations.mode} = 'ai' then 'ai_mark' else 'customer_wrote' end`;

export const customerWaitingQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, WAITING, SINCE, { cause: CAUSE });

/** The AI could not answer, or a manager has the conversation and the customer spoke last. */
@Injectable()
export class CustomerWaitingSource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(this.kind, await customerWaitingQuery(this.db, audience, limit));
  }
}
