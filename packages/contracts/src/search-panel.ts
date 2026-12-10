import * as z from 'zod';
import { MEAL_CLASSES } from './meal-rules.js';
import { PRIORITY_HOTEL_MARKS } from './priority-hotels.js';
import {
  boundedList,
  OfferSummarySchema,
  PARTY_FITS,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_NIGHTS,
  SEARCH_MAX_RESORTS,
  SearchNameSchema,
  SearchQuerySchema,
  type SearchSupplierStatus,
  SearchSupplierStatusSchema,
} from './search.js';

/*
 * The «Поиск туров» page of the panel (stage 10, part 45 — the owner, 2026-12-01: «как поиск на
 * tourvisor.ru»: every supplier at once, the best of each, the hotels as cards with the variants of
 * every supplier under them, the filters of the results without a new search). The search itself is
 * `POST /api/search`; its offers as the page shows them — `GET /api/searches/:id/panel`.
 */

/** The hotels of a search the form names at most (SAMO `HOTELS` of each supplier). */
export const SEARCH_PANEL_HOTELS_MAX = 10;
/** The suppliers of the form at most. */
export const SEARCH_PANEL_SUPPLIERS_MAX = 10;
/** The offers the page gets of a search at most; the rest are told as not shown (`truncated`). */
export const SEARCH_PANEL_MAX_OFFERS = 3_000;
/** The offers whose required extras one request asks at most (LIST_CHARGES_MAX of the API). */
export const SEARCH_PANEL_CHARGES_MAX = 20;
/** The hotels the search of the form by name answers with at most. */
export const SEARCH_PANEL_HOTEL_OPTIONS_MAX = 20;
/** The photos of a hotel a card gets at most. */
export const SEARCH_PANEL_PHOTOS_MAX = 8;
/** The longest description of a hotel a card gets, in characters (the window reads the whole). */
export const SEARCH_PANEL_DESCRIPTION_MAX = 400;

/** A hotel of one supplier, as the supplier's catalog has it. */
export const SupplierHotelRefSchema = z.object({
  supplierId: z.uuid(),
  hotelExternalId: z.string().min(1).max(100),
});
export type SupplierHotelRef = z.infer<typeof SupplierHotelRefSchema>;

/** A hotel the form names: its key (the hotel it stands for) and its ids at the suppliers. */
export const SearchPanelHotelAskSchema = z.object({
  key: z.string().min(1).max(200),
  name: z.string().max(200),
  at: boundedList(SupplierHotelRefSchema, SEARCH_PANEL_SUPPLIERS_MAX).pipe(
    z.array(SupplierHotelRefSchema).min(1),
  ),
});
export type SearchPanelHotelAsk = z.infer<typeof SearchPanelHotelAskSchema>;

/**
 * Body of `POST /api/search`: the request and what the page asks besides it — the meal of a class
 * and above («BB и лучше», `mealFrom`), the hotels named (`hotels`), the suppliers ticked
 * (`suppliers`, codes; none — every one), the later pages of the suppliers («Найти больше туров»,
 * `more`), and the id the page reads who has answered by while the search runs (`progressId`).
 */
export const SearchPanelRequestSchema = SearchQuerySchema.extend({
  mealFrom: z.enum(MEAL_CLASSES).optional(),
  hotels: boundedList(SearchPanelHotelAskSchema, SEARCH_PANEL_HOTELS_MAX).optional(),
  suppliers: boundedList(z.string().min(1).max(50), SEARCH_PANEL_SUPPLIERS_MAX).optional(),
  more: z.boolean().optional(),
  progressId: z.uuid().optional(),
});
export type SearchPanelRequest = z.infer<typeof SearchPanelRequestSchema>;
export type SearchPanelRequestInput = z.input<typeof SearchPanelRequestSchema>;

/** Response of `GET /api/search/progress/:id`: the suppliers that have answered so far. */
export const SearchProgressResponseSchema = z.object({
  suppliers: z.array(SearchSupplierStatusSchema),
});
export type SearchProgressResponse = z.infer<typeof SearchProgressResponseSchema>;

/** The flight of a tour: a charter (a block of seats) or a scheduled flight. */
export const PANEL_FLIGHT_KINDS = ['charter', 'regular'] as const;
export type PanelFlightKind = (typeof PANEL_FLIGHT_KINDS)[number];

