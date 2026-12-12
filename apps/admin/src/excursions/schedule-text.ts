import {
  EXCURSION_PRICE_MAX,
  type ExcursionCurrency,
  type ExcursionTourDate,
} from '@amin/contracts';

/*
 * The schedule a manager pastes (stage 10, part 97): the partner sends it as pictures and PDFs, the
 * manager types or pastes «02.01.2027 - 599» a line, or several on a line by «;». A date of the
 * line, the price of a person in a double room, its currency or the one chosen. A year left out is
 * never guessed (the owner: «не угадывай»): the line is an error, as is anything not a date and a
 * price, a day no calendar has, a price of nothing, a day twice.
 */

/** Why a line of a schedule is not read. */
export type ScheduleError = 'format' | 'no_year' | 'no_day' | 'price' | 'twice';

/** What a schedule pasted gives: the dates read, in their order, and the lines not read. */
export interface Schedule {
  dates: ExcursionTourDate[];
  errors: { text: string; error: ScheduleError }[];
}

/** «02.01.2027 - 599», «02/01/27 – 599$», «04.01 599 €»: a day, a month, a year or none, a price. */
const ENTRY =
  /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2})(?!\d))?\s*(?:[-–—:=]\s*)?(?:от\s*)?(\d[\d\s]*(?:[.,]\d{1,2})?)\s*(\$|usd|долл\p{L}*\.?|€|eur|евро|сом\p{L}*|kgs)?\.?$/iu;

/** The currency the mark of a line names; none — the one chosen. */
function currencyOf(mark: string | undefined, chosen: ExcursionCurrency): ExcursionCurrency {
  const lower = mark?.toLowerCase() ?? '';
  if (lower === '$' || lower === 'usd' || lower.startsWith('долл')) return 'USD';
  if (lower === '€' || lower === 'eur' || lower === 'евро') return 'EUR';
  if (lower.startsWith('сом') || lower === 'kgs') return 'KGS';
  return chosen;
}

/** The day `YYYY-MM-DD` of a day, a month and a year; undefined — no such day. */
function dayOf(day: number, month: number, year: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 ||
    year > 2100 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return date.toISOString().slice(0, 10);
}

/** The dates of a schedule pasted, and its lines not read (Schedule). */
export function readSchedule(text: string, chosen: ExcursionCurrency): Schedule {
  const schedule: Schedule = { dates: [], errors: [] };
  const seen = new Set<string>();
  for (const raw of text.split(/[\n;]+/u)) {
    const line = raw.replace(/^[\s•·*]+/u, '').trim();
    if (line === '') continue;
    const match = ENTRY.exec(line);
    if (match === null) {
      schedule.errors.push({ text: line, error: 'format' });
      continue;
    }
    const [, dayText, monthText, yearText, priceText, mark] = match;
    if (yearText === undefined) {
      schedule.errors.push({ text: line, error: 'no_year' });
      continue;
    }
    const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
    const departsOn = dayOf(Number(dayText), Number(monthText), year);
    if (departsOn === undefined) {
      schedule.errors.push({ text: line, error: 'no_day' });
      continue;
    }
    const price = Number(priceText!.replace(/\s/gu, '').replace(',', '.'));
    if (!(price > 0) || price > EXCURSION_PRICE_MAX) {
      schedule.errors.push({ text: line, error: 'price' });
      continue;
    }
    if (seen.has(departsOn)) {
      schedule.errors.push({ text: line, error: 'twice' });
      continue;
    }
    seen.add(departsOn);
    schedule.dates.push({ departsOn, price, currency: currencyOf(mark, chosen) });
  }
  return schedule;
}
