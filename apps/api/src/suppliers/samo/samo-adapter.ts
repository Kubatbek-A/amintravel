import * as z from 'zod';
import { centsOf } from '../../money/money.js';
import { SupplierError } from '../supplier-error.js';
import {
  isSellable,
  type SupplierBookingCalc,
  type SupplierCallOptions,
  type SupplierCapability,
  type SupplierCheckInDay,
  type SupplierContentsQuery,
  type SupplierCountry,
  type SupplierCurrencyRate,
  type SupplierDeparture,
  type SupplierExtra,
  type SupplierHotel,
  type SupplierHotelDetails,
  type SupplierListing,
  type SupplierMeal,
  type SupplierOffer,
  type SupplierOfferContents,
  type SupplierOfferFlights,
  type SupplierOfferSnapshot,
  type SupplierPackageItem,
  type SupplierRecheck,
  type SupplierResort,
  type SupplierSearchQuery,
  type SupplierTour,
  type SupplierUnreadRow,
  type TravelSupplier,
} from '../travel-supplier.js';
import { samoDecimal, samoList, samoOptional, samoOptionalBoolean } from './samo-codecs.js';
import { readHotelDetails } from './samo-hotel-details.js';
import {
  type DraftFare,
  type DraftFreightOffer,
  readDraftFlights,
  readDraftOffers,
  readExtras,
  readFlights,
  readFreightMessage,
  readPackage,
} from './samo-offer-contents.js';
import {
  findRechecked,
  PriceSchema,
  PricesPageSchema,
  recheckParams,
  SAMO_MAX_OFFER_ID_LENGTH,
  type SamoPriceContext,
  type SamoPricesPage,
  type SamoOfferRequest,
  SamoOfferRequestSchema,
  searchParams,
  toSupplierOffer,
  unreadRowOf,
} from './samo-prices.js';
import { type SamoParams, type SamoTransport, untilAborted } from './samo-transport.js';

/**
 * `SearchTour_HOTELS` has no pages: a large country's whole hotel directory comes in one answer
 * (reference, section 2), so it gets at least a minute, more than the default request timeout
 * (15 s). A request-timeout setting above a minute applies to it as well: the heaviest call never
 * gets less time than the others. The sync asks for one at a time per slot, so the wait for a
 * slot does not eat into it. Kompas's largest is Thailand from Almaty: 1 418 hotels, about 550 KB;
 * the hotels of all 40 countries of Almaty came in 8.7 s two at a time, so one answer takes a few
 * seconds at most (an estimate: each call's own time was not measured apart from its wait). The
 * minute is kept for an operator with more hotels or a slower server.
 */
export const SAMO_HOTELS_TIMEOUT_MS = 60_000;

/**
 * Rows of a directory that may be unreadable before the whole answer counts as unreadable: one in
 * a hundred, at least one, at most 50. A few odd rows are the supplier's data; more mean that our
 * reading of the answer is wrong, and a catalog read wrongly must not be written.
 */
export function unreadableRowsAllowed(rows: number): number {
  return Math.min(50, Math.max(1, Math.floor(rows / 100)));
}

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we show but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed category must not cost the hotel).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/**
 * The two names of a SAMO directory entry, `name` and `nameAlt`. The documentation's example has
 * `name` in Latin and `nameAlt` in Russian (`Moscow` / `Москва`); the live answers of Kompas have
 * it the other way round (`Бишкек` / `BISHKEK`, `Турция` / `Turkey`), or the same text in both
 * (hotels, meal groups, `Гянджа` / `Гянджа`). So the name shown is the one in Cyrillic, whichever
 * field carries it, and `name` when neither or both do; the other is kept as the Latin name only
 * when it differs and is not Cyrillic itself (reference, section 7, question 18).
 */
const NAMES = {
  name: z.string().trim().min(1),
  nameAlt: extra(z.string().trim()),
};

/** A Cyrillic letter: the name that has one is the Russian name. */
const CYRILLIC = /[\u0400-\u04ff]/;

/** The name to show and the Latin one (see NAMES), from the two names of an entry. */
export function samoNames(entry: { name: string; nameAlt?: string | undefined }): {
  name: string;
  latinName?: string;
} {
  const { name, nameAlt } = entry;
  if (nameAlt === undefined || nameAlt === '' || nameAlt === name) return { name };
  if (CYRILLIC.test(nameAlt)) {
    return CYRILLIC.test(name) ? { name } : { name: nameAlt, latinName: name };
  }
  return { name, latinName: nameAlt };
}

/**
 * The answers of the directory methods. Only the fields we use are required; any other field is
 * let through unread (the documentation shows different field sets for one method, and SAMO adds
 * fields between versions). The field tables are in the reference, section 2.
 */

/**
 * `SearchTour_TOWNFROMS`, read strictly: the documentation shows two field sets (`nameAlt`,
 * `stateKey`, `selected` on the API page; `stateFromKey`, `stateFromName` on the method page);
 * both have `id` and `name`.
 */
export const TownFromsSchema = samoList(z.object({ id: samoId, ...NAMES }));

/** `SearchTour_STATES`, read strictly: `id` is `STATEINC`; `stateISO`, `restrict` are not used. */
export const StatesSchema = samoList(z.object({ id: samoId, ...NAMES }));

/**
 * `SearchTour_TOWNS`, one row: `id` is the search filter `TOWNS`; the region of the town (`region`,
 * `regionAlt`, `regionKey`) is the direction of the AI's search (stage 10, part 3) — absent, empty
 * or malformed, the town has none.
 */
export const TownSchema = z.object({
  id: samoId,
  ...NAMES,
  region: extra(z.string().trim()),
  regionAlt: extra(z.string().trim()),
  regionKey: extra(samoId),
});

/** The region of a town of `SearchTour_TOWNS` (stage 10, part 3); none without its id or name. */
export function townRegion(town: z.output<typeof TownSchema>): Pick<SupplierResort, 'region'> {
  const { region, regionAlt, regionKey } = town;
  if (region === undefined || region === '' || regionKey === undefined || regionKey === '0') {
    return {};
  }
  return { region: { externalId: regionKey, ...samoNames({ name: region, nameAlt: regionAlt }) } };
}

/** `SearchTour_TOURS`, one row: `id` is the filter `TOURS`; the name says the kind of flight. */
export const TourSchema = z.object({ id: samoId, name: z.string().trim().min(1) });

