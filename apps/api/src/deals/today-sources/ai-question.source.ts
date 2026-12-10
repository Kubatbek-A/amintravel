import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { OPEN_NOTE } from '../../conversations/ai-questions.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { AI_IDLE_WINDOW_DAYS } from './ai-idle.source.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/** A note of the AI for the manager (a question, a discount) waiting, of the last days. */
const ASKED = sql`exists (select 1 from ${messages} where ${OPEN_NOTE} and ${messages.occurredAt} > now() - make_interval(days => ${AI_IDLE_WINDOW_DAYS}::int))`;

const WAITING = sql`${conversations.status} = 'open' and ${conversations.mode} = 'ai' and ${ASKED}`;

const SINCE =
  sql<Date>`(select min(${messages.occurredAt}) from ${messages} where ${OPEN_NOTE})`.mapWith(
    conversations.createdAt,
  );

export const aiQuestionQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, WAITING, SINCE);

/**
 * The AI told the customer a manager will answer a point (stage 10, part 90: `find_facts` found
 * nothing in the sources, or `note_for_manager` — a discount, a form of entry) and goes on with the
 * conversation: the customer waits for a manager's answer — until a manager answers in the
 * conversation or its mode changes. Within the window of
 * `ai-idle` (AI_IDLE_WINDOW_DAYS), as an old word is no task any more.
 */
@Injectable()
export class AiQuestionSource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    return fromConversations(this.kind, await aiQuestionQuery(this.db, audience, limit));
  }
}
