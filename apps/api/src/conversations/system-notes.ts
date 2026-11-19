import { eq, sql } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import { conversations, managers, messages } from '../db/schema.js';

/** Why the AI hands a conversation to a manager, as `handoff_to_human` names it. */
export const HANDOFF_TOPICS = [
  'customer_asked',
  'cannot_help',
  'complaint',
  'suppliers_failed',
  'other',
] as const;
export type HandoffTopic = (typeof HANDOFF_TOPICS)[number];
/** The longest summary of the conversation `handoff_to_human` leaves for the manager. */
export const HANDOFF_SUMMARY_MAX = 500;

/**
 * How the AI hands a conversation to a manager (spec, section 7 «Передача менеджеру»): a lead was
 * made (`lead`), the AI called `handoff_to_human` (`asked`), the AI's turn failed twice in a row
 * (`ai_failed`, part 4). Its last reply carries it (OutgoingMessages).
 */
export type AiHandoff =
  | { reason: 'lead'; leadId: string; again?: boolean }
  | { reason: 'asked'; topic: HandoffTopic; summary: string }
  | { reason: 'ai_failed' };

/**
 * A change of who answers a conversation, as its note tells it: the AI handing it over, a manager
 * taking it (`taken`), giving it back to the AI (`returned`) or answering in the panel
 * (`manager_reply`), a message from the phone (`phone`); «AI не отвечает этому клиенту» set
 * (`ai_off`: by a manager, or — `managerId` null — by the list of the regular customers, a merge, a
 * turn that found it) or cleared (`ai_on`) — stage 10, part 20.
 */
export type ModeChange =
  | AiHandoff
  | {
      reason: 'taken' | 'returned' | 'manager_reply' | 'ai_off' | 'ai_on';
      managerId: string | null;
    }
  | { reason: 'phone' };

const TOPICS: Record<HandoffTopic, string> = {
  customer_asked: 'клиент просит менеджера',
  cannot_help: 'AI не может помочь',
  complaint: 'клиент недоволен',
  suppliers_failed: 'поставщики не отвечают',
  other: 'другая причина',
};

/** The text of the note of a change; `managerName` — of the manager who made it, when known. */
export function noteText(change: ModeChange, managerName: string | null): string {
  const manager = managerName === null ? 'Менеджер' : `Менеджер ${managerName}`;
  switch (change.reason) {
    case 'lead':
      return change.again === true
        ? 'Клиент снова выбрал предложение, по которому уже есть заявка, — диалог передан менеджеру.'
        : 'Создана заявка — диалог передан менеджеру.';
    case 'asked': {
      const summary = change.summary.trim();
      return `AI передал диалог менеджеру: ${TOPICS[change.topic]}.${summary === '' ? '' : `\nКратко: ${summary}`}`;
    }
    case 'ai_failed':
      return 'AI дважды не смог ответить — диалог передан менеджеру.';
    case 'taken':
      return `${manager} взял диалог.`;
    case 'returned':
      return managerName === null ? 'Диалог возвращён AI.' : `${manager} вернул диалог AI.`;
    case 'manager_reply':
      return `${manager} ответил клиенту — диалог передан менеджеру.`;
    case 'phone':
      return 'Ответ с телефона — диалог передан менеджеру.';
    case 'ai_off':
      return managerName === null
        ? 'AI не отвечает этому клиенту — диалог передан менеджерам.'
        : `${manager} отметил: AI не отвечает этому клиенту — диалог ведут менеджеры.`;
    case 'ai_on':
      return `${manager} снял отметку «AI не отвечает этому клиенту»: диалог остаётся у менеджеров, «Вернуть AI» снова доступна.`;
  }
}

/**
 * Writes the note of the system of a change of who answers the conversation (spec, section 7: every
 * change of the mode is written in the conversation), in the caller's transaction, which holds the
 * conversation's row. A note is ours: `received`, never sent (migration 0024), and the AI does not
 * read it (AiContextBuilder). `at` — its time: a message from the phone's, so the note follows it;
 * the transaction's otherwise.
 */
export async function addModeNote(
  tx: Tx,
  conversationId: string,
  change: ModeChange,
  at?: Date,
): Promise<void> {
  let managerName: string | null = null;
  if ('managerId' in change && change.managerId !== null) {
    const [manager] = await tx
      .select({ name: managers.name })
      .from(managers)
      .where(eq(managers.id, change.managerId));
    managerName = manager?.name ?? null;
  }
  await tx.insert(messages).values({
    conversationId,
    channel: sql`(select ${conversations.channel} from ${conversations} where ${conversations.id} = ${conversationId})`,
    direction: 'out',
    author: 'system',
    type: 'text',
    text: noteText(change, managerName),
    status: 'received',
    occurredAt: at ?? sql`now()`,
  });
}
