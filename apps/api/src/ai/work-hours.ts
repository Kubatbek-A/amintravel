import type { ReplyPromise, WorkHours } from '@amin/contracts';

/** The time zone of the agency: its hours of work are Bishkek's. */
const TIME_ZONE = 'Asia/Bishkek';
/** ISO numbers of the days as `Intl` names them in English. */
const WEEKDAYS: Readonly<Record<string, number>> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};
const CLOCK = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Whether `now` is within the hours of work (`business.workHours`): a day of work, `from` ≤ time < `to`. */
export function isWorkTime(hours: WorkHours, now: Date): boolean {
  const parts = CLOCK.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((one) => one.type === type)?.value ?? '';
  const day = WEEKDAYS[part('weekday')];
  const time = `${part('hour')}:${part('minute')}`;
  return day !== undefined && hours.days.includes(day) && time >= hours.from && time < hours.to;
}

/**
 * What the AI tells a customer of the manager's answer once a lead is made (spec, section 7
 * «Заявка»: «срок ответа по часам работы»): the text for the hours of work or the one for outside
 * them (`business.replyPromise`), by Bishkek time now.
 */
export function replyPromiseAt(hours: WorkHours, promise: ReplyPromise, now: Date): string {
  return isWorkTime(hours, now) ? promise.workHours : promise.offHours;
}
