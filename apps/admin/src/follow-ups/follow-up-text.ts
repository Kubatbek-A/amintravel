import {
  daysBetween,
  type FollowUpEvent,
  FollowUpErrorCode,
  type FollowUpReason,
  type FollowUpRow,
  followUpToday,
  nextWeekday,
  shiftDay,
  type TodayReminder,
} from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { priceText } from '../search/search-text.js';

/*
 * The words of the follow-ups (stage 10, part 107): why and since when — «Обещал написать сегодня»,
 * «Думает с 12.12», «Молчит 3 дня» — what the customer was offered, the history, the quick days.
 */

/** `2026-12-15` → `15.12`. */
export const shortDay = (day: string): string => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/** Whole days from a time to `today`, both in Bishkek; never below zero. */
export function daysSince(iso: string, today: string): number {
  return Math.max(0, daysBetween(followUpToday(new Date(iso)), today));
}

/** What the line of a follow-up is told from. */
export interface LineOf {
  reason: FollowUpReason;
  dueOn: string;
  dueTime: string | null;
  setAt: string;
  approx: boolean;
}

/** The follow-up of a case of the queue as a line: an API before the part — a manager's reminder. */
export function lineOfReminder(reminder: TodayReminder, now: number): LineOf {
  return {
    reason: reminder.reason ?? 'manager',
    dueOn: reminder.on,
    dueTime: reminder.time ?? null,
    setAt: reminder.setAt ?? new Date(now).toISOString(),
    approx: reminder.approx ?? false,
  };
}

/** Why and since when, with «примерно», the time and how long overdue. */
export function followUpLine(item: LineOf, today: string, t: TFunction): string {
  const days = (count: number) => t('followUps.days', { count });
  const main = (() => {
    switch (item.reason) {
      case 'thinking':
        return t('followUps.lines.thinking', {
          date: shortDay(followUpToday(new Date(item.setAt))),
        });
      case 'will_write':
        return item.dueOn === today
          ? t('followUps.lines.willWriteToday')
          : t('followUps.lines.willWriteOn', { date: shortDay(item.dueOn) });
      case 'silent':
        return t('followUps.lines.silent', { days: days(daysSince(item.setAt, today)) });
      case 'manager':
        return item.dueOn === today
          ? t('followUps.lines.managerToday')
          : t('followUps.lines.managerOn', { date: shortDay(item.dueOn) });
    }
  })();
  const overdue = daysBetween(item.dueOn, today);
  return [
    main,
    ...(item.approx ? [t('followUps.approx')] : []),
    ...(item.dueTime === null ? [] : [t('followUps.at', { time: item.dueTime })]),
    ...(overdue > 0 ? [t('followUps.overdue', { days: days(overdue) })] : []),
  ].join(' · ');
}

/** What the customer was offered: the hotel, the date and the nights, the price. */
export function offerText(offer: NonNullable<FollowUpRow['offer']>, t: TFunction): string {
  const parts = [
    offer.hotel,
    offer.checkIn === null ? '' : shortDay(offer.checkIn),
    offer.nights === null ? '' : t('followUps.nights', { count: offer.nights }),
    offer.price === null || offer.currency === null ? '' : priceText(offer.price, offer.currency),
  ].filter((part) => part !== '');
  return t(`followUps.offer.${offer.source}`, { text: parts.join(' · ') });
}

/** The quick days of a new follow-up: tomorrow, in three days, in a week, on Monday. */
export const QUICK_DAYS = ['tomorrow', 'in3', 'week', 'monday'] as const;
export type QuickDay = (typeof QUICK_DAYS)[number];

export function quickDay(kind: QuickDay, today: string): string {
  switch (kind) {
    case 'tomorrow':
      return shiftDay(today, 1);
    case 'in3':
      return shiftDay(today, 3);
    case 'week':
      return shiftDay(today, 7);
    case 'monday':
      return nextWeekday(today, 1);
  }
}

/** «+1 день», «+3 дня»: after its own day, or after today if that is past. */
export function shiftedDay(dueOn: string, today: string, days: number): string {
  return shiftDay(dueOn > today ? dueOn : today, days);
}

/** One entry of the history: who did what to which follow-up. */
export function historyLine(event: FollowUpEvent, t: TFunction): string {
  const who =
    event.manager?.name ??
    (event.actor === 'manager' ? t('followUps.who.manager') : t(`followUps.who.${event.actor}`));
  const reason = event.reason === null ? '' : t(`followUps.reasons.${event.reason}`);
  const date = event.dueOn === null ? '' : shortDay(event.dueOn);
  switch (event.kind) {
    case 'created':
      return t('followUps.history.created', { who, reason, date });
    case 'changed':
      return event.fromDueOn === null
        ? t('followUps.history.changed', { who, reason })
        : t('followUps.history.moved', { who, reason, from: shortDay(event.fromDueOn), date });
    case 'done':
      return t('followUps.history.done', {
        who,
        reason,
        outcome: event.outcome === null ? '' : t(`followUps.outcomes.${event.outcome}`),
      });
    case 'deleted':
      return t('followUps.history.deleted', { who, reason });
  }
}

/** The text of a refused change of a follow-up. */
export function followUpErrorMessage(error: unknown, t: TFunction): string {
  const codes: [string, string][] = [
    [FollowUpErrorCode.badDay, 'followUps.errors.badDay'],
    [FollowUpErrorCode.done, 'followUps.errors.done'],
    [FollowUpErrorCode.forbidden, 'followUps.errors.forbidden'],
    [FollowUpErrorCode.notCustomer, 'followUps.errors.notCustomer'],
    [FollowUpErrorCode.customerErased, 'followUps.errors.erased'],
    [FollowUpErrorCode.managerUnknown, 'followUps.errors.managerUnknown'],
    [FollowUpErrorCode.notFound, 'followUps.errors.notFound'],
  ];
  const found = codes.find(([code]) => isApiRequestError(error, code));
  return found === undefined ? errorMessage(error, t) : t(found[1] as 'followUps.errors.done');
}