/**
 * `SearchTour_CHECKIN` (reference, section 2): one digit per day from `start` (`YYYYMMDD`) — `0` no
 * tours, any other a day with tours, its seats (checkInSeatsOf). Kompas answered `1` for every day
 * with tours when asked without the party (the probes of 2026-10-08 and 2026-11-04: `TOWNFROMINC`,
 * `STATEINC`, `TOURS`); with `ADULT` and `CHILD` (stage 10, part 75) it was not asked yet. Other
 * fields are not used.
 */
export const CheckInsSchema = z.object({
  start: z.string().regex(/^\d{8}$/),
  valid: z.string().regex(/^\d*$/),
});

/**
 * `SearchTour_TOURS` and `SearchTour_CHECKIN` take 5–15 s at Kompas (the probe of 2026-11-04), more
 * than the default request timeout: they get at least a minute, as a whole directory of hotels.
 */
export const SAMO_CALENDAR_TIMEOUT_MS = 60_000;

/**
 * The seats of a day of `SearchTour_CHECKIN` (stage 10, part 75; the reference, section 2): 2 seats
 * on the direct charter for the party, 5 on scheduled flights — `seats`; 3 few, but enough — `few`;
 * 7 none left, overbooking allowed — `none`; 1 offers, the seats on the direct flight not known —
 * `unknown`, and so any other the reference does not explain (4 and 6 of its example); 0 — no
 * offers, not a day of departure (null).
 */
export function checkInSeatsOf(digit: string): SupplierCheckInDay['seats'] | null {
  switch (digit) {
    case '0':
      return null;
    case '2':
    case '5':
      return 'seats';
    case '3':
      return 'few';
    case '7':
      return 'none';
    default:
      return 'unknown';
  }
}

/** The days with tours of an answer of `SearchTour_CHECKIN`, `YYYY-MM-DD`, with their seats. */
export function checkInDays(answer: z.output<typeof CheckInsSchema>): SupplierCheckInDay[] {
  const { start, valid } = answer;
  const first = Date.UTC(
    Number(start.slice(0, 4)),
    Number(start.slice(4, 6)) - 1,
    Number(start.slice(6, 8)),
  );
  const days: SupplierCheckInDay[] = [];
  for (let day = 0; day < valid.length; day += 1) {
    const seats = checkInSeatsOf(valid[day]!);
    if (seats !== null) {
      days.push({ date: new Date(first + day * 86_400_000).toISOString().slice(0, 10), seats });
    }
  }
  return days;
}

/** The days with tours of an answer of `SearchTour_CHECKIN`, as `YYYY-MM-DD`. */
export function checkInDates(answer: z.output<typeof CheckInsSchema>): string[] {
  return checkInDays(answer).map((day) => day.date);
}

/** `SearchTour_MEALS`, one row: `id` is a meal GROUP, the search filter `MEALS`. */
export const MealSchema = z.object({ id: samoId, ...NAMES });

/**
 * `starGroupList`: group ids (`484`, `4,14`, one number); any separator, empty pieces dropped, and
 * anything else reads as no groups. Deduplicated and sorted numerically, so a reordered answer
 * does not rewrite the hotel's `star_group_keys`.
 */
const starGroups = z
  .unknown()
  .optional()
  .transform((value): string[] => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
      return [String(value)];
    if (typeof value !== 'string') return [];
    const pieces = value.split(/\D+/).filter((piece) => piece !== '');
    return [...new Set(pieces)].sort((a, b) => Number(a) - Number(b));
  });

/**
 * `SearchTour_HOTELS`, one row. Required: the id, the name and the resort (`townKey`: without it
 * the hotel cannot be found by resort). The category, its id, the groups and the place are
 * optional and read leniently (a villa has no category; `<latitude/>` in the example). `www`,
 * `typeList`, `registry_*`, `selected` are not used.
 */
export const HotelSchema = z.object({
  id: samoId,
  ...NAMES,
  townKey: samoId,
  star: extra(z.string().trim()),
  starKey: extra(samoId),
  starGroupList: starGroups,
  latitude: extra(samoDecimal),
  longitude: extra(samoDecimal),
});

/**
 * `SearchTour_CURRENCIES` of a direction, one row: the id is what `CURRENCY` of a price request
 * takes; `alias` and `currencyISO` are its ISO code (`USD`); `selected` marks the currency of the
 * operator's search form. Names are not used; the rates are read apart (readCurrencyRates).
 */
export const CurrencySchema = z.object({
  id: samoId,
  alias: extra(z.string().trim()),
  currencyISO: extra(z.string().trim()),
  selected: samoOptionalBoolean.catch(undefined),
});

/**
 * A rate of `SearchTour_CURRENCIES` (stage 10, part 59: the live answers of Kompas, 2026-12-07 —
 * `{"id":7,"nominal":1,"value":"95.8","currencyISO":"KGS","alias":"KGS"}` in the rates of EUR):
 * `nominal` units of the row's currency are `value` units of this one. The value comes as a string,
 * sometimes in exponent form (`8.19E-5`); a nominal missing is one.
 */
const RateValue = z
  .union([
    z.number(),
    z
      .string()
      .trim()
      .regex(/^\d+(\.\d+)?([eE][-+]?\d+)?$/),
  ])
  .transform(Number)
  .pipe(z.number().positive().finite());
export const CurrencyRateSchema = z.object({
  value: RateValue,
  nominal: extra(z.union([z.number(), z.string().trim().regex(/^\d+$/)]).transform(Number)),
  alias: extra(z.string().trim()),
  currencyISO: extra(z.string().trim()),
});

/** A currency with its rates; a rate that cannot be read is left out, not the currency. */
export const CurrencyWithRatesSchema = z.object({
  alias: extra(z.string().trim()),
  currencyISO: extra(z.string().trim()),
  rates: extra(z.array(z.unknown())),
});

/** The ISO code of a currency or a rate: `currencyISO`, else `alias`, upper case. */
function isoOf(entry: { alias?: string | undefined; currencyISO?: string | undefined }) {
  const code = (entry.currencyISO || entry.alias)?.toUpperCase();
  return code === undefined || code === '' ? undefined : code;
}