/** A required extra of an offer (stage 10, part 41), of the whole party. */
export const PanelChargeSchema = z.object({
  name: z.string(),
  date: z.iso.date().nullable(),
  amount: z.number(),
  currency: z.string(),
});
export type PanelCharge = z.infer<typeof PanelChargeSchema>;

/**
 * The required extras of an offer as the suppliers told them (stage 10, part 41): `found` — some;
 * `none` — none; `unknown` — a room did not answer. `total` — the price of the tour and the required
 * extras of its currency; those of another currency apart, never added.
 */
export const PanelChargesSchema = z.object({
  status: z.enum(['found', 'none', 'unknown']),
  complete: z.boolean(),
  total: z.number(),
  currency: z.string(),
  required: z.array(PanelChargeSchema),
  otherCurrency: z.array(PanelChargeSchema),
});
export type PanelCharges = z.infer<typeof PanelChargesSchema>;

/**
 * How the children of an offer sleep (stage 10, part 73 — the owner, 2026-12-08: «в колонке номер
 * показывать инфо по доп кроватям для детей»), as the server reads the placement for the bot
 * (childBedForAi): `own` — each child that needs a bed has one of its own (`children` — how many need
 * one); `shared` — `children` of them have none (childrenWithoutBed).
 */
export const PanelChildBedSchema = z.object({
  bed: z.enum(['own', 'shared']),
  children: z.int().min(1),
});
export type PanelChildBed = z.infer<typeof PanelChildBedSchema>;

/**
 * Whether the party of the search sleeps in the variant (stage 10, part 92 — the owner, 2026-12-10:
 * «говорить клиенту только подходящие варианты»), by the owner's rule (no more than one child
 * without a place of its own): `fits`, `not`, `unknown` — the supplier does not tell; `reason` — why,
 * in words for a manager.
 */
export const PanelPartyFitSchema = z.object({
  fit: z.enum(PARTY_FITS),
  reason: z.string(),
});
export type PanelPartyFit = z.infer<typeof PanelPartyFitSchema>;

/**
 * An offer as the page shows it: the short fields, the hotel it stands for (`hotelKey`: one hotel
 * of two suppliers is one key), the flight (`flightKind`, the program as the supplier names it, the
 * flight as it writes it), the class of its meal, and its required extras when they are known.
 */
export const PanelOfferSchema = OfferSummarySchema.extend({
  hotelKey: z.string(),
  flightKind: z.enum(PANEL_FLIGHT_KINDS),
  program: z.string().nullable(),
  flight: z.string().nullable(),
  mealClass: z.enum(MEAL_CLASSES).nullable(),
  charges: PanelChargesSchema.nullable(),
  /** The placement as the supplier sent it (`2+2(4-11,99)one exb`); null — none (stage 10, part 73). */
  placement: z.string().nullable(),
  /** How the children sleep in it; null — no child needs a bed, or the placement does not tell. */
  childBed: PanelChildBedSchema.nullable(),
  /** Whether the party sleeps in it (stage 10, part 92); absent — a server before it. */
  partyFit: PanelPartyFitSchema.optional(),
});
export type PanelOffer = z.infer<typeof PanelOfferSchema>;

/**
 * A hotel of a search as its card shows it, from what is stored of it: its stars, resort, photos and
 * the start of its description (supplier_hotel_details), the rating of the guests by enough of them
 * (hotel_links, `search.minReviews`), the agency's mark and its line of the beach (priority_hotels).
 * Null — not known: the card shows nothing in its place.
 */
export const PanelHotelSchema = z.object({
  key: z.string(),
  name: z.string(),
  stars: z.int().nullable(),
  category: z.string().nullable(),
  resort: z.string(),
  /** Out of 10, one decimal; null — no rating of enough guests. */
  rating: z.number().nullable(),
  reviews: z.int().nullable(),
  photos: z.array(z.url({ protocol: /^https$/ })),
  description: z.string().nullable(),
  agency: z.object({ mark: z.enum(PRIORITY_HOTEL_MARKS), note: z.string().nullable() }).nullable(),
  beachLine: z.int().min(1).max(3).nullable(),
});
export type PanelHotel = z.infer<typeof PanelHotelSchema>;

