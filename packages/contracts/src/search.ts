import * as z from 'zod';
import { KGS_RATE_CURRENCIES } from './settings.js';

/*
 * The search of tours in the common model (spec, sections 5 and 6): a request names places as
 * people do — a departure city, a country, resorts, meal groups — and each supplier's catalog
 * turns the names into its own ids. The same request comes from the «Поиск туров» section (part
 * 5) and, in stage 4, from the AI.
 */

/** Longest name of a place or a meal group in a request. */
export const SEARCH_NAME_MAX_LENGTH = 100;
/** Resorts one request may name. */
export const SEARCH_MAX_RESORTS = 20;
/** Meal groups one request may name (`AI`, `UAI`, `BB`, …). */
export const SEARCH_MAX_MEALS = 10;
/** Adults of a party: one to nine. */
export const SEARCH_MAX_ADULTS = 9;
/** Children of a party: SAMO takes the ages of three at most (`AGES`). */
export const SEARCH_MAX_CHILDREN = 3;
/** A child is 0 to 17 years old; an older traveller is an adult. */
export const SEARCH_MAX_CHILD_AGE = 17;
/** Nights of a tour: one to thirty. */
export const SEARCH_MAX_NIGHTS = 30;
/**
 * Departure dates one request may span, both ends included: a month. A wider range would be
 * split into more date windows than a search may ask a supplier for.
 */
export const SEARCH_MAX_CHECK_IN_DAYS = 31;
/**
 * How far ahead the first departure date may be: eighteen months. Checked by the server with the
 * date that has passed; operators do not sell further ahead.
 */
export const SEARCH_MAX_DAYS_AHEAD = 548;
/** The largest budget accepted, in any currency. */
export const SEARCH_MAX_BUDGET = 100_000_000;
/** Currencies a budget may be given in: som and the currencies that have a som rate. */
export const BUDGET_CURRENCIES = ['KGS', ...KGS_RATE_CURRENCIES] as const;
export type BudgetCurrency = (typeof BUDGET_CURRENCIES)[number];

/** Offers in a page of a search's results (`POST /api/search`, `GET /api/searches/:id/offers`). */
export const SEARCH_PAGE_SIZE = 50;
/** Pages of a search's results one can ask for: a thousand pages are 50 000 offers. */
export const SEARCH_MAX_PAGE = 1_000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days from the ISO date `from` to the ISO date `to`: 0 for the same day. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/**
 * A list a client sends: its length is checked before its elements, so a request with a huge
 * list of bad values costs nothing to refuse (stage 1 plan, section 10, «Входные данные»).
 */
export function boundedList<T extends z.ZodType>(item: T, max: number) {
  return z.array(z.unknown()).max(max).pipe(z.array(item));
}

/** A name as a person writes it; matched against the catalogs without regard to case. */
export const SearchNameSchema = z.string().trim().min(1).max(SEARCH_NAME_MAX_LENGTH);

const IsoDateSchema = z.iso.date();

/** Both ends are dates: the order and the days between say nothing of an end that is not one. */
const bothDays = (range: { from: unknown; to: unknown }) =>
  IsoDateSchema.safeParse(range.from).success && IsoDateSchema.safeParse(range.to).success;

/**
 * Departure dates, both ends included. An end that is not a date is told of alone (stage 10, part
 * 91: before, a cleared first date was also «too many days»).
 */
export const CheckInRangeSchema = z
  .object({ from: IsoDateSchema, to: IsoDateSchema })
  .refine((range) => !bothDays(range) || range.to >= range.from, {
    path: ['to'],
    message: 'The last date comes before the first',
  })
  // `too_big` with the most days, not a custom issue (stage 10, part 91): the form of «Поиск
  // туров» tells it from the dates in the wrong order by the code of a 400, and names the limit.
  .superRefine((range, context) => {
    if (!bothDays(range) || daysBetween(range.from, range.to) < SEARCH_MAX_CHECK_IN_DAYS) return;
    context.addIssue({
      code: 'too_big',
      origin: 'number',
      maximum: SEARCH_MAX_CHECK_IN_DAYS,
      inclusive: true,
      input: range.to,
      path: ['to'],
      message: `At most ${SEARCH_MAX_CHECK_IN_DAYS} days of departure dates`,
    });
  });

const NightsSchema = z.int().min(1).max(SEARCH_MAX_NIGHTS);

/** Nights of the tour, both ends included. */
export const NightsRangeSchema = z
  .object({ from: NightsSchema, to: NightsSchema })
  .refine((range) => range.to >= range.from, {
    path: ['to'],
    message: 'The longest stay is shorter than the shortest',
  });