/** The rates of a `SearchTour_CURRENCIES` answer, one unit of `from` in `to`. */
export function readCurrencyRates(values: readonly unknown[]): SupplierCurrencyRate[] {
  const rates: SupplierCurrencyRate[] = [];
  for (const value of values) {
    const currency = CurrencyWithRatesSchema.safeParse(value);
    if (!currency.success) continue;
    const from = isoOf(currency.data);
    if (from === undefined) continue;
    for (const raw of currency.data.rates ?? []) {
      const rate = CurrencyRateSchema.safeParse(raw);
      if (!rate.success) continue;
      const to = isoOf(rate.data);
      const nominal = rate.data.nominal ?? 1;
      if (to === undefined || to === from || !(nominal > 0)) continue;
      rates.push({ from, to, rate: rate.data.value / nominal });
    }
  }
  return rates;
}

/**
 * The currency a price request asks in, when the direction lists it. `CURRENCY` does not change
 * the prices the adapter reads (`price` and `currency` are in the tour's own currency: dollars for
 * the Emirates, euros for Turkey, dollars and tenge mixed for Kazakhstan in the live answers of
 * Kompas); it is the currency of `convertedPrice`, by which SAMO sorts the page — so the hundred
 * cheapest of a page in mixed currencies — and of `COSTMIN`/`COSTMAX`. Kompas's search form is
 * in tenge (`selected`), the operator's own currency; dollars are what most tours are priced in,
 * what managers compare, and a currency of the som rates of the settings. Every direction of
 * Kompas probed lists them.
 */
export const SAMO_SEARCH_CURRENCY = 'USD';

/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());

/**
 * The only methods of SAMO's booking the adapter calls (stage 10, part 41 — the owner, 2026-12-01:
 * «можно ли у нас по api узнавать окончательную прям цену?»; the probe, reference, section 15), in
 * their order: a draft of a claim of the offer, what it is made of, its price; and, of a tour on a
 * scheduled flight, the flights the booking found for the draft (part 51 — the owner, 2026-12-01:
 * «нужно всегда корректно отвечать по доп вопросам как еда в самолете, вес, время»; reference,
 * section 16); and the flight of the draft chosen among them, to price the tour with it (part 60 —
 * the owner, 2026-12-07: «Можно ли делать пересчёт и уже отдавать конечную сумму?»; the probe,
 * reference, section 17: it changes the draft only). Nothing else of the booking is called — no
 * claim saved, no tourist, no service set, nothing deleted: the test of the sources
 * (booking-actions.spec.ts) finds no other name of it in the code.
 */
export const BOOKING_CALC_ACTIONS = [
  'Booking_Init',
  'Booking_GetClaimInfo',
  'Booking_CalcClaim',
  'Booking_GetFreights',
  'Booking_SetFreight',
] as const;
type BookingCalcAction = (typeof BOOKING_CALC_ACTIONS)[number];

/** How long a supplier whose API has no booking is not asked again (Crystal Bay, 2026-12-01). */
export const BOOKING_OFF_TTL_MS = 24 * 60 * 60 * 1000;

/** The words of a supplier whose API has no booking. */
const BOOKING_OFF = /Module does not exist or is not enabled/iu;

/** `Booking_Init`: the draft (other fields — `is_cached` — are not read). */
const BookingInitSchema = z.object({ claim_guid: z.string().regex(/^[0-9A-Za-z-]{8,64}$/) });

/** `Booking_GetClaimInfo`: whether the flight is a scheduled one sold apart — nothing else is read. */
const ClaimInfoSchema = z.object({ is_gds_freight: z.boolean() });

/**
 * `Booking_CalcClaim`: the price and its currency only — `commission`, the promo and the penalty are
 * not read (the owner, 2026-12-01: no commission anywhere); zod leaves every other field out.
 */
const CalcClaimSchema = z.object({
  price: samoDecimal,
  currency_id: samoId,
  currency_alias: z.string().trim().min(1).max(10),
});

/**
 * `Booking_CalcClaim` of a draft whose flight was chosen (stage 10, part 60): the price and whether
 * the flight is in it — `external_freight_error` 0 and the words of the flight
 * (`external_freight_message`); `commission` is not read.
 */
const GdsCalcSchema = CalcClaimSchema.extend({
  external_freight_error: z.unknown().optional(),
  external_freight_message: z.unknown().optional(),
});

/** `Booking_SetFreight`: `success` 1 — the flight is in the draft. */
const SetFreightSchema = z.object({ success: z.coerce.number().pipe(z.literal(1)) });

/**
 * How many offers of the flights of a draft are priced at most, and from the start of the draft
 * how long a next one may still be started (stage 10, part 60: the probe of 07.12.2026 — the
 * choice 0.2–1.2 s, its price 1.9–10.6 s, the whole chain 7–15 s; the details wait
 * BOOKING_GDS_WAIT_MS of final-price.ts: 20 s).
 */
export interface DraftPriceTiming {
  offersMax: number;
  startWithinMs: number;
}

export const DRAFT_PRICE_TIMING: Readonly<DraftPriceTiming> = Object.freeze({
  offersMax: 3,
  startWithinMs: 9_000,
});

/**
 * The flights a draft was priced with, each with the kilograms of the baggage of its fare when the
 * fare says one number and the flight none (stage 10, part 60).
 */
function withBaggage(flights: SupplierOfferFlights, kg: number | null): SupplierOfferFlights {
  if (kg === null) return flights;
  const add = (legs: SupplierOfferFlights['there']) =>
    legs?.map((leg) => (leg.baggageKg === undefined ? { ...leg, baggageKg: kg } : leg)) ?? null;
  return {
    there: add(flights.there),
    back: add(flights.back),
    ...(flights.thereOptions === undefined ? {} : { thereOptions: add(flights.thereOptions)! }),
    ...(flights.backOptions === undefined ? {} : { backOptions: add(flights.backOptions)! }),
  };
}

/** How long the flights of a draft are waited for, and the pause between two questions. */
export interface DraftFlightsTiming {
  waitMs: number;
  pauseMs: number;
}

/**
 * The flights of a tour on a scheduled flight asked of its draft (stage 10, part 51; reference,
 * section 16): SAMO searches them once the draft is made and answers GDS_FLIGHTS_SEARCHING meanwhile
 * — asked again every `pauseMs`, none after `waitMs` from the first question.
 */
export const DRAFT_FLIGHTS_TIMING: Readonly<DraftFlightsTiming> = Object.freeze({
  waitMs: 8_000,
  pauseMs: 1_500,
});

/** What SAMO answers `Booking_GetFreights` while it searches the flights of a draft. */
export const GDS_FLIGHTS_SEARCHING = 5_000_051;

/** A SAMO id passed as a request parameter: digits only (`TOWNFROMINC=2`). */
const SAMO_ID = /^\d+$/;