/** Response of `GET /api/searches/:id/panel`: the hotels of a search and every offer of them. */
export const SearchPanelResponseSchema = z.object({
  searchId: z.uuid(),
  query: SearchQuerySchema,
  partial: z.boolean(),
  searchedAt: z.iso.datetime({ offset: true }),
  suppliers: z.array(SearchSupplierStatusSchema),
  hotels: z.array(PanelHotelSchema),
  /** Cheapest first, as the search sorted them. */
  offers: z.array(PanelOfferSchema),
  /** The search has more offers than SEARCH_PANEL_MAX_OFFERS: the dearest are not here. */
  truncated: z.boolean(),
});
export type SearchPanelResponse = z.infer<typeof SearchPanelResponseSchema>;

/** Body of `POST /api/searches/:id/charges`: the offers whose required extras are asked. */
export const PanelChargesRequestSchema = z.object({
  offerIds: boundedList(z.uuid(), SEARCH_PANEL_CHARGES_MAX).pipe(z.array(z.uuid()).min(1)),
});
export type PanelChargesRequest = z.infer<typeof PanelChargesRequestSchema>;

/** Response of `POST /api/searches/:id/charges`: by the offer's id; an offer not answered is absent. */
export const PanelChargesResponseSchema = z.object({
  charges: z.record(z.uuid(), PanelChargesSchema),
});
export type PanelChargesResponse = z.infer<typeof PanelChargesResponseSchema>;

/**
 * Body of `POST /api/searches/:id/hotel-more`: the hotel of the search whose every variant is asked,
 * with the meal and the suppliers of the form (the list kept them; a hotel's search must too).
 */
export const PanelHotelMoreRequestSchema = z.object({
  hotelKey: z.string().min(1).max(200),
  mealFrom: z.enum(MEAL_CLASSES).optional(),
  suppliers: boundedList(z.string().min(1).max(50), SEARCH_PANEL_SUPPLIERS_MAX).optional(),
  /** «Обновить варианты» (stage 10, part 84): the suppliers are asked anew, not the cache. */
  fresh: z.boolean().optional(),
});
export type PanelHotelMoreRequest = z.infer<typeof PanelHotelMoreRequestSchema>;

/** Query of `GET /api/search/hotels`: the country of the form and words of the name. */
export const PanelHotelOptionsQuerySchema = z.object({
  country: SearchNameSchema,
  q: z.string().trim().min(3).max(100),
});
export type PanelHotelOptionsQuery = z.infer<typeof PanelHotelOptionsQuerySchema>;

/** A hotel the form may name: its key, name, stars, resort and its ids at the suppliers. */
export const PanelHotelOptionSchema = z.object({
  key: z.string(),
  name: z.string(),
  stars: z.string().nullable(),
  resort: z.string(),
  at: z.array(SupplierHotelRefSchema),
});
export type PanelHotelOption = z.infer<typeof PanelHotelOptionSchema>;

/** Response of `GET /api/search/hotels`. */
export const PanelHotelOptionsResponseSchema = z.object({
  hotels: z.array(PanelHotelOptionSchema),
});
export type PanelHotelOptionsResponse = z.infer<typeof PanelHotelOptionsResponseSchema>;

/**
 * The hotels of a direction the list of the form gets at most (stage 10, part 50); more are left
 * out and told (`truncated`). Above a country of the catalogs (a few thousand hotels of both
 * suppliers), it only bounds the answer.
 */
export const SEARCH_PANEL_HOTEL_LIST_MAX = 6_000;

/** One resort from the address (`resorts=Кемер`), or several (`resorts=Кемер&resorts=Белек`). */
const ResortsQuerySchema = z.preprocess(
  (value) => (typeof value === 'string' ? [value] : value),
  boundedList(SearchNameSchema, SEARCH_MAX_RESORTS),
);

/** Query of `GET /api/search/hotel-list`: the city and the country of the form, its resorts. */
export const PanelHotelListQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
  /** None — every resort of the country. */
  resorts: ResortsQuerySchema.optional(),
});
export type PanelHotelListQuery = z.infer<typeof PanelHotelListQuerySchema>;

