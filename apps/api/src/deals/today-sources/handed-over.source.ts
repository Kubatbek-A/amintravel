import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/*
 * Mode `human` and no message of a manager since the change — a message
 * that did not go is not an answer. `>=` on purpose: a message from the phone moves the mode at its
 * own time. Stage 10, part 57: the holder of the customer is not a condition — the bot hands over a customer
 * who has a holder too; to whom the case is shown is the audience's (the holder's «Мои», nobody's
 * customer to everyone, everything in `scope=all`). A customer who waits is `customer_waiting`.
 */
const HANDED_OVER = sql`${conversations.status} = 'open' and ${conversations.mode} = 'human' and ${conversations.modeChangedAt} is not null and not exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.author} = 'manager' and ${messages.status} not in ('failed', 'cancelled') and ${messages.occurredAt} >= ${conversations.modeChangedAt})`;

const SINCE = sql<Date>`${conversations.modeChangedAt}`.mapWith(conversations.createdAt);

export const handedOverQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, HANDED_OVER, SINCE);

/** The AI handed the conversation over and no manager has answered since. */
@Injectable()
export class HandedOverSource implements TodaySource {
  readonly kind = 'handed_over' as const;
  readonly rank = TODAY_RANK.handed_over;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(this.kind, await handedOverQuery(this.db, audience, limit));
  }
}
