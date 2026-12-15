import { formatPhoneNumber, type NotCustomerKind } from '@amin/contracts';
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
 * The longest note `note_for_manager` leaves without a handoff (stage 10, part 37a; part 42 — two
 * notes of 330 and 360 characters were refused at 300, a turn lost on each).
 */
export const AI_NOTE_MAX = 600;

/**
 * The note of the system the AI leaves the manager without handing the conversation over (stage 10,
 * part 37a; the task of 26.11, task 5: a question the knowledge base has no answer to, a discount
 * asked): the panel shows it, the AI goes on and does not read it.
 */
export function aiNoteText(note: string): string {
  return `AI оставил пометку для менеджера (диалог не передан): ${note}`;
}

/**
 * The mark of the note `find_facts` leaves when nothing in the sources answers the customer's
 * question (stage 10, part 90): after the words of `aiNoteText`. The queue «Сегодня» shows a
 * conversation of the AI with such a note after the last answer of a manager (AiQuestionSource),
 * and the second one hands the conversation over.
 */
export const AI_QUESTION_MARK = 'Вопрос клиента без ответа в источниках: ';

/** The note of a question without an answer (stage 10, part 90). */
export function aiQuestionText(question: string): string {
  return aiNoteText(`${AI_QUESTION_MARK}${question}`);
}

/** How every note of the AI for the manager begins (stage 10, part 90: the queue «Сегодня»). */
export const AI_NOTE_PREFIX = aiNoteText('');

/** How every note of a question without an answer begins (stage 10, part 90). */
export const AI_QUESTION_PREFIX = aiQuestionText('');

/**
 * How the note begins that takes the AI's waiting notes off («Снять вопрос», stage 10, part 103):
 * the notes before it wait no more (openNote); nothing goes to the customer, the mode stays.
 */
export const QUESTIONS_DISMISSED_PREFIX = 'Вопрос бота снят: ';

/** The note of «Снять вопрос»; `managerName` — of the manager who pressed it, when known. */
export function questionsDismissedText(managerName: string | null): string {
  const manager = managerName === null ? 'менеджер' : `менеджер ${managerName}`;
  return `${QUESTIONS_DISMISSED_PREFIX}${manager} решил, что ответ клиенту не нужен.`;
}

/**
 * How the AI hands a conversation to a manager (spec, section 7 «Передача менеджеру»): a lead was
 * made (`lead`), the AI called `handoff_to_human` (`asked`), the AI's turn failed twice in a row
 * (`ai_failed`, part 4). Its last reply carries it (OutgoingMessages).
 */
export type AiHandoff =
  | { reason: 'lead'; leadId: string; again?: boolean }
  | { reason: 'asked'; topic: HandoffTopic; summary: string; phone?: HandoffPhone }
  | { reason: 'ai_failed' };

/**
 * A number the customer wrote at a handoff that their card did not take (stage 10, part 28): the
 * note of the handoff shows it to the manager. `shared` — another customer has it; `other` — the
 * customer has another number. Only the note reads it: the logs and the events of the panel get
 * the reason of a handoff alone.
 */
export interface HandoffPhone {
  /** The stored form (normalizePhoneNumber). */
  number: string;
  kept: 'shared' | 'other';
}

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
      /** `taken`: a note of the AI for the manager waited — the customer waits still (part 103). */
      questions?: boolean;
    }
  | { reason: 'phone' }
  /**
   * «Не клиент» (stage 10, part 106): set by a manager (`kind` — what the contact is), or found by
   * a message or a turn of the AI (no kind: the conversation of the AI went to the managers); taken
   * away by a manager (`customer_again`).
   */
  | { reason: 'not_customer'; managerId: string | null; kind?: NotCustomerKind }
  | { reason: 'customer_again'; managerId: string | null }
  /**
   * «AI отвечает на этом номере» is off for the number of the conversation (stage 10, part 54);
   * «AI отвечает в Instagram» is off (part 85).
   */
  | { reason: 'number_ai_off' | 'instagram_ai_off' }
  /**
   * Not a change of who answers (stage 10, part 85): «AI отвечает клиентам» was switched off after
   * the AI queued its reply, which message.send cancelled (stopAiReplies).
   */
  | { reason: 'ai_disabled_reply' };

/**
 * How the note of `handoff_to_human` begins (stage 10, part 105: «Аналитика» counts the customers the
 * bot handed over by it).
 */
export const AI_HANDED_PREFIX = 'AI передал диалог менеджеру: ';

const TOPICS: Record<HandoffTopic, string> = {
  customer_asked: 'клиент просит менеджера',
  cannot_help: 'AI не может помочь',
  complaint: 'клиент недоволен',
  suppliers_failed: 'поставщики не отвечают',
  other: 'другая причина',
};

/** Why the card did not take the number of the note (stage 10, part 28). */
const PHONE_NOT_KEPT: Record<HandoffPhone['kept'], string> = {
  shared: 'номер есть у другого клиента, в карточку не записан',
  other: 'у клиента другой номер, в карточку не записан',
};