/**
 * A hotel of the list of the form: its key (the `hotelKey` of a card), the name, stars and resort
 * of its first row, its other names (Latin, another supplier's: the search of the list reads them
 * too), the agency's mark (`priority_hotels`), its ids at the suppliers — as a hotel the form names
 * (SearchPanelHotelAskSchema) takes them.
 */
export const PanelHotelListItemSchema = z.object({
  key: z.string().min(1).max(200),
  name: z.string(),
  stars: z.string().nullable(),
  resort: z.string(),
  aliases: z.array(z.string()),
  agency: z.enum(PRIORITY_HOTEL_MARKS).nullable(),
  at: z.array(SupplierHotelRefSchema).min(1).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
export type PanelHotelListItem = z.infer<typeof PanelHotelListItemSchema>;

/** Response of `GET /api/search/hotel-list`: the agency's hotels first, then by name. */
export const PanelHotelListResponseSchema = z.object({
  hotels: z.array(PanelHotelListItemSchema).max(SEARCH_PANEL_HOTEL_LIST_MAX),
  truncated: z.boolean(),
});
export type PanelHotelListResponse = z.infer<typeof PanelHotelListResponseSchema>;

/*
 * The days with departures of a direction for the calendar of the form (stage 10, part 74 — the
 * owner, 2026-12-08: «когда в поиске туров открываю календарь для выбора дат нужно там уже зеленым
 * показывать даты вылета есть или нет»): SAMO's `SearchTour_CHECKIN` of every supplier that sells
 * the country from the city.
 */

/** The days of one answer at most: SAMO counts some 18 months ahead (SEARCH_MAX_DAYS_AHEAD). */
export const PANEL_DEPARTURE_DATES_MAX = 1_000;

/**
 * The seats of a day of departure (stage 10, part 75 — the owner, 2026-12-08: «только дни с
 * местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым»), the best
 * first: `seats` — seats on the flight for the party (SAMO's `valid` 2 on the charter, 5 on a
 * scheduled flight), `few` — few (3), `unknown` — departures, the seats not told (1; 4 and 6 the
 * reference does not explain), `none` — none left, overbooking allowed (7).
 */
export const DEPARTURE_SEATS = ['seats', 'few', 'unknown', 'none'] as const;
export const DepartureSeatsSchema = z.enum(DEPARTURE_SEATS);
export type DepartureSeats = z.infer<typeof DepartureSeatsSchema>;

/** The adults the days are asked for when a request does not say (an older page): as a fresh form. */
export const DEPARTURE_DATES_ADULTS = 2;

/**
 * Query of `GET /api/search/departure-dates`: the city and the country as the form names them, and
 * the party the seats are for (part 75) — the bounds of the search form; none — two adults.
 */
export const PanelDepartureDatesQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
  adults: z.coerce.number().int().min(1).max(SEARCH_MAX_ADULTS).default(DEPARTURE_DATES_ADULTS),
  children: z.coerce.number().int().min(0).max(SEARCH_MAX_CHILDREN).default(0),
});
export type PanelDepartureDatesQuery = z.infer<typeof PanelDepartureDatesQuerySchema>;

/** A day with departures and the seats of its flight (part 75). */
export const PanelDepartureDaySchema = z.object({
  date: z.iso.date(),
  seats: DepartureSeatsSchema,
});
export type PanelDepartureDay = z.infer<typeof PanelDepartureDaySchema>;

/** A supplier asked for the days: `ok` — it answered, with days or without. */
export const PanelDepartureSupplierSchema = z.object({
  supplier: z.string(),
  name: z.string(),
  ok: z.boolean(),
});
export type PanelDepartureSupplier = z.infer<typeof PanelDepartureSupplierSchema>;

/**
 * Response of `GET /api/search/departure-dates`: the days with tours at any supplier, in order —
 * `days` with the best seats of each (part 75), `dates` the same days alone (part 74: a page loaded
 * before part 75 reads them); the suppliers asked (one without the days of departure is not); none
 * — nobody sells the direction.
 */
