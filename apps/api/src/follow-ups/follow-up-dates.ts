import {
  daysBetween,
  FOLLOW_UP_BOT_DAYS_MAX,
  FOLLOW_UP_THINKING_DAYS,
  FOLLOW_UP_UNCLEAR_DAYS,
  type FollowUpReason,
  monthEnd,
  nextWeekday,
  shiftDay,
  shiftMonths,
  weekdayOf,
} from '@amin/contracts';

/*
 * The day of a follow-up out of the customer's words (stage 10, part 107 — the owner: «напишу
 * позже или через три дня»): the code counts it by the days of Bishkek, never the model — the
 * model passes the words and, if it understood them, a date (a date of the model alone is «about
 * then»). The rules of the dates of the agency: the salary comes on the 5th and the 20th (the day
 * after — the 6th, the 21st); the holidays of the New Year end on the 10th of January, of Nooruz on
 * the 23rd of March.
 */

/** A day, and whether it was worked out of vague words (`approx`: «после зарплаты»). */
export interface FollowUpDay {
  dueOn: string;
  approx: boolean;
}

/** A word on its own: not a part of another (`ср` is not in `срок`). */
const word = (source: string): RegExp => new RegExp(`(?<!\\p{L})(?:${source})(?!\\p{L})`, 'u');

const COUNTS: Record<string, number> = {
  один: 1,
  одну: 1,
  одного: 1,
  два: 2,
  две: 2,
  пару: 2,
  три: 3,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  десять: 10,
};

const WEEKDAYS: readonly (readonly [RegExp, number])[] = [
  [word('понедельник\\p{L}*|пн'), 1],
  [word('вторник\\p{L}*|вт'), 2],
  [word('сред(?:а|е|у|ы|ам)|ср'), 3],
  [word('четверг\\p{L}*|чт'), 4],
  [word('пятниц\\p{L}*|пт'), 5],
  [word('суббот\\p{L}*|сб'), 6],
  [word('воскресень\\p{L}*|вс'), 7],
];

/** The months by the first letters of their names (январ-, феврал-, …). */
const MONTHS: readonly string[] = [
  'январ',
  'феврал',
  'март',
  'апрел',
  'ма[йя]',
  'июн',
  'июл',
  'август',
  'сентябр',
  'октябр',
  'ноябр',
  'декабр',
];

