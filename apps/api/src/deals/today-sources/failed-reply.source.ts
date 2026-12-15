import type { TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations, WAITS_SINCE } from './today-rows.js';
import {
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
  withinWindow,
} from './today-source.js';

/*
 * A reply after the customer's last message did not go, and nothing has gone since. The time of
 * the conversation moved when the reply was taken for sending, so `customer_waiting` no longer
 * sees it; a failed reply of the AI leaves no `attention`. Within CASE_WINDOW_DAYS of the
 * customer's last word (stage 10, part 103).
 */
const REPLY_FAILED = sql`${conversations.status} = 'open' and ${withinWindow(sql`${conversations.lastCustomerMessageAt}`)} and exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.direction} = 'out' and ${messages.author} in ('manager', 'ai') and ${messages.status} = 'failed' and ${messages.occurredAt} >= ${conversations.lastCustomerMessageAt}) and not exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.direction} = 'out' and ${messages.author} in ('manager', 'ai') and ${messages.status} not in ('failed', 'cancelled') and ${messages.heldAt} is null and ${messages.occurredAt} >= ${conversations.lastCustomerMessageAt})`;

const SINCE = sql<Date>`${WAITS_SINCE}`.mapWith(conversations.createdAt);

/** The customer waits: the answer they were given did not go. */
@Injectable()
export class FailedReplySource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(
      this.kind,
      await conversationRowsQuery(this.db, audience, limit, REPLY_FAILED, SINCE, {
        cause: sql<TodayCause>`'reply_failed'`,
      }),
    );
  }
}
