import { TODAY_QUESTION_MAX, type TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { OPEN_NOTE } from '../../conversations/ai-questions.js';
import { AI_NOTE_PREFIX, AI_QUESTION_MARK } from '../../conversations/system-notes.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, messages } from '../../db/schema.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import {
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
  withinWindow,
} from './today-source.js';

/** A note of the AI for the manager (a question, a discount) waiting, of the window. */
const NOTE = sql`${OPEN_NOTE} and ${withinWindow(sql`${messages.occurredAt}`)}`;

const WAITING = sql`${conversations.status} = 'open' and ${conversations.mode} = 'ai' and exists (select 1 from ${messages} where ${NOTE})`;

/** Since the oldest of them (stage 10, part 103: one older than the window counts no more). */
const SINCE =
  sql<Date>`(select min(${messages.occurredAt}) from ${messages} where ${NOTE})`.mapWith(
    conversations.createdAt,
  );

/** The words of a note: after its prefix, and after the mark of a question without an answer. */
const AFTER_PREFIX = sql`substr(${messages.text}, ${AI_NOTE_PREFIX.length + 1}::int)`;
const WORDS = sql`case when starts_with(${AFTER_PREFIX}, ${AI_QUESTION_MARK}) then substr(${AFTER_PREFIX}, ${AI_QUESTION_MARK.length + 1}::int) else ${AFTER_PREFIX} end`;

/** The words of the oldest of them, cut to TODAY_QUESTION_MAX with «…». */
const QUESTION = sql<
  string | null
>`(select case when length(${WORDS}) > ${TODAY_QUESTION_MAX}::int then left(${WORDS}, ${TODAY_QUESTION_MAX - 1}::int) || '…' else ${WORDS} end from ${messages} where ${NOTE} order by ${messages.occurredAt}, ${messages.id} limit 1)`;

export const aiQuestionQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, WAITING, SINCE, {
    cause: sql<TodayCause>`'ai_question'`,
    question: QUESTION,
  });

/**
 * The AI told the customer a manager will answer a point (stage 10, part 90: `find_facts` found
 * nothing in the sources, or `note_for_manager` — a discount, a form of entry) and goes on with the
 * conversation: the customer waits for a manager's answer — until a manager answers in the
 * conversation, its mode changes or a manager takes the question off («Снять вопрос», stage 10,
 * part 103). Within CASE_WINDOW_DAYS, as an old word is no task any more.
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