/**
 * How long the currency of a direction is reused before it is asked again: an operator's search
 * form rarely changes its currency, and a price request needs one every time.
 */
export const SAMO_CURRENCY_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Rows of an answer read one by one: an unreadable row is left out and counted; more than
 * `unreadableRowsAllowed` of them fail the call with `unknown`, naming where the first one went
 * wrong (never its values). `map` gets the row as it came too, `skip` each row left out with its
 * first issue (stage 10, part 83: the prices of a search).
 */
export function readRows<S extends z.ZodType, T>(
  action: string,
  values: readonly unknown[],
  row: S,
  map: (value: z.output<S>, raw: unknown) => T,
  skip?: (raw: unknown, issue: z.core.$ZodIssue | undefined) => void,
): SupplierListing<T> {
  const items: T[] = [];
  const problems: string[] = [];
  let skipped = 0;
  let first: z.core.$ZodIssue | undefined;
  values.forEach((value, index) => {
    const parsed = row.safeParse(value);
    if (parsed.success) {
      items.push(map(parsed.data, value));
      return;
    }
    skipped += 1;
    const [issue] = parsed.error.issues;
    skip?.(value, issue);
    first ??= issue;
    if (problems.length < 3) problems.push(`[${index}]${fieldPath(issue?.path ?? [])}`);
  });
  if (skipped > unreadableRowsAllowed(values.length)) {
    throw new SupplierError({
      code: 'unknown',
      action,
      detail: `unexpected answer at ${action}${problems[0] ?? ''}: ${first?.message ?? 'invalid'} (${skipped} of ${values.length} rows unreadable)`,
    });
  }
  return { items, skipped, problems };
}

/**
 * The prices of a `SearchTour_PRICES` answer as offers, read row by row; the rows left out, each
 * with the field it failed on and what of it could be read (stage 10, part 83: `unread`).
 */