/** `YYYY-MM-DD` of a year, a month (1…12) and a day, the day held to the month's last. */
function dayOf(year: number, month: number, day: number): string {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const last = Number(monthEnd(first).slice(8, 10));
  return `${first.slice(0, 8)}${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** The day `day` of the month of `today` if not past, else of the next month. */
function nextDayOfMonth(today: string, day: number): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const here = dayOf(year, month, day);
  if (here >= today) return here;
  const next = shiftMonths(`${today.slice(0, 7)}-01`, 1);
  return dayOf(Number(next.slice(0, 4)), Number(next.slice(5, 7)), day);
}

/** The day and month (1…12) in the year of `today`, else of the next year if past. */
function nextDate(today: string, month: number, day: number): string {
  const year = Number(today.slice(0, 4));
  const here = dayOf(year, month, day);
  return here >= today ? here : dayOf(year + 1, month, day);
}

/** A count: digits or a word (`три`, `пару`); none — one. */
function countOf(text: string | undefined): number | null {
  if (text === undefined || text === '') return 1;
  if (/^\d{1,4}$/.test(text)) return Number(text);
  return COUNTS[text] ?? null;
}

const exact = (dueOn: string): FollowUpDay => ({ dueOn, approx: false });
const about = (dueOn: string): FollowUpDay => ({ dueOn, approx: true });

/** «Через три дня», «через неделю», «через месяц»: null — no such words. */
function after(text: string, today: string): FollowUpDay | null {
  if (/через\s+пол\s*года/u.test(text)) return about(shiftDay(today, FOLLOW_UP_BOT_DAYS_MAX));
  if (/через\s+несколько\s+(?:дн|сут)/u.test(text)) return about(shiftDay(today, 3));
  const found = /через\s+(?:(\d+|[а-я]+)\s+)?(дн|ден|сут|недел|месяц|мес)/u.exec(text);
  if (found === null) return null;
  const count = countOf(found[1]);
  if (count === null) return null;
  switch (found[2]) {
    case 'недел':
      return exact(shiftDay(today, 7 * count));
    case 'месяц':
    case 'мес':
      return about(shiftMonths(today, count));
    default:
      return exact(shiftDay(today, count));
  }
}

/**
 * The day the words name, counted from `today` (`YYYY-MM-DD` in Bishkek); null — they name none
 * («потом», «позже»).
 */
export function dayOfWords(words: string, today: string): FollowUpDay | null {
  const text = words.toLowerCase().replaceAll('ё', 'е');
  const month = Number(today.slice(5, 7));
  const date = Number(today.slice(8, 10));

  const numeric =
    /(?<!\d)(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4}))?(?!\d|\s*(?:дн|ден|сут|недел|мес|год|час))/u.exec(
      text,
    );
  if (numeric !== null) {
    const [day, inMonth] = [Number(numeric[1]), Number(numeric[2])];
    if (day >= 1 && day <= 31 && inMonth >= 1 && inMonth <= 12) {
      if (numeric[3] === undefined) return exact(nextDate(today, inMonth, day));
      const year = Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]);
      return exact(dayOf(year, inMonth, day));
    }
  }
  const named = new RegExp(`(?<!\\d)(\\d{1,2})\\s+(${MONTHS.join('|')})`, 'u').exec(text);
  if (named !== null) {
    const inMonth = MONTHS.findIndex((name) => new RegExp(`^${name}`, 'u').test(named[2]!)) + 1;
    const day = Number(named[1]);
    if (day >= 1 && day <= 31 && inMonth >= 1) return exact(nextDate(today, inMonth, day));
  }
  const ofMonth = /(?<!\d)(\d{1,2})\s*(?:-?(?:го|ого|е|му)(?!\p{L})|числ)/u.exec(text);
  if (ofMonth !== null) {
    const day = Number(ofMonth[1]);
    if (day >= 1 && day <= 31) return exact(nextDayOfMonth(today, day));
  }
  if (/послезавтра/u.test(text)) return exact(shiftDay(today, 2));
  if (/завтра/u.test(text)) return exact(shiftDay(today, 1));
  const later = after(text, today);
  if (later !== null) return later;
  if (/на\s+днях/u.test(text)) return about(shiftDay(today, 3));
  if (/зарплат|(?<!\p{L})зп(?!\p{L})|аванс/u.test(text)) {
    const sixth = nextDayOfMonth(shiftDay(today, 1), 6);
    const twentyFirst = nextDayOfMonth(shiftDay(today, 1), 21);
    return about(sixth < twentyFirst ? sixth : twentyFirst);
  }
  if (/нов(?:ого|ый)\s+год|(?<!\p{L})нг(?!\p{L})|праздник/u.test(text)) {
    const newYear = /нов(?:ого|ый)\s+год|(?<!\p{L})нг(?!\p{L})/u.test(text);
    if (newYear || (month === 12 && date >= 15) || (month === 1 && date <= 10)) {
      return about(nextDate(shiftDay(today, 1), 1, 11));
    }
    if (month === 3 && date <= 23) return about(nextDate(today, 3, 24));
    return about(shiftDay(today, FOLLOW_UP_UNCLEAR_DAYS));
  }
  if (/следующ\p{L}*\s+недел|на\s+той\s+недел/u.test(text)) return about(nextWeekday(today, 1));
  if (/конц\p{L}*\s+недел/u.test(text)) return about(nextWeekday(today, 5));
  if (/выходн/u.test(text)) {
    return about(weekdayOf(today) === 6 ? shiftDay(today, 1) : nextWeekday(today, 6));
  }
  if (/следующ\p{L}*\s+месяц|начал\p{L}*\s+(?:следующего\s+)?месяц/u.test(text)) {
    return about(shiftMonths(`${today.slice(0, 7)}-01`, 1));
  }
  const monthStartNamed = new RegExp(`начал\\p{L}*\\s+(${MONTHS.join('|')})`, 'u').exec(text);
  if (monthStartNamed !== null) {
    const inMonth =
      MONTHS.findIndex((name) => new RegExp(`^${name}`, 'u').test(monthStartNamed[1]!)) + 1;
    return about(nextDate(shiftDay(today, 1), inMonth, 1));
  }
  if (/конц\p{L}*\s+месяц/u.test(text)) {
    const end = monthEnd(today);
    const target = `${today.slice(0, 8)}25`;
    if (target > today) return about(target);
    return about(end > today ? end : shiftDay(monthEnd(shiftDay(end, 1)), -6));
  }
  for (const [pattern, weekday] of WEEKDAYS) {
    if (pattern.test(text)) return exact(nextWeekday(today, weekday));
  }
  if (/сегодня|вечером/u.test(text)) return exact(today);
  return null;
}

/**
 * The day of a follow-up the bot sets: of the words, else the model's date «about then», else
 * «подумаю» without words in FOLLOW_UP_THINKING_DAYS, else FOLLOW_UP_UNCLEAR_DAYS «about then».
 * Never before today, never past FOLLOW_UP_BOT_DAYS_MAX (held to it «about then»).
 */
export function botFollowUpDay(
  input: { reason: FollowUpReason; when: string | null; date: string | null },
  today: string,
): FollowUpDay {
  const unclear = about(shiftDay(today, FOLLOW_UP_UNCLEAR_DAYS));
  const told = input.when === null || input.when.trim() === '' ? null : input.when;
  const modelDate =
    input.date !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.date) &&
    !Number.isNaN(Date.parse(input.date)) &&
    // A day that is (2027-02-29 is not: Date.parse takes it as the 1st of March).
    shiftDay(input.date, 0) === input.date
      ? about(input.date)
      : null;
  const found =
    (told === null ? null : dayOfWords(told, today)) ??
    modelDate ??
    (told === null && input.reason === 'thinking'
      ? exact(shiftDay(today, FOLLOW_UP_THINKING_DAYS))
      : unclear);
  if (found.dueOn < today) return unclear;
  if (daysBetween(today, found.dueOn) > FOLLOW_UP_BOT_DAYS_MAX) {
    return about(shiftDay(today, FOLLOW_UP_BOT_DAYS_MAX));
  }
  return found;
}
