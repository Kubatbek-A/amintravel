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
 * The mark in the text for outside the hours of work (`business.replyPromise`, offHours) the code
 * puts the next opening in place of (stage 10, part 55): «сегодня после 10:00», «завтра после
 * 10:00», «в понедельник после 10:00».
 */
export const REPLY_WHEN_MARK = '{когда}';
/**
 * The last minutes of a day of work the promise of the hours of work is not given in (stage 10,
 * part 55: the owner — «15 минут»; at 17:55 a manager would not keep it): the next opening instead.
 */
export const LAST_WORK_MINUTES = 15;
/** «в понедельник», … by the ISO number of the day. */
const ON_DAY: Readonly<Record<number, string>> = {
  1: 'в понедельник',
  2: 'во вторник',
  3: 'в среду',
  4: 'в четверг',
  5: 'в пятницу',
  6: 'в субботу',
  7: 'в воскресенье',
};

/**
 * When the managers next begin to work after `now`, in words (stage 10, part 55): today, before
 * the work begins — «сегодня после 10:00»; the next day of work tomorrow — «завтра после 10:00»;
 * later — its weekday, «в понедельник после 10:00». The time is `from` of `business.workHours`, the
 * days Bishkek's. A day of work whose hours are over, or end within LAST_WORK_MINUTES, is passed.
 */
export function nextOpeningWords(hours: WorkHours, now: Date): string {
  const start = minutesOf(hours.from);
  const local = now.getTime() + BISHKEK_OFFSET_MS;
  const today = Math.floor(local / DAY_MS);
  const minute = Math.floor((local - today * DAY_MS) / 60_000);
  const weekdayOf = (day: number) => ((day + 3) % 7) + 1;
  const after = `после ${hours.from}`;
  if (hours.days.includes(weekdayOf(today)) && minute < start) return `сегодня ${after}`;
  for (let ahead = 1; ahead <= 7; ahead += 1) {
    const weekday = weekdayOf(today + ahead);
    if (!hours.days.includes(weekday)) continue;
    return ahead === 1 ? `завтра ${after}` : `${ON_DAY[weekday]} ${after}`;
  }
  // Not reached: the setting has a day of work at least.
  return after;
}

/**
 * What the AI tells a customer of the manager's answer once a lead is made (spec, section 7
 * «Заявка»: «срок ответа по часам работы»): the text for the hours of work, or the one for outside
 * them (`business.replyPromise`), by Bishkek time now. Stage 10, part 55: in the last
 * LAST_WORK_MINUTES of a day of work — the one for outside them; its REPLY_WHEN_MARK is the next
 * opening (nextOpeningWords), a text without it (saved before) goes as it is.
 */
export function replyPromiseAt(hours: WorkHours, promise: ReplyPromise, now: Date): string {
  const soon = new Date(now.getTime() + LAST_WORK_MINUTES * 60_000 - 1);
  if (isWorkTime(hours, now) && isWorkTime(hours, soon)) return promise.workHours;
  return promise.offHours.replaceAll(REPLY_WHEN_MARK, nextOpeningWords(hours, now));
}
