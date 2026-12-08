import {
  type BudgetCurrency,
  DEPARTURE_DATES_ADULTS,
  DEPARTURE_PRICES_NIGHTS,
  type MealClass,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_NIGHTS,
  type SearchPanelHotelAsk,
  type SearchPanelRequestInput,
  type SearchQuery,
  SearchQuerySchema,
} from '@amin/contracts';
import { parseDecimal, TIME_ZONE } from '../format.js';
import type { Messages } from '../i18n/ru.js';

/** What the form holds, as the fields have it: texts and choices. */
export interface SearchFormValues {
  departure: string | null;
  country: string | null;
  resorts: string[];
  /** ISO dates, `YYYY-MM-DD`; empty when cleared. */
  checkInFrom: string;
  checkInTo: string;
  nightsFrom: string;
  nightsTo: string;
  adults: string;
  /** One age per child, as text. */
  childrenAges: string[];
  meals: string[];
  /** The stars chosen, as text (`4`). */
  stars: string[];
  /** Empty: no budget. */
  budget: string;
  budgetCurrency: BudgetCurrency;
  /** The meal of this class and above (stage 10, part 45: «BB и лучше»); null — any. */
  mealFrom: MealClass | null;
  /** The hotels named (stage 10, part 45); none — any hotel. */
  hotels: SearchPanelHotelAsk[];
  /** The suppliers unticked (stage 10, part 45): not asked; none — every one. */
  skippedSuppliers: string[];
}

/** The fields a refusal can point at; each has one message (`search.invalid.*`). */
export type SearchFormField =
  'departure' | 'country' | 'checkIn' | 'nights' | 'adults' | 'children' | 'budget' | 'other';

/** The key of a message under `search.invalid`. */
export type SearchInvalidMessage = keyof Messages['search']['invalid'];

/** The fields refused, each with its message. */
export type SearchFormErrors = Partial<Record<SearchFormField, SearchInvalidMessage>>;

const isoDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today in Bishkek, `days` later: `YYYY-MM-DD`. */
export function bishkekDate(days: number, now = new Date()): string {
  const today = isoDayFormat.format(now);
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** An ISO date as the date fields of the form write it: `18.12.2026` (stage 10, part 74). */
export function formDayText(iso: string): string {
  const [year, month, day] = iso.split('-');
  return year === undefined || month === undefined || day === undefined
    ? iso
    : `${day}.${month}.${year}`;
}

/**
 * A date typed into a date field of the form (stage 10, part 74): `18.12.2026`, `8.1.2027`,
 * `18/12/2026`, `18-12-2026` or `2026-12-18`, as `YYYY-MM-DD`; null — not yet a whole date, or no
 * such day of the calendar.
 */
export function parseFormDay(text: string): string | null {
  const typed = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(typed);
  const russian = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(typed);
  const parts =
    iso !== null
      ? [iso[1], iso[2], iso[3]]
      : russian !== null
        ? [russian[3], russian[2], russian[1]]
        : null;
  if (parts === null) return null;
  const [year, month, day] = parts.map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

/**
 * The party the calendar of the dates asks the seats of the days for (stage 10, part 75): the
 * adults of the form — two while the field holds no count the search takes — and how many children.
 */
export function departurePartyOf(values: Pick<SearchFormValues, 'adults' | 'childrenAges'>): {
  adults: number;
  children: number;
} {
  const adults = integerOf(values.adults);
  return {
    adults: adults >= 1 && adults <= SEARCH_MAX_ADULTS ? adults : DEPARTURE_DATES_ADULTS,
    children: Math.min(values.childrenAges.length, SEARCH_MAX_CHILDREN),
  };
}

/** What the prices of the days of the calendar are asked for (stage 10, part 76). */
export interface DepartureAsk {
  adults: number;
  ages: number[];
  nightsFrom: number;
  nightsTo: number;
}

/**
 * The conditions the calendar of the dates asks the prices of the days for (stage 10, part 76): the
 * adults as for the seats (departurePartyOf), the ages chosen — a child without one counts once it
 * is chosen, the calendar is not asked again at each step — and the nights of the form, or 7 to 10
 * while the fields hold none the search takes.
 */
export function departureAskOf(
  values: Pick<SearchFormValues, 'adults' | 'childrenAges' | 'nightsFrom' | 'nightsTo'>,
): DepartureAsk {
  const ages = values.childrenAges
    .map(integerOf)
    .filter((age) => age >= 0 && age <= SEARCH_MAX_CHILD_AGE)
    .slice(0, SEARCH_MAX_CHILDREN);
  const from = integerOf(values.nightsFrom);
  const to = integerOf(values.nightsTo);
  const fits = (nights: number) => nights >= 1 && nights <= SEARCH_MAX_NIGHTS;
  const nights = fits(from) && fits(to) && from <= to ? { from, to } : DEPARTURE_PRICES_NIGHTS;
  return {
    adults: departurePartyOf(values).adults,
    ages,
    nightsFrom: nights.from,
    nightsTo: nights.to,
  };
}

/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
export function initialSearchForm(now = new Date()): SearchFormValues {
  return {
    departure: null,
    country: null,
    resorts: [],
    checkInFrom: bishkekDate(1, now),
    checkInTo: bishkekDate(7, now),
    nightsFrom: '7',
    nightsTo: '10',
    adults: '2',
    childrenAges: [],
    meals: [],
    stars: [],
    budget: '',
    budgetCurrency: 'USD',
    mealFrom: null,
    hotels: [],
    skippedSuppliers: [],
  };
}

/** A whole number as typed; NaN for anything else, so the schema refuses it. */
function integerOf(text: string): number {
  return /^\s*\d+\s*$/.test(text) ? Number(text) : Number.NaN;
}

/** The field of the form an issue of the request points at (`["checkIn", "to"]` → `checkIn`). */
function fieldOf(path: readonly PropertyKey[]): SearchFormField {
  switch (path[0]) {
    case 'departure':
    case 'country':
    case 'checkIn':
    case 'nights':
    case 'adults':
    case 'budget':
      return path[0];
    case 'childrenAges':
      return 'children';
    default:
      return 'other';
  }
}

/**
 * The message key of each refused field (under `search.invalid`), from the issues of the schema or
 * of the server's 400. A first date the server refuses (`too_small`: it has passed; `too_big`: too
 * far ahead) has a message of its own.
 */
export function formErrorsOf(
  issues: readonly { path: readonly PropertyKey[]; code: string }[],
): SearchFormErrors {
  const errors: SearchFormErrors = {};
  for (const issue of issues) {
    const field = fieldOf(issue.path);
    if (errors[field] !== undefined) continue;
    const firstDate = issue.path[0] === 'checkIn' && issue.path[1] === 'from';
    errors[field] =
      firstDate && issue.code === 'too_small'
        ? 'checkInPassed'
        : firstDate && issue.code === 'too_big'
          ? 'checkInTooFar'
          : field;
  }
  return errors;
}

/**
 * The request the form makes, read by the schema the server applies (names trimmed, lists always
 * there); or the fields it refuses. An empty budget is no budget.
 */
export function toSearchQuery(
  values: SearchFormValues,
): { query: SearchQuery } | { errors: SearchFormErrors } {
  const budget = parseDecimal(budgetText(values.budget));
  const parsed = SearchQuerySchema.safeParse({
    departure: values.departure ?? '',
    country: values.country ?? '',
    resorts: values.resorts,
    checkIn: { from: values.checkInFrom, to: values.checkInTo },
    nights: { from: integerOf(values.nightsFrom), to: integerOf(values.nightsTo) },
    adults: integerOf(values.adults),
    childrenAges: values.childrenAges.map(integerOf),
    meals: values.meals,
    stars: values.stars.map(integerOf),
    ...(budget === undefined ? {} : { budget: { max: budget, currency: values.budgetCurrency } }),
  });
  return parsed.success ? { query: parsed.data } : { errors: formErrorsOf(parsed.error.issues) };
}

/**
 * The budget as typed, its thousands apart or not (`130 000`, `1 500 000,50`; stage 4, part 7): a
 * space between digits before a group of three is dropped, anything else is read as it is.
 */
export function budgetText(text: string): string {
  return text.replace(/(?<=\d)[ \u00A0\u202F](?=\d{3}(?!\d))/g, '');
}

/**
 * The body of the search (stage 10, part 45): the request and what the page asks besides it — the
 * meal of a class and above, the hotels named, the suppliers ticked (none unticked — none named: a
 * supplier switched on later is asked too), the id the page reads who has answered by.
 */
export function toPanelRequest(
  query: SearchQuery,
  values: Pick<SearchFormValues, 'mealFrom' | 'hotels' | 'skippedSuppliers'>,
  suppliers: readonly string[],
  progressId: string,
): SearchPanelRequestInput {
  const ticked = suppliers.filter((code) => !values.skippedSuppliers.includes(code));
  return {
    ...query,
    ...(values.mealFrom === null ? {} : { mealFrom: values.mealFrom }),
    ...(values.hotels.length === 0 ? {} : { hotels: values.hotels }),
    ...(values.skippedSuppliers.length === 0 || ticked.length === suppliers.length
      ? {}
      : { suppliers: ticked }),
    progressId,
  };
}
