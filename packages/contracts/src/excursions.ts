import * as z from 'zod';
import { BUDGET_CURRENCIES } from './search.js';

/*
 * The agency's excursion tours (stage 10, part 97; the owner, 2026-12-12: «давай сделаем отдельный
 * раздел»): group tours by the cities of a country that no supplier sells by an API — the receiving
 * company sends the program and the prices as pictures and PDFs, the managers keep them in the
 * section «Экскурсионные туры», the AI offers them, answers of their program and makes a lead of a
 * tour and a date. A price is of a person in a double room; the AI names it «от», the manager
 * confirms the sum. The limits are the API's table's own (a test checks they agree).
 */

/** The longest texts of a tour, in characters. */
export const EXCURSION_NAME_MAX = 200;
export const EXCURSION_COUNTRY_MAX = 60;
export const EXCURSION_ROUTE_MAX = 100;
export const EXCURSION_CITY_MAX = 60;
export const EXCURSION_INCLUDES_MAX = 4_000;
export const EXCURSION_FEE_MAX = 500;
/** The program of a PDF of the partner: 15–23 thousand characters, with room to spare. */
export const EXCURSION_PROGRAM_MAX = 60_000;
export const EXCURSION_PARTNER_MAX = 200;
export const EXCURSION_NOTE_MAX = 2_000;
/** The most nights of a tour. */
export const EXCURSION_NIGHTS_MAX = 60;
/** The most dates a tour keeps. */
export const EXCURSION_DATES_MAX = 200;
/** The largest price `excursion_tour_dates.price` (numeric 12, 2) takes, rounded down. */
export const EXCURSION_PRICE_MAX = 9_999_999_999;
/** The currencies of a price: those of the budget of a search (USD the default). */
export const EXCURSION_CURRENCIES = BUDGET_CURRENCIES;
export type ExcursionCurrency = (typeof EXCURSION_CURRENCIES)[number];
/** What becomes of the dates a schedule pasted: all replaced by it, or it added (a day — its price). */
export const EXCURSION_DATES_MODES = ['replace', 'add'] as const;
export type ExcursionDatesMode = (typeof EXCURSION_DATES_MODES)[number];

const Iso = z.iso.datetime({ offset: true });
/** A line a manager typed: trimmed, not empty, never NUL. */
const Line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' });
/** A text a manager typed, of lines; null or empty — none (the API cleans it). */
const Text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' })
    .nullable()
    .default(null);
/** A day of the years 2000 to 2100. */
const Day = z.iso
  .date()
  .refine((day) => Number(day.slice(0, 4)) >= 2000 && Number(day.slice(0, 4)) <= 2100, {
    message: 'The year is out of range',
  });

/** A date of a tour: the day of the departure and the price of a person in a double room. */
export const ExcursionTourDateSchema = z.object({
  departsOn: Day,
  price: z.number().positive().max(EXCURSION_PRICE_MAX).multipleOf(0.01),
  currency: z.enum(EXCURSION_CURRENCIES),
});
export type ExcursionTourDate = z.infer<typeof ExcursionTourDateSchema>;

/**
 * Body of `POST /api/excursion-tours` and `PUT /api/excursion-tours/:id`: the tour as it should be,
 * its dates aside. `partner` — the receiving company, never told the customer; `note` — for the
 * managers only.
 */
export const ExcursionTourInputSchema = z.strictObject({
  name: Line(EXCURSION_NAME_MAX),
  country: Line(EXCURSION_COUNTRY_MAX),
  route: Line(EXCURSION_ROUTE_MAX),
  departureCity: Line(EXCURSION_CITY_MAX),
  nights: z.int().min(1).max(EXCURSION_NIGHTS_MAX),
  includes: Text(EXCURSION_INCLUDES_MAX),
  arrivalFee: Text(EXCURSION_FEE_MAX),
  singleFee: Text(EXCURSION_FEE_MAX),
  program: Text(EXCURSION_PROGRAM_MAX),
  partner: Text(EXCURSION_PARTNER_MAX),
  note: Text(EXCURSION_NOTE_MAX),
  active: z.boolean().default(true),
});
export type ExcursionTourInput = z.infer<typeof ExcursionTourInputSchema>;
export type ExcursionTourInputDraft = z.input<typeof ExcursionTourInputSchema>;

/** A tour with every date of it, by day; `today` — the day in Bishkek (the dates before it passed). */
export const ExcursionTourSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  country: z.string(),
  route: z.string(),
  departureCity: z.string(),
  nights: z.int(),
  includes: z.string().nullable(),
  arrivalFee: z.string().nullable(),
  singleFee: z.string().nullable(),
  program: z.string().nullable(),
  partner: z.string().nullable(),
  note: z.string().nullable(),
  active: z.boolean(),
  dates: z.array(ExcursionTourDateSchema),
  today: z.iso.date(),
  createdAt: Iso,
  updatedAt: Iso,
});
export type ExcursionTour = z.infer<typeof ExcursionTourSchema>;

/**
 * A tour as the list of the section shows it: `next` — its nearest date after today; `from` — the
 * lowest price of its dates after today; `upcoming`, `past` — how many dates are after today and
 * not (null — none after today).
 */
export const ExcursionTourSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  country: z.string(),
  route: z.string(),
  departureCity: z.string(),
  nights: z.int(),
  active: z.boolean(),
  next: ExcursionTourDateSchema.nullable(),
  from: ExcursionTourDateSchema.nullable(),
  upcoming: z.int().min(0),
  past: z.int().min(0),
});
export type ExcursionTourSummary = z.infer<typeof ExcursionTourSummarySchema>;

/** Response of `GET /api/excursion-tours`: every tour by country and name; today in Bishkek. */
export const ExcursionToursResponseSchema = z.object({
  tours: z.array(ExcursionTourSummarySchema),
  today: z.iso.date(),
});
export type ExcursionToursResponse = z.infer<typeof ExcursionToursResponseSchema>;

/**
 * Body of `PUT /api/excursion-tours/:id/dates`: the dates of a schedule pasted, each day once;
 * `replace` — they are the tour's dates now (none — every date goes); `add` — added, a day the tour
 * has getting the new price.
 */
export const ExcursionDatesInputSchema = z
  .strictObject({
    mode: z.enum(EXCURSION_DATES_MODES),
    dates: z.array(ExcursionTourDateSchema).max(EXCURSION_DATES_MAX),
  })
  .refine(({ dates }) => new Set(dates.map((one) => one.departsOn)).size === dates.length, {
    path: ['dates'],
    message: 'A day twice',
  });
export type ExcursionDatesInput = z.infer<typeof ExcursionDatesInputSchema>;

/** `code` values of ApiError the routes answer with. The admin panel translates by code. */
export const ExcursionTourErrorCode = {
  /** 404: no tour with this id. */
  notFound: 'EXCURSION_TOUR_NOT_FOUND',
  /** 409: the country has a tour of this name already. */
  exists: 'EXCURSION_TOUR_EXISTS',
  /** 400: the tour would keep more than EXCURSION_DATES_MAX dates. */
  tooManyDates: 'EXCURSION_TOUR_TOO_MANY_DATES',
} as const;
