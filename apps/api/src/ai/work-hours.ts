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

/** Bishkek's offset from UTC: +06:00 all year (no summer time since 2005), as bishkekDayStart. */
const BISHKEK_OFFSET_MS = 6 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
/** Minutes since midnight of `HH:MM`. */
const minutesOf = (time: string): number =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * How much of the time from `from` to `to` lies within the hours of work (`business.workHours`,
 * by Bishkek time), in milliseconds; 0 when `to` is not later. Day by day in Bishkek: a day of work
 * gives the part of `from`–`to` within its hours (stage 6, part 5: the silence of the watchdog on
 * the working number counts only the hours of work).
 */
export function workTimeBetween(hours: WorkHours, from: Date, to: Date): number {
  const start = minutesOf(hours.from) * 60_000;
  const end = minutesOf(hours.to) * 60_000;
  let total = 0;
  // The days in Bishkek since 1970, from the day of `from`; `midnight` — when each begins.
  const first = Math.floor((from.getTime() + BISHKEK_OFFSET_MS) / DAY_MS);
  for (let day = first; day * DAY_MS - BISHKEK_OFFSET_MS < to.getTime(); day += 1) {
    const midnight = day * DAY_MS - BISHKEK_OFFSET_MS;
    // 1970-01-01 was a Thursday (4).
    const weekday = ((day + 3) % 7) + 1;
    if (!hours.days.includes(weekday)) continue;
    const begins = Math.max(midnight + start, from.getTime());
    const ends = Math.min(midnight + end, to.getTime());
    if (ends > begins) total += ends - begins;
  }
  return total;
}

/**
 * What the AI tells a customer of the manager's answer once a lead is made (spec, section 7
 * «Заявка»: «срок ответа по часам работы»): the text for the hours of work or the one for outside
 * them (`business.replyPromise`), by Bishkek time now.
 */
export function replyPromiseAt(hours: WorkHours, promise: ReplyPromise, now: Date): string {
  return isWorkTime(hours, now) ? promise.workHours : promise.offHours;
}