/** The most to pay for the tour, in som or in a currency that has a som rate. */
export const BudgetSchema = z.object({
  max: z.number().positive().max(SEARCH_MAX_BUDGET),
  currency: z.enum(BUDGET_CURRENCIES),
});
export type Budget = z.infer<typeof BudgetSchema>;

/**
 * Body of `POST /api/search`: a request in the common model (spec, section 6). Places and meal
 * groups by name; stars as numbers (a hotel of `****` has 4); the optional lists may be left out.
 * Whether the first departure date is still ahead is checked by the server, which knows the date.
 */
export const SearchQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
  resorts: boundedList(SearchNameSchema, SEARCH_MAX_RESORTS).default([]),
  checkIn: CheckInRangeSchema,
  nights: NightsRangeSchema,
  adults: z.int().min(1).max(SEARCH_MAX_ADULTS),
  childrenAges: boundedList(z.int().min(0).max(SEARCH_MAX_CHILD_AGE), SEARCH_MAX_CHILDREN).default(
    [],
  ),
  meals: boundedList(SearchNameSchema, SEARCH_MAX_MEALS).default([]),
  stars: boundedList(z.int().min(1).max(5), 5).default([]),
  budget: BudgetSchema.optional(),
});
/** A request as the server reads it: the lists are always there. */
export type SearchQuery = z.infer<typeof SearchQuerySchema>;
/** A request as a client writes it: the lists may be left out. */
export type SearchQueryInput = z.input<typeof SearchQuerySchema>;

/**
 * The error kinds of a supplier (spec, section 5; the API's `suppliers/supplier-error.ts` has the
 * same list, a test checks that the two agree).
 */
export const SUPPLIER_ERROR_KINDS = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
] as const;
export type SupplierErrorKind = (typeof SUPPLIER_ERROR_KINDS)[number];

/**
 * Places left: `yes` — there are, `few` — few, `request` — on request, `no` — none, `unknown` —
 * the supplier did not say (SAMO: `Y`, `F`, `R`, `N`).
 */
export const OFFER_AVAILABILITY = ['yes', 'few', 'request', 'no', 'unknown'] as const;
export type OfferAvailability = (typeof OFFER_AVAILABILITY)[number];

/** An offer as a list of results shows it: the short fields (spec, section 6, step 8). */
export const OfferSummarySchema = z.object({
  id: z.uuid(),
  /** The supplier's code (`kompas`). */
  supplier: z.string(),
  hotel: z.string(),
  resort: z.string(),
  /** 1 to 5, read from the supplier's category; null when it has no number (`HV-1`, a villa). */
  stars: z.int().nullable(),
  /** The category as the supplier writes it (`*****`, `4+`); null when it gave none. */
  category: z.string().nullable(),
  room: z.string(),
  meal: z.string(),
  checkIn: z.iso.date(),
  nights: z.int(),
  adults: z.int(),
  childrenAges: z.array(z.int()),
  /** The supplier's price for the whole party, in the supplier's currency. */
  price: z.number(),
  currency: z.string(),
  /**
   * The same price in som, for reference: by the rate of the settings at the time of the search;
   * null when that currency had no rate.
   */
  priceKgs: z.number().nullable(),
  /** Som per unit of `currency` used for `priceKgs`; null with it. */
  kgsRate: z.number().nullable(),
  hotelAvailability: z.enum(OFFER_AVAILABILITY),
  /** Seats on the flight there and back. */
  flightThere: z.enum(OFFER_AVAILABILITY),
  flightBack: z.enum(OFFER_AVAILABILITY),
  /** Confirmed at once on booking; null when the supplier did not say. */
  instantConfirmation: z.boolean().nullable(),
  /**
   * The link of the hotel for the customer (stage 6, part 5c): its page at Booking.com when the
   * worker found or a manager set one, else its page at Kompas; null when neither is known.
   */
  hotelLink: z.url({ protocol: /^https$/ }).nullable(),
  /** The link to this tour at Kompas with the search filled in; null when it cannot be built. */
  tourLink: z.url({ protocol: /^https$/ }).nullable(),
});
export type OfferSummary = z.infer<typeof OfferSummarySchema>;

/**
 * How a supplier took part in a search: `ok` — every request answered (`no_results` is an answer:
 * nothing matches); `partial` — some of its requests failed, or a range it refused as too wide
 * was searched narrower (`narrowed`); `failed` — all of its requests failed; `not_searched` —
 * nothing was asked (see `skipReason`).
 */
