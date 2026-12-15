import { followUpToday, type TodayItem } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { TIME_ZONE } from '../format.js';
import { followUpLine, lineOfReminder } from '../follow-ups/follow-up-text.js';

const MINUTE = 60_000;
const DAY = 86_400_000;

/** A time as «12 мин», «3 ч», «2 дня». */
export function elapsedText(since: string, now: number, t: TFunction<'deals'>): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / MINUTE));
  if (minutes < 1) return t('today.time.now');
  if (minutes < 60) return t('today.time.minutes', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('today.time.hours', { count: hours });
  return t('today.time.days', { count: Math.floor(hours / 24) });
}

const dayInBishkek = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

/** What a reason is told from: a case of «Сегодня», or the case of a row of the CRM page. */
export type Reasoned = Pick<
  TodayItem,
  'kind' | 'since' | 'attention' | 'paymentDueOn' | 'reminder' | 'cause' | 'question'
>;

/** Whole days from today to the due date, in Bishkek; below zero — overdue. */
function daysUntil(dueOn: string, now: number): number {
  return Math.round((Date.parse(dueOn) - Date.parse(dayInBishkek.format(now))) / DAY);
}

/**
 * A payment by its due date: today, tomorrow, in N days, overdue. Without a date — a booking with
 * none, without the time (stage 10, part 103: the line of a payment under another case).
 */
export function paymentDueText(
  paymentDueOn: string | null,
  now: number,
  t: TFunction<'deals'>,
): string {
  if (paymentDueOn === null) return t('today.reasons.noDueDateAny');
  const days = daysUntil(paymentDueOn, now);
  if (days === 0) return t('today.reasons.dueToday');
  if (days === 1) return t('today.reasons.dueTomorrow');
  const within = t('today.time.days', { count: Math.abs(days) });
  return days < 0
    ? t('today.reasons.overdue', { days: within })
    : t('today.reasons.dueIn', { days: within });
}

function paymentReason(item: Reasoned, now: number, t: TFunction<'deals'>): string {
  if (item.paymentDueOn === null) {
    return t('today.reasons.noDueDate', { time: elapsedText(item.since, now, t) });
  }
  return paymentDueText(item.paymentDueOn, now, t);
}

/**
 * A customer who waits, by where the case comes from (stage 10, part 103 — the owner: «про ждет
 * ответа непонятно кто и кого»): the customer wrote, the bot waits for a manager's answer, the
 * answer did not go; a mark of the AI or why it will not answer — «Клиент ждёт: …». An API before
 * the part sends no cause: the mark, or «Клиент написал».
 */
function waitingReason(
  item: Reasoned,
  time: string,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  switch (item.cause) {
    case 'ai_question':
      return item.question === null || item.question === undefined || item.question === ''
        ? t('today.reasons.questionAny', { time })
        : t('today.reasons.question', { question: item.question, time });
    case 'reply_failed':
      return t('today.reasons.failed', { time });
    case 'customer_wrote':
      return t('today.reasons.waiting', { time });
    default:
      return item.attention === null
        ? t('today.reasons.waiting', { time })
        : t('today.reasons.marked', {
            mark: common(`conversations.attention.${item.attention}`),
            time,
          });
  }
}

/** Why a case is in the queue, in words. */
export function reasonText(
  item: Reasoned,
  now: number,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  const time = elapsedText(item.since, now, t);
  switch (item.kind) {
    case 'customer_waiting':
      return waitingReason(item, time, t, common);
    case 'handed_over':
      return item.cause === 'ai_off'
        ? t('today.reasons.aiOff', { time })
        : t('today.reasons.handedOver', { time });
    case 'deal_stuck':
      return t('today.reasons.stuck', { time });
    case 'payment_due':
      return paymentReason(item, now, t);
    case 'reminder':
      return reminderReason(item, now, t, common);
  }
}

/**
 * A follow-up (stage 10, part 107): «Обещал написать сегодня», «Думает с 12.12», «Молчит 3 дня»; of
 * an API before the part — a reminder of a deal (part 46): its day, today or how long overdue.
 */
function reminderReason(
  item: Reasoned,
  now: number,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  if (item.reminder?.reason !== undefined) {
    return followUpLine(lineOfReminder(item.reminder, now), followUpToday(new Date(now)), common);
  }
  if (item.reminder === null) return t('today.reasons.reminderToday');
  const days = daysUntil(item.reminder.on, now);
  return days >= 0
    ? t('today.reasons.reminderToday')
    : t('today.reasons.reminderOverdue', { days: t('today.time.days', { count: -days }) });
}