export function readPrices(
  values: readonly unknown[],
  context: SamoPriceContext,
): SupplierListing<SupplierOffer> {
  const unread: SupplierUnreadRow[] = [];
  const listing = readRows(
    'SearchTour_PRICES',
    values,
    PriceSchema,
    (price, raw) => toSupplierOffer(price, context, raw),
    (raw, issue) => {
      unread.push(unreadRowOf(raw, issue?.path ?? []));
    },
  );
  return unread.length === 0 ? listing : { ...listing, unread };
}

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set([
    'reference',
    'hotels',
    'search',
    'recheck',
    'hotelDetails',
    'hotelVariants',
    'calendar',
    'hotelSearch',
    'offerContents',
    'bookingCalc',
  ]);
  /** The currency id of each direction (`<TOWNFROMINC>:<STATEINC>`) and until when it is reused. */
  readonly #currencies = new Map<string, { id: string; until: number }>();
  /** Lookups of a direction's currency under way: callers that come meanwhile share one. */
  readonly #currencyLookups = new Map<string, Promise<string | undefined>>();
  /** Until when the price of a draft is not asked: the supplier's API has no booking (part 41). */
  #bookingOffUntil = 0;

  constructor(
    private readonly transport: SamoTransport,
    /** How long the flights of a draft are waited for (stage 10, part 51): shorter in the tests. */
    private readonly draftFlights: Readonly<DraftFlightsTiming> = DRAFT_FLIGHTS_TIMING,
    /** How many offers of flights are priced and until when (stage 10, part 60). */
    private readonly draftPrice: Readonly<DraftPriceTiming> = DRAFT_PRICE_TIMING,
  ) {}

  /** Closes the connections of its transport (stage 10, part 44). */
  close(): Promise<void> {
    return this.transport.close();
  }

  async listDepartures(options: SupplierCallOptions = {}): Promise<SupplierDeparture[]> {
    const towns = await this.#call('SearchTour_TOWNFROMS', TownFromsSchema, {}, options);
    return towns.map((town) => ({ externalId: town.id, ...samoNames(town) }));
  }

  async listCountries(
    departureId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierCountry[]> {
    const states = await this.#call(
      'SearchTour_STATES',
      StatesSchema,
      this.#params('SearchTour_STATES', { TOWNFROMINC: departureId }),
      options,
    );
    return states.map((state) => ({ externalId: state.id, ...samoNames(state) }));
  }

  async listResorts(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierResort>> {
    return this.#rows('SearchTour_TOWNS', TownSchema, departureId, countryId, options, (town) => ({
      externalId: town.id,
      countryExternalId: countryId,
      ...samoNames(town),
      ...townRegion(town),
    }));
  }

  async listMeals(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierMeal>> {
    return this.#rows('SearchTour_MEALS', MealSchema, departureId, countryId, options, (meal) => ({
      externalId: meal.id,
      ...samoNames(meal),
    }));
  }

  async listHotels(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierHotel>> {
    return this.#rows(
      'SearchTour_HOTELS',
      HotelSchema,
      departureId,
      countryId,
      { ...options, minTimeoutMs: SAMO_HOTELS_TIMEOUT_MS },
      (hotel) => {
        const result: SupplierHotel = {
          externalId: hotel.id,
          countryExternalId: countryId,
          resortExternalId: hotel.townKey,
          ...samoNames(hotel),
          starGroupKeys: hotel.starGroupList,
        };
        if (hotel.star) result.stars = hotel.star;
        if (hotel.starKey !== undefined) result.starKey = hotel.starKey;
        const place = coordinates(hotel.latitude, hotel.longitude);
        if (place) Object.assign(result, place);
        return result;
      },
    );
  }

  /**
   * `SearchTour_PRICES`, page `page`: the cheapest price of each hotel (`PARTITION_PRICE=32`),
   * cheapest first, a hundred hotels a page at Kompas, with the number of pages (`pager`). Asked in
   * the currency of the direction (`CURRENCY`, required since SAMO 2026.02; see
   * SAMO_SEARCH_CURRENCY). Prices are read row by row; `no_results` (codes 2, 2101, 5000033, …) is
   * no offers.
   */
  async searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierOffer>> {
    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const action = 'SearchTour_PRICES';
    this.#params(action, { TOWNFROMINC: query.departureId, STATEINC: query.countryId });
    this.#idList(action, 'TOWNS', query.resortIds);
    this.#idList(action, 'MEALS', query.mealIds);
    this.#idList(action, 'STARS', query.starGroupIds);
    this.#idList(action, 'TOURS', query.tourIds ?? []);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'PRICEPAGE must be 1 or more',
      });
    }
    const currencyId = await this.#currencyOf(query.departureId, query.countryId, options);
    if (currencyId === undefined) return { items: [], skipped: 0, problems: [] };
    const answer = await this.#prices(searchParams(query, page, currencyId), options);
    const listing = readPrices(answer.prices, {
      departureId: query.departureId,
      countryId: query.countryId,
      adults: query.adults,
      childrenAges: query.childrenAges,
      currencyId,
    });
    return {
      ...listing,
      ...(answer.pages === undefined ? {} : { pages: answer.pages }),
      // The supplier has dynamic tours, not asked (stage 10, part 83).
      ...(answer.dynamic === true ? { dynamic: true } : {}),
    };
  }

  /**
   * The same price request narrowed to the offer's hotel, date, nights and party, grouped finely
   * enough that the offer is a group of its own (`PARTITION_PRICE=63`); the offer is then found by
   * its id, or by its keys (`findRechecked`). Found and sellable: `same` or `changed` (another price
   * or currency); otherwise — `no_results` included — `unavailable`.
   */
  async recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options: SupplierCallOptions = {},
  ): Promise<SupplierRecheck> {
    // A caller that has already given up asks nothing, and starts no lookup others would share.
    options.signal?.throwIfAborted();
    const request = this.#offerRequest(snapshot);
    const answer = await this.#prices(recheckParams(request), options);
    const { items } = readPrices(answer.prices, { ...request });
    const offer = findRechecked(items, snapshot.externalId, request);
    if (offer === undefined || !isSellable(offer)) return { status: 'unavailable' };
    const same =
      offer.currency === snapshot.currency && centsOf(offer.price) === centsOf(snapshot.price);
    return { status: same ? 'same' : 'changed', offer };
  }

  /**
   * Every variant of the offer's hotel for the same date, nights and party (stage 6, part 5e): the
   * request of a recheck — narrowed to the hotel, `PARTITION_PRICE=63` — read row by row, as the
   * supplier sorts it (cheapest first). At Kompas: a row per room, meal, placement and tour where
   * the search (32) kept one; the offer of the search is among them, usually under another id
   * (reference, section 8, questions 10 and 13). `no_results` is no variants. Each row comes as
   * the supplier gave it: one without places or stopped is the caller's to drop (`isSellable`).
   */
  async listHotelVariants(
    snapshot: SupplierOfferSnapshot,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierOffer>> {
    options.signal?.throwIfAborted();
    const request = this.#offerRequest(snapshot);
    const answer = await this.#prices(recheckParams(request), options);
    return readPrices(answer.prices, { ...request });
  }

  /**
   * `Hotels_DETAILS` (stage 5, part 6): the description and the photos of the hotel `hotelId` (the
   * `hotelKey` of a price, which SAMO takes as `HOTELINC`: reference, question 23 — the probe checks
   * it), read by `readHotelDetails`; "nothing found" (`no_results`) is no details. A refusal of the
   * method (`auth`, `bad_request`) fails like any call: the caller decides to leave it alone.
   */
  async getHotelDetails(
    hotelId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierHotelDetails | undefined> {
    const action = 'Hotels_DETAILS';
    const params = this.#params(action, { HOTELINC: hotelId });
    let answer: unknown;
    try {
      answer = await this.transport.call(action, z.unknown(), params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return undefined;
      throw error;
    }
    return readHotelDetails(answer, (text) => this.transport.revealsCredentials(text));
  }

  /**
   * What the package of an offer is made of, its flights there and back and its paid extras (stage
   * 9, part 5): `SearchTour_PACKET`, `FreightMonitor_FREIGHTSBYPACKET` and
   * `SearchTour_ADDITIONAL_SERVICES` by the id of the price (`CATCLAIM`), the extras in the currency
   * `currencyId` (`CURRENCY`; without it SAMO prices them in its own — tenge at Kompas). The three are
   * asked at once, each within the limits of the transport (its time, the requests at a time of the
   * supplier). Two of them are not in the documentation of SAMO (reference, section 10) and may go:
   * each one that fails or answers in a form not understood is null — the transport logs the
   * failure as any other — and never fails the others. A caller that gives up gets its signal's
   * reason; an id that cannot be a price is refused before any request.
   */
  async getOfferContents(
    query: SupplierContentsQuery,
    options: SupplierCallOptions = {},
  ): Promise<SupplierOfferContents> {
    options.signal?.throwIfAborted();
    const id = query.externalId.trim();
    if (id === '' || id.length > SAMO_MAX_OFFER_ID_LENGTH) {
      throw new SupplierError({
        code: 'bad_request',
        action: 'SearchTour_PACKET',
        detail: 'CATCLAIM must be the id of a price',
      });
    }
    const params: SamoParams = { CATCLAIM: id };
    const currency =
      query.currencyId === undefined
        ? {}
        : this.#params('SearchTour_ADDITIONAL_SERVICES', { CURRENCY: query.currencyId });
    const reveals = (text: string): boolean => this.transport.revealsCredentials(text);
    const [items, flights, extras] = await Promise.all([
      this.#optional('SearchTour_PACKET', params, options, (value) => readPackage(value, reveals)),
      // The flight there among the flights of its day: at a time of the price (stage 9, part 5b).
      this.#optional('FreightMonitor_FREIGHTSBYPACKET', params, options, (value) =>
        readFlights(value, query.departureTimes),
      ),
      this.#optional(
        'SearchTour_ADDITIONAL_SERVICES',
        { ...params, ...currency },
        options,
        (value) => readExtras(value, reveals),
      ),
    ]);
    return {
      items: items ?? null,
      there: flights?.there ?? null,
      back: flights?.back ?? null,
      ...(flights?.thereOptions === undefined ? {} : { thereOptions: flights.thereOptions }),
      ...(flights?.backOptions === undefined ? {} : { backOptions: flights.backOptions }),
      extras: extras ?? null,
      failed: [items, flights, extras].filter((part) => part === undefined).length,
    };
  }

  /**
   * The flights there and back of an offer alone (stage 10, part 6): `FreightMonitor_FREIGHTSBYPACKET`
   * by the id of the price, the flight there at a time of `departureTimes` as in
   * getOfferContents — one request for the flights of the tour of an AI's list; null when it
   * failed. An id that cannot be a price is refused before any request.
   */
  async getOfferFlights(
    query: SupplierContentsQuery,
    options: SupplierCallOptions = {},
  ): Promise<SupplierOfferFlights | null> {
    options.signal?.throwIfAborted();
    const id = query.externalId.trim();
    if (id === '' || id.length > SAMO_MAX_OFFER_ID_LENGTH) {
      throw new SupplierError({
        code: 'bad_request',
        action: 'FreightMonitor_FREIGHTSBYPACKET',
        detail: 'CATCLAIM must be the id of a price',
      });
    }
    const flights = await this.#optional(
      'FreightMonitor_FREIGHTSBYPACKET',
      { CATCLAIM: id },
      options,
      (value) => readFlights(value, query.departureTimes),
    );
    return flights ?? null;
  }

  /**
   * The lines of the package of an offer alone (stage 10, part 32a): `SearchTour_PACKET` by the id
   * of the price — what each variant of an AI's list includes, read before it is shown; null when
   * it failed or said nothing readable. An id that cannot be a price is refused before any request.
   */
  async getOfferPackage(
    query: Pick<SupplierContentsQuery, 'externalId'>,
    options: SupplierCallOptions = {},
  ): Promise<SupplierPackageItem[] | null> {
    options.signal?.throwIfAborted();
    const id = query.externalId.trim();
    if (id === '' || id.length > SAMO_MAX_OFFER_ID_LENGTH) {
      throw new SupplierError({
        code: 'bad_request',
        action: 'SearchTour_PACKET',
        detail: 'CATCLAIM must be the id of a price',
      });
    }
    const reveals = (text: string): boolean => this.transport.revealsCredentials(text);
    const items = await this.#optional('SearchTour_PACKET', { CATCLAIM: id }, options, (value) =>
      readPackage(value, reveals),
    );
    return items ?? null;
  }

  /**
   * The paid extras of an offer alone (stage 10, part 41): `SearchTour_ADDITIONAL_SERVICES` by the
   * id of the price in the currency `currencyId` (of the price: `currencyKey` of its row) — the
   * required extras of each variant of an AI's list, read before it is shown; `[]` — none said;
   * null — failed or not read. An id that cannot be a price is refused before any request.
   */
  async getOfferExtras(
    query: { externalId: string; currencyId?: string },
    options: SupplierCallOptions = {},
  ): Promise<SupplierExtra[] | null> {
    options.signal?.throwIfAborted();
    const action = 'SearchTour_ADDITIONAL_SERVICES';
    const id = this.#priceId(query.externalId, action);
    const currency =
      query.currencyId === undefined ? {} : this.#params(action, { CURRENCY: query.currencyId });
    const reveals = (text: string): boolean => this.transport.revealsCredentials(text);
    const extras = await this.#optional(action, { CATCLAIM: id, ...currency }, options, (value) =>
      readExtras(value, reveals),
    );
    return extras ?? null;
  }

  /**
   * The price of a draft of a claim of the offer (stage 10, part 41; reference, section 15):
   * `Booking_Init` (by POST: `cat_claim` — the id of the price, `booking_type=packet` — the whole
   * tour), `Booking_GetClaimInfo` (`is_gds_freight`), `Booking_CalcClaim` (`currency` — the id of
   * the currency of the price), one after another, nothing else (BOOKING_CALC_ACTIONS): no tourist
   * is sent, nothing is booked; the draft lives at the supplier for minutes. A tour on a scheduled
   * flight (part 51) — `gds`, its price not asked (it has no flight); with `flights` — the flights
   * the booking found for the same draft (#draftFlights). The supplier's words that its API has no
   * booking — `off`, and it is not asked again BOOKING_OFF_TTL_MS. Any other failure is the
   * SupplierError of the step. An id or a currency that cannot be one is refused before any request.
   * With `gdsPrice` (part 60) a tour on a scheduled flight is priced with its flights (#gdsPrice);
   * none priced — `gds` with the flights read.
   */
  async calcOffer(
    query: {
      externalId: string;
      currencyId: string;
      flights?: boolean;
      gdsPrice?: boolean;
      onScheduledFlight?: () => void;
    },
    options: SupplierCallOptions = {},
  ): Promise<SupplierBookingCalc> {
    options.signal?.throwIfAborted();
    const started = performance.now();
    const id = this.#priceId(query.externalId, 'Booking_Init');
    this.#params('Booking_CalcClaim', { currency: query.currencyId });
    if (this.#bookingOffUntil > performance.now()) return { status: 'off' };
    try {
      const draft = await this.#booking(
        'Booking_Init',
        BookingInitSchema,
        { cat_claim: id, booking_type: 'packet' },
        options,
      );
      const claim = { claim_guid: draft.claim_guid };
      const info = await this.#booking('Booking_GetClaimInfo', ClaimInfoSchema, claim, options);
      if (info.is_gds_freight) {
        query.onScheduledFlight?.();
        if (query.gdsPrice !== true && query.flights !== true)
          return { status: 'gds', flights: null };
        const answer = await this.#draftFlights(claim, options);
        const priced =
          query.gdsPrice === true && answer !== null
            ? await this.#gdsPrice(claim, answer, query.currencyId, started, options)
            : undefined;
        return (
          priced ?? { status: 'gds', flights: answer === null ? null : readDraftFlights(answer) }
        );
      }
      const calc = await this.#booking(
        'Booking_CalcClaim',
        CalcClaimSchema,
        { ...claim, currency: query.currencyId },
        options,
      );
      return {
        status: 'priced',
        price: calc.price,
        currency: calc.currency_alias.toUpperCase(),
        currencyId: calc.currency_id,
      };
    } catch (error) {
      if (error instanceof SupplierError && BOOKING_OFF.test(error.detail ?? '')) {
        this.#bookingOffUntil = performance.now() + BOOKING_OFF_TTL_MS;
        return { status: 'off' };
      }
      throw error;
    }
  }

  /**
   * The flights the booking found for the draft of a tour on a scheduled flight (stage 10, part 51):
   * `Booking_GetFreights` by its claim, asked again while SAMO says it searches them
   * (GDS_FLIGHTS_SEARCHING), within `draftFlights.waitMs`; null — none told in time, or another
   * failure (the transport logs it as any): the manager confirms the flight. A caller that gives up
   * gets its signal's reason. The answer as it came (readDraftFlights, readDraftOffers read it).
   */
  async #draftFlights(claim: SamoParams, options: SupplierCallOptions): Promise<unknown> {
    const until = performance.now() + this.draftFlights.waitMs;
    for (;;) {
      try {
        const answer: unknown = await this.#booking(
          'Booking_GetFreights',
          z.unknown(),
          claim,
          options,
        );
        return answer ?? null;
      } catch (error) {
        if (options.signal?.aborted) throw error;
        const searching =
          error instanceof SupplierError && error.samoCode === GDS_FLIGHTS_SEARCHING;
        if (!searching || performance.now() + this.draftFlights.pauseMs > until) return null;
      }
      await untilAborted(
        new Promise<void>((resolve) => {
          setTimeout(resolve, this.draftFlights.pauseMs);
        }),
        options.signal,
      );
    }
  }

  /**
   * The price of a draft of a tour on a scheduled flight with its flights (stage 10, part 60; the
   * probe of 07.12.2026, reference, section 17): the offers of `Booking_GetFreights` in their order,
   * `draftPrice.offersMax` at most, one after another — `Booking_SetFreight` (the offer in the draft)
   * and `Booking_CalcClaim`; a next one is not started `draftPrice.startWithinMs` after the start of
   * the draft. A price is taken only when it has the flight (`external_freight_error` 0 and its
   * words): a price without it is the ground part alone. The first choice or price that fails — no
   * other is asked (the draft may hold the flight of the one before), and what was priced is
   * taken; none — its error (a caller that gave up — its reason). The cheapest offer is the price,
   * with its flights and fare; the others — from and to. Undefined — no offer was priced.
   */
  async #gdsPrice(
    claim: { claim_guid: string },
    answer: unknown,
    currencyId: string,
    started: number,
    options: SupplierCallOptions,
  ): Promise<SupplierBookingCalc | undefined> {
    const priced: {
      price: number;
      currency: string;
      currencyId: string;
      offer: DraftFreightOffer;
      fare: DraftFare;
    }[] = [];
    for (const offer of readDraftOffers(answer).slice(0, this.draftPrice.offersMax)) {
      if (priced.length > 0 && performance.now() - started > this.draftPrice.startWithinMs) break;
      try {
        await this.#booking(
          'Booking_SetFreight',
          SetFreightSchema,
          { ...claim, offer_guid: offer.guid },
          options,
        );
        const calc = await this.#booking(
          'Booking_CalcClaim',
          GdsCalcSchema,
          { ...claim, currency: currencyId },
          options,
        );
        const words = calc.external_freight_message;
        const withFlight =
          String(calc.external_freight_error) === '0' &&
          typeof words === 'string' &&
          words.trim() !== '';
        if (!withFlight) break;
        priced.push({
          price: calc.price,
          currency: calc.currency_alias.toUpperCase(),
          currencyId: calc.currency_id,
          offer,
          fare: readFreightMessage(words),
        });
      } catch (error) {
        if (priced.length === 0) throw error;
        break;
      }
    }
    const [best, ...rest] = [...priced].sort((one, other) => one.price - other.price);
    if (best === undefined) return undefined;
    const others = rest.filter((one) => one.currency === best.currency).map((one) => one.price);
    const { baggageKg, ...fare } = best.fare;
    return {
      status: 'priced',
      price: best.price,
      currency: best.currency,
      currencyId: best.currencyId,
      gds: {
        flights: withBaggage(best.offer.flights, baggageKg),
        fare,
        others: others.length === 0 ? null : { from: Math.min(...others), to: Math.max(...others) },
      },
    };
  }

  /**
   * A step of the draft: one of BOOKING_CALC_ACTIONS only, `Booking_Init` by POST,
   * `Booking_SetFreight` by POST with a JSON body (stage 10, part 60).
   */
  #booking<S extends z.ZodType>(
    action: BookingCalcAction,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions,
  ): Promise<z.output<S>> {
    return this.transport.call(action, schema, params, {
      ...options,
      method: action === 'Booking_Init' || action === 'Booking_SetFreight' ? 'POST' : 'GET',
      ...(action === 'Booking_SetFreight' ? { jsonBody: true } : {}),
    });
  }

  /** The id of a price as a parameter (`CATCLAIM`, `cat_claim`): refused before a request. */
  #priceId(externalId: string, action: string): string {
    const id = externalId.trim();
    if (id === '' || id.length > SAMO_MAX_OFFER_ID_LENGTH) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'CATCLAIM must be the id of a price',
      });
    }
    return id;
  }

  /**
   * A call whose answer may be missing (`getOfferContents`): the value under the method's name as
   * `read` makes it, or undefined when the call failed (`no_results` included); a caller that gave
   * up gets its signal's reason.
   */
  async #optional<T>(
    action: string,
    params: SamoParams,
    options: SupplierCallOptions,
    read: (value: unknown) => T,
  ): Promise<T | undefined> {
    try {
      return read(await this.transport.call(action, z.unknown(), params, options));
    } catch (error) {
      if (options.signal?.aborted) throw error;
      return undefined;
    }
  }

  /**
   * The currency of a direction's price requests: SAMO_SEARCH_CURRENCY when the direction lists it,
   * otherwise its search form's (`selected`; the first one when none is), from
   * `SearchTour_CURRENCIES`, reused for SAMO_CURRENCY_TTL_MS; undefined when the direction lists
   * none (`no_results` included): nothing is sold there. Callers that ask at the same moment —
   * the windows of a search, and other searches of the process (the adapter is one per supplier)
   * — share one request. It is made with no caller's signal, bounded by the transport's own
   * timeout; each caller waits for it only until its own signal aborts, so one caller giving up
   * neither fails the others nor makes itself wait. Only a currency found is kept: a failure is
   * the failure of the searches that asked, and the next search asks again.
   */
  #currencyOf(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions,
  ): Promise<string | undefined> {
    const key = `${departureId}:${countryId}`;
    const known = this.#currencies.get(key);
    if (known && known.until > performance.now()) return Promise.resolve(known.id);
    let lookup = this.#currencyLookups.get(key);
    if (lookup === undefined) {
      lookup = this.#lookUpCurrency(key, departureId, countryId).finally(() => {
        this.#currencyLookups.delete(key);
      });
      // Every caller may give up before the lookup ends: its failure must never go unhandled.
      lookup.catch(() => undefined);
      this.#currencyLookups.set(key, lookup);
    }
    return untilAborted(lookup, options.signal);
  }

  async #lookUpCurrency(
    key: string,
    departureId: string,
    countryId: string,
  ): Promise<string | undefined> {
    const { items } = await this.#rows(
      'SearchTour_CURRENCIES',
      CurrencySchema,
      departureId,
      countryId,
      {},
      (row) => row,
    );
    const chosen =
      items.find((currency) => isCode(currency, SAMO_SEARCH_CURRENCY)) ??
      items.find((currency) => currency.selected === true) ??
      items[0];
    if (chosen === undefined) return undefined;
    this.#currencies.set(key, { id: chosen.id, until: performance.now() + SAMO_CURRENCY_TTL_MS });
    return chosen.id;
  }

  /**
   * The rates of a direction's currencies (`SearchTour_CURRENCIES`, stage 10, part 59): the same
   * for every direction of Kompas (the probe of 2026-12-07, five directions). Not cached: read once
   * a day.
   */
  async listCurrencyRates(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierCurrencyRate[]> {
    const action = 'SearchTour_CURRENCIES';
    const params = this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId });
    return readCurrencyRates(await this.#call(action, RowsSchema, params, options));
  }

  async listTours(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierTour>> {
    return this.#rows(
      'SearchTour_TOURS',
      TourSchema,
      departureId,
      countryId,
      { ...options, minTimeoutMs: SAMO_CALENDAR_TIMEOUT_MS },
      (tour) => ({ externalId: tour.id, name: tour.name }),
    );
  }

  async listCheckIns(
    departureId: string,
    countryId: string,
    tourIds: readonly string[] = [],
    options: SupplierCallOptions = {},
  ): Promise<string[]> {
    this.#idList('SearchTour_CHECKIN', 'TOURS', tourIds);
    const days = await this.#checkIns(
      departureId,
      countryId,
      tourIds.length === 0 ? {} : { TOURS: tourIds.join(',') },
      options,
    );
    return days.map((day) => day.date);
  }

  /** The days of a direction with the seats for the party (stage 10, part 75): `ADULT`, `CHILD`. */
  async listCheckInSeats(
    departureId: string,
    countryId: string,
    party: { adults: number; children: number },
    options: SupplierCallOptions = {},
  ): Promise<SupplierCheckInDay[]> {
    return this.#checkIns(
      departureId,
      countryId,
      { ADULT: party.adults, CHILD: party.children },
      options,
    );
  }

  /** `SearchTour_CHECKIN` of a direction with `filters` (checkInDays); `no_results` — no day. */
  async #checkIns(
    departureId: string,
    countryId: string,
    filters: SamoParams,
    options: SupplierCallOptions,
  ): Promise<SupplierCheckInDay[]> {
    const action = 'SearchTour_CHECKIN';
    const params: SamoParams = {
      ...this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId }),
      ...filters,
    };
    try {
      const answer = await this.transport.call(action, CheckInsSchema, params, {
        ...options,
        minTimeoutMs: SAMO_CALENDAR_TIMEOUT_MS,
      });
      return checkInDays(answer);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [];
      throw error;
    }
  }

  /** A directory of a departure city and a country, read row by row (`readRows`). */
  async #rows<S extends z.ZodType, T>(
    action: string,
    row: S,
    departureId: string,
    countryId: string,
    options: SupplierCallOptions & { minTimeoutMs?: number },
    map: (value: z.output<S>) => T,
  ): Promise<SupplierListing<T>> {
    const params = this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId });
    const values = await this.#call(action, RowsSchema, params, options);
    return readRows(action, values, row, map);
  }

  /**
   * A call whose "nothing matches" (`no_results`: a departure city with no countries left, a
   * country with no hotels on sale) is an empty directory, not a failure.
   */
  async #call<S extends z.ZodType<unknown[]>>(
    action: string,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions & { minTimeoutMs?: number },
  ): Promise<z.output<S>> {
    try {
      return await this.transport.call(action, schema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [] as z.output<S>;
      throw error;
    }
  }

  /**
   * The request an offer was found by (`SupplierOffer.request`), read back; an offer of another
   * kind — not of a SAMO search, or stored by a release that lacked a field — is refused before
   * any request.
   */
  #offerRequest(snapshot: SupplierOfferSnapshot): SamoOfferRequest {
    const parsed = SamoOfferRequestSchema.safeParse(snapshot.request);
    if (!parsed.success) {
      throw new SupplierError({
        code: 'bad_request',
        action: 'SearchTour_PRICES',
        detail: 'the offer was not found by a SAMO search: nothing to ask again',
      });
    }
    return parsed.data;
  }

  /** A page of `SearchTour_PRICES`; "nothing matches" (`no_results`) is a page without prices. */
  async #prices(params: SamoParams, options: SupplierCallOptions): Promise<SamoPricesPage> {
    try {
      return await this.transport.call('SearchTour_PRICES', PricesPageSchema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return { prices: [] };
      throw error;
    }
  }

  /** A list of ids for a filter (`TOWNS=5,4302`): each one a SAMO id, refused before a request. */
  #idList(action: string, name: string, ids: readonly string[]): void {
    for (const id of ids) this.#params(action, { [name]: id });
  }

  /** Ids go into the request as they are: anything but a SAMO id is refused before a request. */
  #params(action: string, params: Record<string, string>): SamoParams {
    for (const [name, value] of Object.entries(params)) {
      if (!SAMO_ID.test(value)) {
        throw new SupplierError({
          code: 'bad_request',
          action,
          detail: `${name} must be a SAMO id`,
        });
      }
    }
    return params;
  }
}

/** Whether a currency of `SearchTour_CURRENCIES` is the one of ISO code `code`. */
function isCode(currency: z.output<typeof CurrencySchema>, code: string): boolean {
  return [currency.alias, currency.currencyISO].some((value) => value?.toUpperCase() === code);
}

/** `.townKey` for the path `['townKey']`; the row schemas are flat, their keys field names. */
function fieldPath(path: readonly PropertyKey[]): string {
  return path.map((key) => (typeof key === 'number' ? `[${key}]` : `.${String(key)}`)).join('');
}

/**
 * A hotel's place on the map: both coordinates within the globe's ranges. `0, 0` (a point in the
 * ocean) is how a missing place is often filled in, and one coordinate without the other places
 * nothing: both mean "no place", not a failed sync.
 */
function coordinates(
  latitude: number | undefined,
  longitude: number | undefined,
): { latitude: number; longitude: number } | undefined {
  if (latitude === undefined || longitude === undefined) return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  if (latitude === 0 && longitude === 0) return undefined;
  return { latitude, longitude };
}
