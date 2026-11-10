import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

const WAITING = sql`${conversations.status} = 'open' and ((${conversations.attention} is not null and ${conversations.mode} = 'ai') or (${conversations.mode} = 'human' and ${conversations.lastMessageAt} = ${conversations.lastCustomerMessageAt}))`;

const SINCE =
  sql<Date>`coalesce(case when ${conversations.mode} = 'ai' then ${conversations.attentionAt} end, ${conversations.lastCustomerMessageAt}, ${conversations.createdAt})`.mapWith(
    conversations.createdAt,
  );

export const customerWaitingQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, WAITING, SINCE);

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