/** The kinds of «Не клиент» in the words of a note (stage 10, part 106). */
export const NOT_CUSTOMER_WORDS: Record<NotCustomerKind, string> = {
  partner: 'партнёр или поставщик',
  staff: 'сотрудник',
  personal: 'личный контакт',
  spam: 'спам',
  other: 'другое',
};

/**
 * The note of a conversation of the AI of a contact marked «Не клиент» that went to the managers
 * by a message or a turn (stage 10, part 106).
 */
const NOT_CUSTOMER_FOUND = 'Контакт отмечен «Не клиент» — бот не отвечает, диалог у менеджеров.';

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
      // A number the card did not take (stage 10, part 28): the manager sees it here.
      const phone =
        change.phone === undefined
          ? ''
          : `\nТелефон из диалога: ${formatPhoneNumber(change.phone.number)} (${PHONE_NOT_KEPT[change.phone.kept]})`;
      return `${AI_HANDED_PREFIX}${TOPICS[change.topic]}.${summary === '' ? '' : `\nКратко: ${summary}`}${phone}`;
    }
    case 'ai_failed':
      return 'AI дважды не смог ответить — диалог передан менеджеру.';
    case 'taken':
      return `${manager} взял диалог.${change.questions === true ? TAKEN_WITH_QUESTIONS : ''}`;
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
    case 'number_ai_off':
      return 'AI не отвечает на этом номере WhatsApp — диалог передан менеджерам.';
    case 'instagram_ai_off':
      return 'AI не отвечает в Instagram — диалог передан менеджерам.';
    case 'ai_disabled_reply':
      return 'AI выключен («AI отвечает клиентам») — его ответ клиенту не отправлен. Ответьте клиенту сами.';
    case 'ai_on':
      return `${manager} снял отметку «AI не отвечает этому клиенту»: диалог остаётся у менеджеров, «Вернуть AI» снова доступна.`;
    case 'not_customer':
      return change.kind === undefined
        ? NOT_CUSTOMER_FOUND
        : `${manager} отметил контакт: не клиент (${NOT_CUSTOMER_WORDS[change.kind]}) — бот не отвечает, сделки не открываются.`;
    case 'customer_again':
      return `${manager} снял отметку «Не клиент»: контакт снова в CRM. Диалог остаётся у менеджеров — «Вернуть AI», чтобы бот снова отвечал.`;
  }
}

/**
 * How a note of a manager's own action begins (stage 10, part 103): taking the conversation
 * («Менеджер … взял диалог.»), the mark «AI не отвечает этому клиенту» set or cleared by a manager.
 * After such a note at the change of the mode or later the conversation is no case of «Передан
 * менеджеру»: a manager has it in hand.
 */
export const MANAGER_NOTE_PREFIX = 'Менеджер';

/**
 * The end of the note of «Взять» while a note of the AI for the manager waited (stage 10, part 103):
 * the conversation stays «Передан менеджеру» until a manager answers.
 */
export const TAKEN_WITH_QUESTIONS = ' Вопрос бота ещё без ответа.';

/** The words of the note of a manager who cleared «AI не отвечает этому клиенту»: no change of the mode. */
export const AI_ON_MARK = 'снял отметку «AI не отвечает этому клиенту»';

/**
 * The notes of a conversation gone to the managers because the AI does not answer there — the
 * customer (by the list of the regular customers, a merge, a turn), the number of WhatsApp,
 * Instagram (stage 10, part 103: «Бот здесь не отвечает, ответа ещё нет»).
 */
export const AI_OFF_NOTES: readonly string[] = [
  noteText({ reason: 'ai_off', managerId: null }, null),
  noteText({ reason: 'number_ai_off' }, null),
  noteText({ reason: 'instagram_ai_off' }, null),
  // Stage 10, part 106: a contact marked «Не клиент».
  noteText({ reason: 'not_customer', managerId: null }, null),
];

/**
 * The note of a conversation the bot handed over as its turn failed twice (stage 10, part 105:
 * «Бот передал менеджеру» with the notes beginning with AI_HANDED_PREFIX; a hand-over after a lead
 * is the bot's lead, not among them).
 */
export const AI_FAILED_NOTE = noteText({ reason: 'ai_failed' }, null);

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
  await addNote(tx, conversationId, noteText(change, managerName), at);
}

/**
 * Writes a note of the system with this text in the conversation, in the caller's transaction: ours,
 * `received`, never sent, not read by the AI. `at` — its time; the transaction's otherwise.
 */
export async function addNote(
  tx: Tx,
  conversationId: string,
  text: string,
  at?: Date,
): Promise<void> {
  await tx.insert(messages).values({
    conversationId,
    channel: sql`(select ${conversations.channel} from ${conversations} where ${conversations.id} = ${conversationId})`,
    direction: 'out',
    author: 'system',
    type: 'text',
    text,
    status: 'received',
    occurredAt: at ?? sql`now()`,
  });
}
