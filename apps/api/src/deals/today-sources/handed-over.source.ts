import type { TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import {
  AI_OFF_NOTES,
  AI_ON_MARK,
  MANAGER_NOTE_PREFIX,
  TAKEN_WITH_QUESTIONS,
} from '../../conversations/system-notes.js';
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

/** A note of the system of the conversation at the change of its mode or after it. */
const NOTE_SINCE_CHANGE = sql`${messages.conversationId} = ${conversations.id} and ${messages.author} = 'system' and ${messages.occurredAt} >= ${conversations.modeChangedAt}`;

/**
 * A manager changed it himself (stage 10, part 103): took the conversation («Взять»), set or cleared
 * «AI не отвечает этому клиенту» — no hand-over of the AI.
 */
const BY_MANAGER = sql`exists (select 1 from ${messages} where ${NOTE_SINCE_CHANGE} and starts_with(${messages.text}, ${MANAGER_NOTE_PREFIX}) and right(${messages.text}, ${TAKEN_WITH_QUESTIONS.length}::int) <> ${TAKEN_WITH_QUESTIONS} and strpos(${messages.text}, ${AI_ON_MARK}) = 0)`;

/** It went to the managers as the AI does not answer the customer, the number or Instagram. */
const AI_OFF = sql`exists (select 1 from ${messages} where ${NOTE_SINCE_CHANGE} and ${messages.text} in (${sql.join(
  AI_OFF_NOTES.map((text) => sql`${text}`),
  sql`, `,
)}))`;

/*
 * Mode `human` and no message of a manager since the change — a message
 * that did not go is not an answer. `>=` on purpose: a message from the phone moves the mode at its
 * own time. Stage 10, part 57: the holder of the customer is not a condition — the bot hands over a customer
 * who has a holder too; to whom the case is shown is the audience's (the holder's «Мои», nobody's
 * customer to everyone, everything in `scope=all`). A customer who waits is `customer_waiting`.
 * Stage 10, part 103: not a change a manager made, and within CASE_WINDOW_DAYS of the change.
 */
const HANDED_OVER = sql`${conversations.status} = 'open' and ${conversations.mode} = 'human' and ${conversations.modeChangedAt} is not null and ${withinWindow(sql`${conversations.modeChangedAt}`)} and not exists (select 1 from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.author} = 'manager' and ${messages.status} not in ('failed', 'cancelled') and ${messages.occurredAt} >= ${conversations.modeChangedAt}) and not ${BY_MANAGER}`;

const SINCE = sql<Date>`${conversations.modeChangedAt}`.mapWith(conversations.createdAt);

const CAUSE = sql<TodayCause>`case when ${AI_OFF} then 'ai_off' else 'handed_over' end`;

export const handedOverQuery = (db: Db, audience: TodayAudience, limit: number) =>
  conversationRowsQuery(db, audience, limit, HANDED_OVER, SINCE, { cause: CAUSE });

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