export const SEARCH_SUPPLIER_OUTCOMES = ['ok', 'partial', 'failed', 'not_searched'] as const;
export type SearchSupplierOutcome = (typeof SEARCH_SUPPLIER_OUTCOMES)[number];

/**
 * Why a supplier was not asked: `resorts` — none of the resorts, `meals` — none of the meal groups
 * of the request are in its catalog; `request_cap` — the limit of requests per search was smaller
 * than the number of suppliers; `other_supplier` — of the searches stored before stage 10, part 45
 * (the main supplier of a country of part 31 had offers, the others were not asked; every supplier
 * is asked now); `no_route` — the supplier does not sell the country from the departure city
 * (stage 10, part 45: «туров нет» of the panel).
 */
export const SEARCH_SKIP_REASONS = [
  'resorts',
  'meals',
  'request_cap',
  'other_supplier',
  'no_route',
] as const;
export type SearchSkipReason = (typeof SEARCH_SKIP_REASONS)[number];

export const SearchSupplierStatusSchema = z.object({
  supplier: z.string(),
  name: z.string(),
  outcome: z.enum(SEARCH_SUPPLIER_OUTCOMES),
  /** Requests sent to it, a narrowed repeat included. */
  requests: z.int(),
  /** Its offers in the results. */
  offers: z.int(),
  /**
   * The supplier refused a range as too wide, and the repeat asked for a narrower one: part of
   * the dates or nights was not searched at this supplier.
   */
  narrowed: z.boolean(),
  /**
   * The kind of its first failure, a failure of the supplier's own first; null when nothing
   * failed.
   */
  error: z.enum(SUPPLIER_ERROR_KINDS).nullable(),
  /**
   * Every failure was a `timeout` of ours: the requests waited for a free slot, held by our own
   * other requests to this supplier (other searches at the same time), and the supplier never got
   * the whole time. Shown as «занято нашими запросами», not «не ответил»; not the supplier's
   * failure, so the error journal (part 6) leaves it out.
   */
  busy: z.boolean(),
  skipReason: z.enum(SEARCH_SKIP_REASONS).nullable(),
  /**
   * The pages of its answers left unread (stage 10, part 84: the search of the hotels named of the
   * page reads three pages of a window at most): absent — every page read, or not counted.
   */
  pagesUnread: z.int().min(0).optional(),
});
export type SearchSupplierStatus = z.infer<typeof SearchSupplierStatusSchema>;

/**
 * Why the AI's list has an offer (stage 9, part 3): among the cheapest, a hotel the agency advises
 * (stage 10, part 1: `priority_hotels`), the best rated by guests, a package on a block of seats, or
 * the rest by price. Stage 10, part 65: no place of a family room of a party of four or more (the
 * owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров»).
 */
export const OFFER_PICK_REASONS = [
  'cheapest',
  'agency_pick',
  'top_rated',
  'block',
  'more',
] as const;
export type OfferPickReason = (typeof OFFER_PICK_REASONS)[number];

/**
 * Why the variant of a hotel the AI's list gives a family is not the cheapest of the hotel (stage
 * 9, part 6): the cheapest left a child without a bed of its own, or had no meal for a party with
 * children. Stage 10, part 65: no family room for two children — the rule «семейный номер от 2
 * детей» of 2026-11-17 cancelled by the owner on 2026-12-08.
 */
export const OFFER_CHOICE_REASONS = ['child_bed', 'meal'] as const;
export type OfferChoiceReason = (typeof OFFER_CHOICE_REASONS)[number];

/** Whether each child has a bed of its own in a placement: yes, no, or the placement does not tell. */
export const CHILD_BEDS = ['yes', 'no', 'unknown'] as const;
export type ChildBed = (typeof CHILD_BEDS)[number];

/**
 * Whether a variant holds the party (stage 10, part 92 — the owner, 2026-12-10: «говорить клиенту
 * только подходящие варианты»): `fits`, `not`, or `unknown` — the supplier said too little.
 */
export const PARTY_FITS = ['fits', 'not', 'unknown'] as const;
export type PartyFit = (typeof PARTY_FITS)[number];

/**
 * What the places of the children must be (stage 10, part 92): `default` — the owner's rule (one
 * child at most sleeps with the parents, each other has a place of its own); `each_own` — each
 * child has a place of its own (the customer asked); `without_ok` — the children may sleep without
 * places of their own (the customer asked for cheaper without extra beds).
 */
export const CHILD_PLACES = ['default', 'each_own', 'without_ok'] as const;
export type ChildPlaces = (typeof CHILD_PLACES)[number];