export const PanelDepartureDatesResponseSchema = z.object({
  dates: z.array(z.iso.date()).max(PANEL_DEPARTURE_DATES_MAX),
  days: z.array(PanelDepartureDaySchema).max(PANEL_DEPARTURE_DATES_MAX),
  suppliers: z.array(PanelDepartureSupplierSchema).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
export type PanelDepartureDatesResponse = z.infer<typeof PanelDepartureDatesResponseSchema>;

/*
 * The prices of the days of a month for the calendar of the form (stage 10, part 77 — the owner,
 * 2026-12-08: «Почему здесь все отмечается что есть. А по результатам нету… Как сделано в
 * tourvisor??», then «Хорошо делай все»): the cheapest tour of each day for the conditions of the
 * form — the request of prices of the search, by date — as Tourvisor's calendar shows the lowest
 * price under each number.
 */

/** The nights the prices are asked for when a request does not say: those of a fresh form. */
export const DEPARTURE_PRICES_NIGHTS = { from: 7, to: 10 } as const;

/** The days of a month at most. */
export const PANEL_DEPARTURE_PRICES_DAYS_MAX = 31;

/** A month of the calendar, `YYYY-MM`. */
export const CalendarMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** The ages of the children of the form in the address, `5,12`; empty or absent — none. */
const DepartureAgesSchema = z
  .string()
  .default('')
  .transform((text) => (text.trim() === '' ? [] : text.split(',')))
  .pipe(
    z
      .array(
        z
          .string()
          .trim()
          .regex(/^\d{1,2}$/)
          .transform(Number)
          .pipe(z.int().min(0).max(SEARCH_MAX_CHILD_AGE)),
      )
      .max(SEARCH_MAX_CHILDREN),
  );

/**
 * Query of `GET /api/search/departure-prices`: the city and the country as the form names them, the
 * month of the calendar, and what the price depends on — the adults, the ages of the children, the
 * nights «от – до» — within the bounds of the search form; not said — those of a fresh form.
 */
export const PanelDeparturePricesQuerySchema = z
  .object({
    departure: SearchNameSchema,
    country: SearchNameSchema,
    month: CalendarMonthSchema,
    adults: z.coerce.number().int().min(1).max(SEARCH_MAX_ADULTS).default(DEPARTURE_DATES_ADULTS),
    ages: DepartureAgesSchema,
    nightsFrom: z.coerce
      .number()
      .int()
      .min(1)
      .max(SEARCH_MAX_NIGHTS)
      .default(DEPARTURE_PRICES_NIGHTS.from),
    nightsTo: z.coerce
      .number()
      .int()
      .min(1)
      .max(SEARCH_MAX_NIGHTS)
      .default(DEPARTURE_PRICES_NIGHTS.to),
  })
  .refine((query) => query.nightsTo >= query.nightsFrom, {
    path: ['nightsTo'],
    message: 'The longest stay is shorter than the shortest',
  });
export type PanelDeparturePricesQuery = z.infer<typeof PanelDeparturePricesQuerySchema>;

/**
 * The cheapest tour of a day: the supplier's price in its currency, as the results of the search
 * give it, without the required extras (the calendar says «от»); in som by the rates of the
 * settings (null — no rate); its nights and the code of its supplier.
 */
export const PanelDeparturePriceSchema = z.object({
  date: z.iso.date(),
  price: z.number().nonnegative(),
  currency: z.string(),
  priceKgs: z.number().nonnegative().nullable(),
  nights: z.int().min(1),
  supplier: z.string(),
});
export type PanelDeparturePrice = z.infer<typeof PanelDeparturePriceSchema>;

/**
 * What the prices of a month of one supplier read by date (stage 10, part 79): the rows of its
 * answer (`rows`) and those that cannot be sold (`dropped`: a day whose cheapest row is such has no
 * price of it). Shown to an administrator under the legend of the calendar. Part 81 (the owner,
 * 2026-12-09: «почему отличается от компаса? … сделай как у них») took the requests of the hotels
 * of such days away: `topUps`, `toppedUp`, `unchecked` are sent as 0 one release more, so that a
 * page loaded before (its schema wants them) still reads the answer; the next release drops them.
 */
export const PanelDeparturePriceCountsSchema = z.object({
  rows: z.int().min(0),
  dropped: z.int().min(0),
  topUps: z.int().min(0).optional(),
  toppedUp: z.int().min(0).optional(),
  unchecked: z.int().min(0).optional(),
});
export type PanelDeparturePriceCounts = z.infer<typeof PanelDeparturePriceCountsSchema>;

/** A supplier of the prices of a month: whether it answered, and what it read (part 79). */
export const PanelDeparturePricesSupplierSchema = PanelDepartureSupplierSchema.extend({
  counts: PanelDeparturePriceCountsSchema.optional(),
});
export type PanelDeparturePricesSupplier = z.infer<typeof PanelDeparturePricesSupplierSchema>;

/**
 * Response of `GET /api/search/departure-prices`: the days of the month with a tour at any
 * supplier, in order, the cheapest of each; the suppliers asked; none — nobody sells the direction
 * or the month has passed. A day without a price is not a day without a tour (part 81): by date a
 * supplier does not answer a row of every day — the calendar colours the days by the seats of their
 * flights and tells a price when it has one. The `unchecked` days of part 79 are not sent (a page
 * loaded before reads none).
 */
export const PanelDeparturePricesResponseSchema = z.object({
  month: CalendarMonthSchema,
  days: z.array(PanelDeparturePriceSchema).max(PANEL_DEPARTURE_PRICES_DAYS_MAX),
  suppliers: z.array(PanelDeparturePricesSupplierSchema).max(SEARCH_PANEL_SUPPLIERS_MAX),
});
export type PanelDeparturePricesResponse = z.infer<typeof PanelDeparturePricesResponseSchema>;

/*
 * The text of variants for the customer and the page of the supplier's own search (stage 10, part
 * 58 — the owner, 2026-12-07: «кнопка скопировать шаблон… в таком же стиле», «перейти к
 * поставщику… страницу поиска с уже нашими данными всеми»).
 */

/** The variants of one text at most (the task of 2026-12-07, point 21: «не больше 5 вариантов»). */
export const OFFER_TEXT_MAX = 5;

/** Body of `POST /api/offers/client-text`: the variants, in any order (the text orders them by price). */
export const OfferClientTextRequestSchema = z.object({
  offerIds: boundedList(z.uuid(), OFFER_TEXT_MAX).pipe(z.array(z.uuid()).min(1)),
  /** The blocks of the hotels alone, without the head (stage 10, part 73: «только отель»). */
  hotelsOnly: z.boolean().optional(),
});
export type OfferClientTextRequest = z.infer<typeof OfferClientTextRequestSchema>;

/**
 * Response of `POST /api/offers/client-text`: the text the bot would send of these variants (the
 * same code, `offerListText`) — one variant without its number «№1».
 */
export const OfferClientTextResponseSchema = z.object({ text: z.string() });
export type OfferClientTextResponse = z.infer<typeof OfferClientTextResponseSchema>;

/**
 * Why the page of the supplier's search cannot be opened: `supplier` — no page of this supplier is
 * known (`search.supplierSearchPages`); `ids` — the offer keeps no ids of the supplier's search.
 */
export const SUPPLIER_LINK_MISSING = ['supplier', 'ids'] as const;
export type SupplierLinkMissing = (typeof SUPPLIER_LINK_MISSING)[number];

/**
 * Response of `GET /api/offers/:id/supplier-link`: the page of the supplier's search of the agency's
 * account with the variant filled in (`DOLOAD=1`), or why there is none; `choose` — what the page
 * does not take in its address and the manager picks there: the room and the meal.
 */
export const SupplierLinkResponseSchema = z.object({
  url: z.url({ protocol: /^https$/ }).nullable(),
  missing: z.enum(SUPPLIER_LINK_MISSING).nullable(),
  choose: z.object({ room: z.string(), meal: z.string() }),
});
export type SupplierLinkResponse = z.infer<typeof SupplierLinkResponseSchema>;

/**
 * Why a row of a supplier's answer to a search is not among its results (stage 10, part 83 — the
 * owner, 2026-12-10: the green rows of Kompas, «в компасе есть но у нас в админке не
 * отображаются»): not read (`unreadable`: a field the search needs missing or of another form);
 * stopped — the supplier's stop-sale (`stop_sale`), its stop of the special offer (`stop_spog`), a
 * stop flag of an unexpected form read as stopped (`stop_flag`); no rooms in the hotel
 * (`hotel_no_rooms`); no seats there or back (`flight_there_no`, `flight_back_no`); not the stars
 * or over the budget asked (`stars`, `budget`); a meal below the class the page asked (`meal`);
 * another hotel than the one asked (`other_hotel`); not the flight the customer asked the bot for
 * (`flight_asked`).
 */
export const SEARCH_ROW_REASONS = [
  'unreadable',
  'stop_sale',
  'stop_spog',
  'stop_flag',
  'hotel_no_rooms',
  'flight_there_no',
  'flight_back_no',
  'stars',
  'budget',
  'meal',
  'other_hotel',
  'flight_asked',
] as const;
export type SearchRowReason = (typeof SEARCH_ROW_REASONS)[number];

/** The rows dropped kept of each supplier of a search at most (stage 10, part 83). */
export const SEARCH_ROW_SAMPLES_MAX = 200;
/** The longest text of a row kept: a name, a value as the supplier sent it. */
export const SEARCH_ROW_TEXT_MAX = 200;
/** The longest name of a field of a row. */
export const SEARCH_ROW_FIELD_MAX = 40;

const RowTextSchema = z.string().max(SEARCH_ROW_TEXT_MAX);
const RowFieldSchema = z.string().max(SEARCH_ROW_FIELD_MAX);
const RowCountSchema = z.int().min(0);

/**
 * A row dropped, as the report keeps it: why; the first field an unreadable row failed on (`` — the
 * row itself; null — a row read); the hotel, the room and meal, the date and nights, the price and
 * the tour as far as they could be read; the supplier's own values of the fields the sale is
 * decided by, as it sent them (`stopSpog` → `"1"`).
 */
export const SearchRowSampleSchema = z.object({
  reason: z.enum(SEARCH_ROW_REASONS),
  field: RowFieldSchema.nullable(),
  hotel: RowTextSchema,
  category: RowTextSchema.nullable(),
  resort: RowTextSchema,
  room: RowTextSchema,
  meal: RowTextSchema,
  checkIn: RowTextSchema.nullable(),
  nights: z.int().nullable(),
  price: z.number().nullable(),
  currency: RowTextSchema.nullable(),
  tour: RowTextSchema.nullable(),
  raw: z.record(RowFieldSchema, RowTextSchema),
});
export type SearchRowSample = z.infer<typeof SearchRowSampleSchema>;

/**
 * What one supplier's answers to a search held (stage 10, part 83): the rows (read or not), those
 * kept, those dropped by why; the unreadable by the first field they failed on; the stops by a flag
 * of an unexpected form by the text of the stop flags (`stopSale="Y" stopSpog=""`); an answer with
 * dynamic tours, not asked (a `searchKey`); the pages of the windows read and those the supplier
 * counts, together; the rows dropped, SEARCH_ROW_SAMPLES_MAX at most, in the order of the answers.
 */
export const SupplierRowReportSchema = z.object({
  rows: RowCountSchema,
  kept: RowCountSchema,
  reasons: z.partialRecord(z.enum(SEARCH_ROW_REASONS), RowCountSchema),
  unreadable: z.record(RowFieldSchema, RowCountSchema),
  oddFlags: z.record(RowTextSchema, RowCountSchema),
  dynamic: z.boolean(),
  pages: z.object({ read: RowCountSchema, total: RowCountSchema }),
  samples: z.array(SearchRowSampleSchema).max(SEARCH_ROW_SAMPLES_MAX),
});
export type SupplierRowReport = z.infer<typeof SupplierRowReportSchema>;

/**
 * How a supplier took part in a search as it is stored (`searches.supplier_results`): the status
 * and, of the page's search, what its answers held (stage 10, part 83) — the answers of the search
 * and of its page leave `rows` out.
 */
export type StoredSupplierStatus = SearchSupplierStatus & { rows?: SupplierRowReport };

/**
 * Response of `GET /api/searches/:id/rows` (stage 10, part 83; the administrator's alone): what each
 * supplier's answers held; `report` null — none kept (not asked, a search of the AI, a search before
 * the part).
 */
export const SearchRowsResponseSchema = z.object({
  searchId: z.string(),
  suppliers: z.array(
    z.object({
      supplier: z.string(),
      name: z.string(),
      report: SupplierRowReportSchema.nullable(),
    }),
  ),
});
export type SearchRowsResponse = z.infer<typeof SearchRowsResponseSchema>;
