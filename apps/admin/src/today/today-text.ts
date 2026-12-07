import type { TodayItem } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { TIME_ZONE } from '../format.js';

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
  'kind' | 'since' | 'attention' | 'paymentDueOn' | 'reminder'
>;

/** Whole days from today to the due date, in Bishkek; below zero — overdue. */
function daysUntil(dueOn: string, now: number): number {
  return Math.round((Date.parse(dueOn) - Date.parse(dayInBishkek.format(now))) / DAY);
}

function paymentReason(item: Reasoned, now: number, t: TFunction<'deals'>): string {
  if (item.paymentDueOn === null) {
    return t('today.reasons.noDueDate', { time: elapsedText(item.since, now, t) });
  }
  const days = daysUntil(item.paymentDueOn, now);
  if (days === 0) return t('today.reasons.dueToday');
  if (days === 1) return t('today.reasons.dueTomorrow');
  const within = t('today.time.days', { count: Math.abs(days) });
  return days < 0
    ? t('today.reasons.overdue', { days: within })
    : t('today.reasons.dueIn', { days: within });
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
      return item.attention === null
        ? t('today.reasons.waiting', { time })
        : `${common(`conversations.attention.${item.attention}`)}, ${time}`;
    case 'handed_over':
      return t('today.reasons.handedOver', { time });
    case 'deal_stuck':
      return t('today.reasons.stuck', { time });
    case 'payment_due':
      return paymentReason(item, now, t);
    case 'reminder':
      return reminderReason(item, now, t);
  }
}

/** A reminder (stage 10, part 46): its day — today, or how long overdue. */
function reminderReason(item: Reasoned, now: number, t: TFunction<'deals'>): string {
  if (item.reminder === null) return t('today.reasons.reminderToday');
  const days = daysUntil(item.reminder.on, now);
  return days >= 0
    ? t('today.reasons.reminderToday')
    : t('today.reasons.reminderOverdue', { days: t('today.time.days', { count: -days }) });
}