/**
 * What of the variant listed for a family does not suit it (stage 9, part 6): no variant of the
 * hotel gives each child a bed of its own; the placement does not tell; room only; the flight there
 * in the deep of the night (no family room since stage 10, part 65).
 */
export const OFFER_CHOICE_MINUSES = [
  'no_child_bed',
  'child_bed_unknown',
  'room_only',
  'night_flight',
] as const;
export type OfferChoiceMinus = (typeof OFFER_CHOICE_MINUSES)[number];

/**
 * The variant of a hotel the AI's list gives a family, chosen among every variant of the hotel
 * (stage 9, part 6): why it is not the cheapest, the beds of the children, what does not suit, and
 * the cheapest variant of the hotel when it is not this one. Built for each search, never stored.
 */
export const OfferChoiceSchema = z.object({
  why: z.array(z.enum(OFFER_CHOICE_REASONS)),
  /** Null — no child of the party needs a bed of its own (none, or all under 2). */
  childBed: z.enum(CHILD_BEDS).nullable(),
  minuses: z.array(z.enum(OFFER_CHOICE_MINUSES)),
  /** The cheapest variant of the hotel, in its supplier's words; null — it is this one. */
  cheaper: z
    .object({
      room: z.string(),
      placement: z.string().nullable(),
      meal: z.string(),
      price: z.number(),
      currency: z.string(),
      priceKgs: z.number().nullable(),
    })
    .nullable(),
  /** The variants of the hotel the choice was made among. */
  variants: z.int(),
});
export type OfferChoice = z.infer<typeof OfferChoiceSchema>;

/**
 * A search that ran (or one that ran a few minutes ago with the same request: `cached`). Offers
 * come sorted by price, cheapest first: by the price in som; those without one after them.
 */
export const SearchResultsSchema = z.object({
  kind: z.literal('results'),
  searchId: z.uuid(),
  /**
   * A supplier did not answer in full, or answered for a narrower range than asked: the results
   * may lack offers (spec, section 11). Partial results are never reused by the cache.
   */
  partial: z.boolean(),
  /** These are the results of an earlier search with the same request. */
  cached: z.boolean(),
  /** When the search ran. ISO 8601 with time zone. */
  searchedAt: z.iso.datetime({ offset: true }),
  suppliers: z.array(SearchSupplierStatusSchema),
  /** Offers found in all; `offers` is the first page of them. */
  total: z.int(),
  offers: z.array(OfferSummarySchema),
  /**
   * The budget was not applied to every offer (stage 4, part 7): the som rate of these currencies
   * is not set («Настройки → Бизнес»), so the offers they concern are kept whatever their price.
   * Currency codes, sorted; absent when the budget applied to all, or there is none.
   */
  budgetMissingRates: z.array(z.string()).optional(),
  /**
   * The AI's search (stage 9, part 3): why each offer of `offers` is in its list, by the offer's id
   * — the offers are then the list, by price; absent for the panel's search.
   */
  picks: z.record(z.uuid(), z.enum(OFFER_PICK_REASONS)).optional(),
  /**
   * The AI's search (stage 10, part 1): what the agency says of the hotel of an offer of `offers`
   * in its list of hotels, by the offer's id — whatever the reason of the offer; absent for the
   * panel's search, and for an offer whose hotel is not in it.
   */
  agencyNotes: z.record(z.uuid(), z.string()).optional(),
  /**
   * The AI's search of a family (stage 9, part 6): the variant of each hotel studied whole, by the
   * offer's id — why this one, and the cheapest; absent for an offer whose hotel was not studied,
   * and for the panel's search.
   */
  choices: z.record(z.uuid(), OfferChoiceSchema).optional(),
});
export type SearchResults = z.infer<typeof SearchResultsSchema>;

/**
 * Response of `GET /api/search/budget-currencies` (stage 4, part 7): the currencies a budget is
 * applied in now — som, the currency the suppliers price most tours in, and every currency with a
 * som rate — in the order of BUDGET_CURRENCIES.
 */
export const BudgetCurrenciesResponseSchema = z.object({
  currencies: z.array(z.enum(BUDGET_CURRENCIES)),
});
export type BudgetCurrenciesResponse = z.infer<typeof BudgetCurrenciesResponseSchema>;

/** The field of a request whose names no supplier knows. */
export const SEARCH_UNKNOWN_FIELDS = ['departure', 'country', 'resorts', 'meals'] as const;
export type SearchUnknownField = (typeof SEARCH_UNKNOWN_FIELDS)[number];

/** Longest list of options an unknown name is answered with. */
export const SEARCH_MAX_OPTIONS = 500;

