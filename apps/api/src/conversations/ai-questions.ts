import { type SQL, sql } from 'drizzle-orm';
import { conversations, messages } from '../db/schema.js';
import { AI_NOTE_PREFIX, AI_QUESTION_PREFIX, QUESTIONS_DISMISSED_PREFIX } from './system-notes.js';

/**
 * A note of the AI for the manager that waits (stage 10, part 90 — the owner, 2026-12-10:
 * «менеджер получил только пометки. Фактически вопросы клиента повисли»): a note beginning with
 * `prefix` after a manager last answered in the conversation (a message of a manager that went or
 * goes), after its mode last changed — a manager took it or gave it back — and after a manager last
 * took the questions off («Снять вопрос», stage 10, part 103). Of the conversation of the row of
 * `conversations` the query is about.
 */
export function openNote(prefix: string): SQL {
  return sql`${messages.conversationId} = ${conversations.id} and ${messages.author} = 'system' and starts_with(${messages.text}, ${prefix}) and ${messages.occurredAt} > greatest(coalesce(${conversations.modeChangedAt}, '-infinity'::timestamptz), coalesce((select max(m2.occurred_at) from ${messages} m2 where m2.conversation_id = ${conversations.id} and m2.author = 'manager' and m2.status not in ('failed', 'cancelled')), '-infinity'::timestamptz), coalesce((select max(m3.occurred_at) from ${messages} m3 where m3.conversation_id = ${conversations.id} and m3.author = 'system' and starts_with(m3.text, ${QUESTIONS_DISMISSED_PREFIX})), '-infinity'::timestamptz))`;
}

/** Any note of the AI for the manager, waiting (note_for_manager, find_facts). */
export const OPEN_NOTE = openNote(AI_NOTE_PREFIX);
/** A question of the customer the sources did not answer (find_facts), waiting. */
export const OPEN_QUESTION = openNote(AI_QUESTION_PREFIX);

/**
 * How many questions without an answer the conversation `conversationId` has open (a subquery);
 * `text` — only those in these very words.
 */
export function openQuestionsOf(conversationId: string, text?: string): SQL<number> {
  const same = text === undefined ? sql`` : sql` and ${messages.text} = ${text}`;
  return sql<number>`(select count(*)::int from ${messages} join ${conversations} on ${conversations.id} = ${messages.conversationId} where ${conversations.id} = ${conversationId} and ${OPEN_QUESTION}${same})`;
}

/** How many notes of the AI for the manager of any kind the conversation has open (a subquery). */
export function openNotesOf(conversationId: string): SQL<number> {
  return sql<number>`(select count(*)::int from ${messages} join ${conversations} on ${conversations.id} = ${messages.conversationId} where ${conversations.id} = ${conversationId} and ${OPEN_NOTE})`;
}
