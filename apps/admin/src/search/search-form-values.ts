import {
  type BudgetCurrency,
  DEPARTURE_DATES_ADULTS,
  DEPARTURE_PRICES_NIGHTS,
  type MealClass,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_DAYS_AHEAD,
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

/** The select of the age of a child: `childAge0` is the first (stage 10, part 91). */
export type ChildAgeField = `childAge${number}`;

/**
 * The fields a refusal can point at, each input its own (stage 10, part 91: «нет валидаций» — the
 * error at the field it is about, the age of each child at its own select); `other` — what the
 * form has no field of.
 */
export type SearchFormField =
  | 'departure'
  | 'country'
  | 'checkInFrom'
  | 'checkInTo'
  | 'nightsFrom'
  | 'nightsTo'
  | 'adults'
  | 'children'
  | ChildAgeField
  | 'budget'
  | 'other';

/** The fields in the order of the form: the first refused gets the focus. */
export const SEARCH_FORM_ORDER: readonly SearchFormField[] = [
  'departure',
  'country',
  'checkInFrom',
  'checkInTo',
  'nightsFrom',
  'nightsTo',
  'adults',
  'children',
  ...Array.from({ length: SEARCH_MAX_CHILDREN }, (_, index): ChildAgeField => `childAge${index}`),
  'budget',
];

/** The key of a message under `search.invalid`. */
export type SearchInvalidMessage = keyof Messages['search']['invalid'];

/** The fields refused, each with its message. */
export type SearchFormErrors = Partial<Record<SearchFormField, SearchInvalidMessage>>;

/** The first field refused, in the order of the form; none — only `other`, or nothing. */
export function firstErrorField(errors: SearchFormErrors): SearchFormField | undefined {
  return SEARCH_FORM_ORDER.find((field) => errors[field] !== undefined);
}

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

/** The ISO date `days` later (earlier, when negative). */
export function plusDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * A date typed by hand into a field of the dates (stage 10, part 91): a whole one as parseFormDay
 * reads it, or a day and a month alone (`18.12`, `5/1`) — the nearest such day from `today` on,
 * this year or a later one (29 February — the next year that has it); null — anything else.
 */
export function parseTypedDay(text: string, today: string): string | null {
  const whole = parseFormDay(text);
  if (whole !== null) return whole;
  const short = /^(\d{1,2})[./-](\d{1,2})$/.exec(text.trim());
  if (short === null) return null;
  const year = Number(today.slice(0, 4));
  for (let ahead = 0; ahead <= 8; ahead += 1) {
    const day = parseFormDay(`${short[1]}.${short[2]}.${year + ahead}`);
    if (day !== null && day >= today) return day;
  }
  return null;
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

/** What the prices of the days of the calendar are asked for (stage 10, part 77). */
export interface DepartureAsk {
  adults: number;
  ages: number[];
  nightsFrom: number;
  nightsTo: number;
}

/**
 * The conditions the calendar of the dates asks the prices of the days for (stage 10, part 77): the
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

/** An issue of the request, of the schema or of the server's 400. */
interface Issue {
  path: readonly PropertyKey[];
  code: string;
}

/**
 * The field an issue is about and its message (stage 10, part 91): the codes those the schema of
 * the request and the server give — `custom` of the last date or the last nights is the order,
 * `too_big` of the last date the most days (SEARCH_MAX_CHECK_IN_DAYS), `too_small`/`too_big` of
 * the first one the day passed or too far ahead (the server, SearchService.search, and the form
 * before it), `invalid_type` of an age — none chosen.
 */
function refusalOf(issue: Issue): [SearchFormField, SearchInvalidMessage] {
  const [head, second] = issue.path;
  switch (head) {
    case 'departure':
    case 'country':
    case 'adults':
      return [head, head];
    case 'checkIn':
      if (second === 'to') {
        return [
          'checkInTo',
          issue.code === 'custom'
            ? 'checkInOrder'
            : issue.code === 'too_big'
              ? 'checkInLong'
              : 'checkInTo',
        ];
      }
      return [
        'checkInFrom',
        issue.code === 'too_small'
          ? 'checkInPassed'
          : issue.code === 'too_big'
            ? 'checkInTooFar'
            : 'checkInFrom',
      ];
    case 'nights':
      return second === 'to'
        ? ['nightsTo', issue.code === 'custom' ? 'nightsOrder' : 'nightsTo']
        : ['nightsFrom', 'nightsFrom'];
    case 'childrenAges':
      return typeof second === 'number'
        ? [`childAge${second}`, issue.code === 'invalid_type' ? 'childAge' : 'childAgeRange']
        : ['children', 'children'];
    case 'budget':
      return ['budget', issue.code === 'too_big' ? 'budgetTooBig' : 'budget'];
    default:
      return ['other', 'other'];
  }
}

/**
 * The message key of each refused field (under `search.invalid`), from the issues of the schema or
 * of the server's 400: the first issue of a field is its message.
 */
export function formErrorsOf(issues: readonly Issue[]): SearchFormErrors {
  const errors: SearchFormErrors = {};
  for (const issue of issues) {
    const [field, message] = refusalOf(issue);
    if (errors[field] === undefined) errors[field] = message;
  }
  return errors;
}

/** The fields a change of the values touches: their refusals of the server are gone with it. */
function fieldsChanged(change: Partial<SearchFormValues>): SearchFormField[] {
  const fields: SearchFormField[] = [];
  if ('departure' in change) fields.push('departure', 'country');
  if ('country' in change) fields.push('country');
  if ('checkInFrom' in change || 'checkInTo' in change) fields.push('checkInFrom', 'checkInTo');
  if ('nightsFrom' in change || 'nightsTo' in change) fields.push('nightsFrom', 'nightsTo');
  if ('adults' in change) fields.push('adults');
  if ('childrenAges' in change) {
    fields.push('children', ...SEARCH_FORM_ORDER.filter((field) => field.startsWith('childAge')));
  }
  if ('budget' in change || 'budgetCurrency' in change) fields.push('budget');
  return fields;
}

/**
 * The refusals of the server left once the form changes (stage 10, part 91): those of the fields
 * changed go — the field is being fixed — and «other» with any change; the rest stay at their
 * fields until the next search.
 */
export function serverErrorsAfter(
  errors: SearchFormErrors,
  change: Partial<SearchFormValues>,
): SearchFormErrors {
  const gone = new Set<SearchFormField>([...fieldsChanged(change), 'other']);
  const left: SearchFormErrors = {};
  for (const [field, message] of Object.entries(errors) as [
    SearchFormField,
    SearchInvalidMessage,
  ][]) {
    if (!gone.has(field)) left[field] = message;
  }
  return left;
}

/**
 * The first date of departure against today, as the server checks it (SearchService.search, stage
 * 10, part 91 — the form says it before the request): not passed, not further than
 * SEARCH_MAX_DAYS_AHEAD; nothing of a date that is not one — the schema refuses that.
 */
function firstDateIssues(from: string, today: string): Issue[] {
  if (parseFormDay(from) === null) return [];
  if (from < today) return [{ path: ['checkIn', 'from'], code: 'too_small' }];
  if (from > plusDays(today, SEARCH_MAX_DAYS_AHEAD)) {
    return [{ path: ['checkIn', 'from'], code: 'too_big' }];
  }
  return [];
}

/**
 * The request the form makes, read by the schema the server applies (names trimmed, lists always
 * there) and the first date checked against `today` as the server does (stage 10, part 91); or
 * the fields it refuses. An empty budget is no budget.
 */
export function toSearchQuery(
  values: SearchFormValues,
  today = bishkekDate(0),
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
  const issues = [
    ...firstDateIssues(values.checkInFrom, today),
    ...(parsed.success ? [] : parsed.error.issues),
  ];
  return parsed.success && issues.length === 0
    ? { query: parsed.data }
    : { errors: formErrorsOf(issues) };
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