/**
 * A request with a name no supplier that can be searched knows (spec, section 6, step 1): no
 * supplier was asked; `options` are the names that would work in that field, sorted.
 */
export const SearchUnknownSchema = z.object({
  kind: z.literal('unknown'),
  field: z.enum(SEARCH_UNKNOWN_FIELDS),
  /** The names of the request that matched nothing. */
  values: z.array(z.string()),
  options: z.array(z.string()),
});
export type SearchUnknown = z.infer<typeof SearchUnknownSchema>;

/**
 * Why nobody can be searched at all: `no_suppliers` — no supplier is switched on and configured
 * (its address and token are not set, say); `no_catalog` — those that are have no departure city
 * in their catalogs yet (the first sync has not run or found nothing).
 */
export const SEARCH_UNAVAILABLE_REASONS = ['no_suppliers', 'no_catalog'] as const;
export type SearchUnavailableReason = (typeof SEARCH_UNAVAILABLE_REASONS)[number];

/**
 * The search cannot be made now, whatever the request (spec, section 11: a technical problem, not
 * "no tours"): nobody was asked and nothing is stored.
 */
export const SearchUnavailableSchema = z.object({
  kind: z.literal('unavailable'),
  reason: z.enum(SEARCH_UNAVAILABLE_REASONS),
});
export type SearchUnavailable = z.infer<typeof SearchUnavailableSchema>;

/** Response of `POST /api/search`. */
export const SearchResponseSchema = z.discriminatedUnion('kind', [
  SearchResultsSchema,
  SearchUnknownSchema,
  SearchUnavailableSchema,
]);
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

/** Query of `GET /api/searches/:id/offers`: the page, from 1. */
export const SearchOffersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(SEARCH_MAX_PAGE).default(1),
});
export type SearchOffersQuery = z.infer<typeof SearchOffersQuerySchema>;

/** Response of `GET /api/searches/:id/offers`: a page of the sorted results. */
export const SearchOffersResponseSchema = z.object({
  searchId: z.uuid(),
  page: z.int(),
  pageSize: z.int(),
  total: z.int(),
  offers: z.array(OfferSummarySchema),
});
export type SearchOffersResponse = z.infer<typeof SearchOffersResponseSchema>;

/**
 * What a recheck of the price found (spec, section 5): `same` — the offer is there at the same
 * price; `changed` — at another price (`newPrice`); `unavailable` — it is gone, out of places or
 * stopped; `unconfirmed` — the supplier could not be asked or did not answer (`error`), nothing is
 * known.
 */
export const RECHECK_STATUSES = ['same', 'changed', 'unavailable', 'unconfirmed'] as const;
export type RecheckStatus = (typeof RECHECK_STATUSES)[number];

/** Response of `POST /api/offers/:id/recheck`. Nothing is stored: the offer stays as it was. */
export const RecheckResponseSchema = z.object({
  offerId: z.uuid(),
  status: z.enum(RECHECK_STATUSES),
  /** The price of the offer when it was found. */
  price: z.number(),
  currency: z.string(),
  /** The price now: with `same` and `changed`; null otherwise. */
  newPrice: z.number().nullable(),
  /** The currency of `newPrice` (it may differ from `currency`); null without a new price. */
  newCurrency: z.string().nullable(),
  /** `newPrice` in som by today's rate of the settings; null without a rate or a new price. */
  newPriceKgs: z.number().nullable(),
  kgsRate: z.number().nullable(),
  /** With `unconfirmed`: the kind of the supplier's failure, null when it was not asked. */
  error: z.enum(SUPPLIER_ERROR_KINDS).nullable(),
  /** ISO 8601 with time zone. */
  checkedAt: z.iso.datetime({ offset: true }),
});
export type RecheckResponse = z.infer<typeof RecheckResponseSchema>;

/** `code` values of ApiError the search routes answer with. The admin panel translates by code. */
export const SearchErrorCode = {
  /** 404: no search with this id (a wrong id, or one removed after 30 days). */
  searchNotFound: 'SEARCH_NOT_FOUND',
  /** 404: no offer with this id. */
  offerNotFound: 'OFFER_NOT_FOUND',
  /** 404: the search has no offer of this hotel, or its hotel cannot be searched now (part 45). */
  hotelNotInSearch: 'SEARCH_HOTEL_NOT_FOUND',
  /**
   * 409: the variants of one text for the customer are of different parties or departures (stage
   * 10, part 58): the head of the text cannot be one — each is copied apart.
   */
  offersDiffer: 'SEARCH_OFFERS_DIFFER',
} as const;
