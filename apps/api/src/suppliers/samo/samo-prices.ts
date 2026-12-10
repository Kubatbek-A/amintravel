import { type OfferAvailability, SEARCH_ROW_FIELD_MAX, SEARCH_ROW_TEXT_MAX } from '@amin/contracts';
import * as z from 'zod';
import type {
  SupplierOffer,
  SupplierRowText,
  SupplierSearchQuery,
  SupplierUnreadRow,
} from '../travel-supplier.js';
import {
  samoBoolean,
  samoDate,
  samoDecimal,
  samoInteger,
  samoList,
  samoOptional,
  samoOptionalBoolean,
} from './samo-codecs.js';

/*
 * `SearchTour_PRICES`: its parameters, its answer and how a price becomes an offer of the common
 * model (`docs/discovery/06-samo-api-reference.md`, section 3). The answer is the form the live API
 * of Kompas sends (`apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.json`):
 * `{"SearchTour_PRICES":{"prices":[{…}],"pager":{"current":1,"total":6},"part":…,"searchKey":…}}`,
 * a hundred prices a page; ids, keys and nights as numbers, prices as strings. A plain list of
 * prices is read too.
 */

/**
 * `PARTITION_PRICE` of a search: the cheapest price of each hotel (32), so a page has one row per
 * hotel, cheapest first (`SORT=ASC`). The variants of a hotel are another request.
 */
export const SAMO_SEARCH_GROUPING = 32;

/**
 * `PARTITION_PRICE` of the nearest dates of an empty search (stage 10, part 9, `byDate`): the
 * cheapest price of each date of departure, not of each hotel — a row a date at most, and not a row
 * of every date that has tours: the owner's photo of 2026-12-09 (stage 10, part 81 — Thailand from
 * Almaty, December, 4 nights) had a price of one day of 23, none of the rows dropped as not sold,
 * while the search of 13–16.12 found 91 hotels. Checked live at Kompas on 2026-11-19 (Bishkek to
 * China, 7 nights: the window of 23.12–22.01 gave three rows, 06.01, 13.01 and 20.01); the same
 * window of 39 days it refuses (error 101, «Уменьшите интервал дат»), 31 days it takes.
 */
export const SAMO_DATES_GROUPING = 128;

/**
 * `PARTITION_PRICE` of a search of named hotels (stage 9, part 1: `find_hotel_tours`): the cheapest
 * price of each hotel on each date of the departure (128 + 32; reference, section 3 «Группировка»),
 * so a range of dates gives the prices of the hotel on every date it departs, not one row.
 */
export const SAMO_HOTEL_DATES_GROUPING = 128 + 32;

/**
 * `PARTITION_PRICE` of a recheck: the cheapest price of each combination of hotel (32), meal
 * (16), tour (8), placement (4), room (2) and program type (1), so the offer of the search is the
 * cheapest of its own group and comes back among the others. A sum of codes groups by each of
 * them: at Kompas the narrowed request answers a row per variant of the hotel (4 or 8 rows where
 * 32 alone gives one), and the offer of the search is among them (reference, section 7, question
 * 10).
 */
export const SAMO_RECHECK_GROUPING = 63;

/**
 * Added to `PARTITION_PRICE` of a search (stage 10, part 34b): the cheapest price of each tour too
 * (8, the code of the tour in SAMO_RECHECK_GROUPING) — a hotel's charter dearer than its scheduled
 * flight of the date is a row of its own when the tours of the flight asked are not known.
 */
export const SAMO_TOUR_GROUPING = 8;

/**
 * `PARTITION_PRICE` of the search of the hotels named of the page and of «Найти больше туров» of a
 * hotel (stage 10, part 84 — the owner, 2026-12-10: Al Maha Regency, 13.01.2027, 5 nights, Kompas
 * without «группировать результаты» lists nine rows and more, «у нас только 1»): the cheapest price
 * of each date (128) and of each combination of hotel, meal, tour, placement, room and program type
 * (63, the grouping of a recheck, checked live) — a row a variant of each date. The nights (64)
 * are no group of it: not checked live; a range of nights keeps the cheapest of a variant and date,
 * as 160 did.
 */
export const SAMO_ALL_VARIANTS_GROUPING = SAMO_DATES_GROUPING + SAMO_RECHECK_GROUPING;

/**
 * The flags of a price request, sent explicitly: their defaults are not documented and come from
 * the operator's search form (reference, section 3). `FREIGHT` and `FILTER` leave out tours whose
 * flights have no seats and hotels in stop-sale — the search drops those anyway (spec, section 6,
 * step 7), so the one page read holds more that can be sold; the rest restrict nothing: offers
 * confirmed later, promo programs, extra beds and the economy class are all for sale. `DYN_SEPARATE`
 * off: the two-step search of external tours is not used in v1.
 */
export const SAMO_PRICE_FLAGS = {
  FREIGHT: true,
  FILTER: true,
  MOMENT_CONFIRM: false,
  WITHOUT_PROMO: false,
  CHILD_IN_BED: false,
  COMFORTABLE_SEATS: false,
  DYN_SEPARATE: false,
} as const;

/**
 * The largest price and the most nights an offer can have: what the columns of `offers` hold
 * (`numeric(12,2)`, `smallint`), well above anything real. A price beyond is an unreadable row,
 * not a failed write of the whole search.
 */
export const SAMO_MAX_PRICE = 9_999_999_999;
export const SAMO_MAX_NIGHTS = 366;

/**
 * The longest offer id read. The live ids of Kompas are 270 characters (`0x` and hex): SAMO
 * encodes the offer's keys into it, so another installation with more keys may send a longer one;
 * a thousand leaves room for that and still stops a runaway value (the id is stored with every
 * offer and sent back by no request).
 */
export const SAMO_MAX_OFFER_ID_LENGTH = 1_000;

/** The longest link to a page of the supplier kept (`hotelUrl`, `tourUrl`). */
export const SAMO_LINK_MAX_LENGTH = 500;
/** A note (of the room, the meal, the special offer, the tour) is cut to this many characters. */
export const SAMO_NOTE_MAX_LENGTH = 1_000;
/** The features of a hotel kept (`attributes`), and the longest name of one. */
export const SAMO_ATTRIBUTES_MAX = 20;
export const SAMO_ATTRIBUTE_MAX_LENGTH = 100;

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we keep but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed room note must not cost the offer).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/** A flag we keep but do not need: a value of an unexpected form reads as not said. */
const extraFlag = samoOptionalBoolean.catch(undefined);

/**
 * A link to a page of the supplier, shown to a manager (stage 4, part 7): only `https://`, so
 * neither a script (`javascript:`) nor a page of the operator's own network (the example of the
 * documentation has `http://192.168.0.38/…`) ever becomes a link.
 */
const link = extra(
  z
    .string()
    .trim()
    .max(SAMO_LINK_MAX_LENGTH)
    // Checked as text first: a link of another scheme is not parsed as a URL at all (a page of
    // prices has a hundred of them, a large answer thousands).
    .startsWith('https://')
    .pipe(z.url({ protocol: /^https$/ })),
);

/** A note of the supplier: one text, cut to SAMO_NOTE_MAX_LENGTH. */
const note = extra(
  z
    .string()
    .trim()
    .transform((text) => text.slice(0, SAMO_NOTE_MAX_LENGTH)),
);

/** The name of a feature of a hotel, when it is a text; read without a schema (a hot loop). */
function featureName(item: unknown): string {
  if (!isRecord(item)) return '';
  const name = item['name'];
  return typeof name === 'string' ? name.trim() : '';
}

/**
 * The names of a hotel's features (`attributes`: `[{id, name, icon, note}]` — «Family», «2-я
 * береговая линия»), each once, at most SAMO_ATTRIBUTES_MAX; a feature without a name is left out.
 */
const attributes = extra(
  z.array(z.unknown()).transform((list) => {
    const names = new Set<string>();
    for (const item of list) {
      const text = featureName(item);
      if (text !== '') names.add(text.slice(0, SAMO_ATTRIBUTE_MAX_LENGTH));
      if (names.size === SAMO_ATTRIBUTES_MAX) break;
    }
    return [...names];
  }),
);

/**
 * A stop flag (`stopSale`, `stopSpog`): it decides whether the offer can be sold, so a value of an
 * unexpected form reads as stopped — an offer we cannot be sure of is not offered.
 */
const stopFlag = samoOptionalBoolean.catch(true);

/**
 * One price, read leniently: required are the fields an offer cannot do without — its id, the
 * departure date and nights, the hotel and its resort, the price and its currency; every other
 * field, of any form, is optional; fields not listed here are let through unread.
 */
export const PriceSchema = z.object({
  id: z.string().trim().min(1).max(SAMO_MAX_OFFER_ID_LENGTH),
  checkIn: samoDate,
  nights: samoInteger.pipe(z.int().min(1).max(SAMO_MAX_NIGHTS)),
  townKey: samoId,
  town: extra(z.string().trim()),
  hotelKey: samoId,
  hotel: z.string().trim().min(1),
  star: extra(z.string().trim()),
  room: extra(z.string().trim()),
  roomKey: extra(samoId),
  meal: extra(z.string().trim()),
  mealKey: extra(samoId),
  /**
   * The meal group of the price (`SearchTour_MEALS`: AI, UAI, BB, ROOM ONLY), whatever the hotel
   * calls its meal («GLORIA AI»): the class of the meal of the AI's list (stage 10, part 4).
   */
  mealGroup: extra(z.string().trim()),
  htPlace: extra(z.string().trim()),
  htPlaceKey: extra(samoId),
  tour: extra(z.string().trim()),
  tourKey: extra(samoId),
  programType: extra(z.string().trim()),
  programTypeKey: extra(samoId),
  checkOut: extra(samoDate),
  /**
   * The days in the hotel (2026.02): another day than the flight's when the flight lands the next
   * day (stage 9, part 5).
   */
  hotelCheckIn: extra(samoDate),
  hotelCheckOut: extra(samoDate),
  /** Nights in the hotel: may differ from the nights of the tour (a night flight). */
  hnights: extra(samoInteger.pipe(z.int().min(1).max(SAMO_MAX_NIGHTS))),
  hotelUrl: link,
  tourUrl: link,
  attributes,
  roomNote: note,
  mealNote: note,
  spoNote: note,
  note,
  spoEarlyBooking: extraFlag,
  /** The last day the special offer is sold. */
  spoDateEnd: extra(samoDate),
  /** The terms of cancellation, when the supplier gives them. */
  externalCancelDate: extra(samoDate),
  externalCancelPenalty: extra(samoDecimal.pipe(z.number().nonnegative().max(SAMO_MAX_PRICE))),
  externalCancelPenaltyCurr: extra(z.string().trim().min(1).max(10)),
  /** The operator's partner at the destination. */
  partnerIncoming: extra(z.string().trim().max(200)),
  /** The flights, when the supplier writes them as a text. */
  flightData: extra(z.string().trim().max(500)),
  /** The possible times of the flights there (`18:00, 22:30`; stage 9, part 3). */
  listTime: extra(z.string().trim().max(200)),
  /** 0 — the whole package, 1 — without hotels, 2 — without flights (stage 9, part 3). */
  packetType: extra(samoInteger.pipe(z.int().min(0).max(2))),
  price: samoDecimal.pipe(z.number().nonnegative().max(SAMO_MAX_PRICE)),
  currency: z.string().trim().min(1).max(10),
  /** The id of the currency of the price: the paid extras are asked in it (stage 9, part 5). */
  currencyKey: extra(samoId),
  hotelAvailability: extra(z.string().trim()),
  freights: z.unknown().optional(),
  stopSale: stopFlag,
  stopSpog: stopFlag,
  momentConfirm: extraFlag,
  bron: extraFlag,
  spo: extra(z.string().trim()),
  /**
   * `Y` — the flight of the price is a scheduled one (stage 10, part 31; not in the reference: live
   * at Kompas and Crystal Bay on 2026-11-25 — `Y` on every price of the tours «… GDS», `N` on those
   * «… block», «… Charter», «Bishkek Phu Quoc»).
   */
  freightExternal: extra(z.string().trim()),
});
export type SamoPrice = z.output<typeof PriceSchema>;

/**
 * `pager` of an answer: page `current` of `total` (`total` 0 with an error, 1 or more otherwise). A
 * malformed one is not said: the prices are what matters.
 */
/** The most pages a pager may claim; a larger number is not believed, and the pager is dropped. */
export const SAMO_MAX_PAGES = 100_000;

const PagerSchema = z
  .object({
    current: samoInteger.pipe(z.int().min(0)),
    total: samoInteger.pipe(z.int().min(0).max(SAMO_MAX_PAGES)),
  })
  .optional()
  .catch(undefined);

/**
 * A page of prices as the answer gives it, and which page of how many it is, when it says;
 * `dynamic` — it has a `searchKey`: the supplier has dynamic tours (stage 10, part 83).
 */
export interface SamoPricesPage {
  prices: unknown[];
  pages?: { current: number; total: number };
  dynamic?: boolean;
}

/**
 * The answer: `{prices: [...], pager: {current, total}}` (`prices` empty, `""` or absent is no
 * prices — the page after the last one comes as `{"prices":[],"searchKey":""}`) or a plain list.
 * Each price is checked on its own (`PriceSchema`): an unreadable one is left out and counted.
 * `searchKey` (stage 10, part 83): the key of the search of the dynamic tours of the two-step
 * search (reference, section 3) — Kompas sends `""` always (section 7, questions 7 and 16), so one
 * not empty says the supplier has such tours, which we do not ask (`DYN_SEPARATE`); the key itself
 * is not kept.
 */
export const PricesPageSchema = z
  .union([
    samoList(z.unknown()),
    z.looseObject({
      prices: samoOptional(samoList(z.unknown())),
      pager: PagerSchema,
      searchKey: extra(z.union([z.string().trim(), z.number()])),
    }),
  ])
  .transform((answer): SamoPricesPage => {
    if (Array.isArray(answer)) return { prices: answer };
    const page: SamoPricesPage = { prices: answer.prices ?? [] };
    if (answer.pager) page.pages = answer.pager;
    if (answer.searchKey !== undefined && answer.searchKey !== '') page.dynamic = true;
    return page;
  });

/** The prices of an answer (PricesPageSchema), without the pages. */
export const PricesAnswerSchema = PricesPageSchema.transform((page) => page.prices);

/** SAMO's code of places (`Y`, `F`, `R`, `N`) in the common model; anything else is unknown. */
export function availabilityOf(code: unknown): OfferAvailability {
  switch (typeof code === 'string' ? code.trim().toUpperCase() : undefined) {
    case 'Y':
      return 'yes';
    case 'F':
      return 'few';
    case 'R':
      return 'request';
    case 'N':
      return 'no';
    default:
      return 'unknown';
  }
}

/**
 * `hotelAvailability`: a code per quarter of the stay (`YYFR`). A space is a quarter the supplier
 * says nothing of (the live answers of Kompas have `   R`). Rooms run out in any quarter — `no`;
 * otherwise the least certain quarter tells: on request, then few, then yes. A character that is
 * not a code, or no code at all, makes it `unknown` (unless a quarter says `N`).
 */
export function hotelAvailabilityOf(codes: string | undefined): OfferAvailability {
  const quarters = [...(codes ?? '')].filter((code) => code.trim() !== '').map(availabilityOf);
  if (quarters.includes('no')) return 'no';
  if (quarters.length === 0 || quarters.includes('unknown')) return 'unknown';
  if (quarters.includes('request')) return 'request';
  if (quarters.includes('few')) return 'few';
  return 'yes';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Seats on the flight there (`in`) or back (`out`) in the economy class, which the price is for;
 * the other classes cost a surcharge. No `econom` in `freights` — not said.
 */
export function flightAvailabilityOf(
  freights: unknown,
  direction: 'in' | 'out',
): OfferAvailability {
  if (!isRecord(freights)) return 'unknown';
  const econom = freights['econom'];
  return isRecord(econom) ? availabilityOf(econom[direction]) : 'unknown';
}

/**
 * The class of the flight of the price, economy (stage 6, part 5g): `freights.econom.class` —
 * `ECONOM` in the reference of 2025.11, empty in the live answers of Kompas (then not said).
 */
export function flightClassOf(freights: unknown): string | undefined {
  if (!isRecord(freights)) return undefined;
  const econom = freights['econom'];
  if (!isRecord(econom) || typeof econom['class'] !== 'string') return undefined;
  const value = econom['class'].trim();
  return value === '' || value.length > 20 ? undefined : value;
}

/**
 * The fields of a price whose values the report of the rows of a search shows as they came (stage
 * 10, part 83 — the owner, 2026-12-10: the green rows of Kompas not in «Поиск туров»): the stop
 * flags, the rooms of the hotel, the instant confirmation, «can be booked», the special offer, the
 * kind of the package, a tour of an external supplier (`external`, `externalInfo`), and what may
 * mark a row in the operator's own search (`color`, `best`); the seats of the economy class besides
 * (`freights.econom.in`, `.out`).
 */
export const SAMO_ROW_FACTS = [
  'stopSale',
  'stopSpog',
  'hotelAvailability',
  'momentConfirm',
  'bron',
  'spo',
  'packetType',
  'external',
  'externalInfo',
  'color',
  'best',
] as const;

/** The flags of a price kept in its details as they came (stage 10, part 83: `supplierFlags`). */
const KEPT_FLAGS = ['stopSale', 'stopSpog', 'momentConfirm'] as const;

/**
 * A value as it came, as a short text: JSON (`"1"`, `""`, `0`, `true`, `null`), cut to
 * SEARCH_ROW_TEXT_MAX with «…».
 */
export function rawText(value: unknown): string {
  let text: string;
  try {
    text = JSON.stringify(value) ?? 'undefined';
  } catch {
    text = '?';
  }
  return (
    text.length > SEARCH_ROW_TEXT_MAX ? `${text.slice(0, SEARCH_ROW_TEXT_MAX - 1)}…` : text
  ).toWellFormed();
}

/** The values of SAMO_ROW_FACTS a row has, and the seats of its economy class, as they came. */
export function rowFactsOf(row: unknown): Record<string, string> {
  const facts: Record<string, string> = {};
  if (!isRecord(row)) return facts;
  for (const name of SAMO_ROW_FACTS) {
    if (name in row) facts[name] = rawText(row[name]);
  }
  const freights = row['freights'];
  const econom = isRecord(freights) ? freights['econom'] : undefined;
  if (isRecord(econom)) {
    for (const direction of ['in', 'out'] as const) {
      if (direction in econom) facts[`freights.econom.${direction}`] = rawText(econom[direction]);
    }
  }
  return facts;
}

/** The fields of a row shown by name (SupplierRowText), as a price names them. */
const ROW_TEXT_FIELDS = {
  hotel: 'hotel',
  category: 'star',
  resort: 'town',
  room: 'room',
  meal: 'meal',
  checkIn: 'checkIn',
  nights: 'nights',
  price: 'price',
  currency: 'currency',
  tour: 'tour',
} as const satisfies Record<keyof SupplierRowText, string>;

/** What of a row can be read as text, field by field: a text or a number, not empty. */
export function rowTextOf(row: unknown): SupplierRowText {
  const text: SupplierRowText = {};
  if (!isRecord(row)) return text;
  for (const [key, field] of Object.entries(ROW_TEXT_FIELDS) as [keyof SupplierRowText, string][]) {
    const value = row[field];
    if (typeof value !== 'string' && typeof value !== 'number') continue;
    const said = String(value).trim();
    if (said !== '') text[key] = said.slice(0, SEARCH_ROW_TEXT_MAX);
  }
  return text;
}

/**
 * A row left out as unreadable (stage 10, part 83): the first field it failed on (`` — the row
 * itself), what of it could be read, its flags.
 */
export function unreadRowOf(row: unknown, path: readonly PropertyKey[]): SupplierUnreadRow {
  const [first] = path;
  return {
    field: typeof first === 'string' ? first.slice(0, SEARCH_ROW_FIELD_MAX) : '',
    text: rowTextOf(row),
    facts: rowFactsOf(row),
  };
}

/**
 * Which flag stopped a price (stage 10, part 83): `stopSale` as it came, then `stopSpog`; else a
 * flag of an unexpected form, which PriceSchema reads as stopped.
 */
function stopByOf(row: unknown): NonNullable<SupplierOffer['stopBy']> {
  const values: Record<string, unknown> = isRecord(row) ? row : {};
  const sale = samoOptionalBoolean.safeParse(values['stopSale']);
  if (sale.success && sale.data === true) return 'stop_sale';
  const spog = samoOptionalBoolean.safeParse(values['stopSpog']);
  if (spog.success && spog.data === true) return 'stop_spog';
  return 'stop_flag';
}

/**
 * The request of an offer kept for its recheck (`SupplierOffer.request`): the search's party and
 * currency, the offer's hotel, date and nights, and the keys that tell it from the other variants
 * of the hotel. Read back with this schema, so a request stored by an older release that lacks a
 * field fails the recheck clearly instead of asking for something else.
 */
export const SamoOfferRequestSchema = z.object({
  departureId: z.string().regex(/^\d+$/),
  countryId: z.string().regex(/^\d+$/),
  hotelId: z.string().regex(/^\d+$/),
  checkIn: z.iso.date(),
  nights: z.int().min(1),
  adults: z.int().min(1),
  childrenAges: z.array(z.int().min(0)),
  /** `CURRENCY` of the search: the same currency, so the same `convertedPrice` (not used). */
  currencyId: z.string().regex(/^\d+$/),
  roomKey: z.string().optional(),
  mealKey: z.string().optional(),
  placementKey: z.string().optional(),
  tourKey: z.string().optional(),
  programTypeKey: z.string().optional(),
});
export type SamoOfferRequest = z.infer<typeof SamoOfferRequestSchema>;

/** The search a price was found by: what its request repeats. */
export interface SamoPriceContext {
  departureId: string;
  countryId: string;
  adults: number;
  childrenAges: readonly number[];
  currencyId: string;
}

/** The departure times a price may have at most (`listTime`). */
export const DEPARTURE_TIMES_MAX = 4;

/**
 * The times of `listTime` (`01:40, 22:30`; stage 9, part 3): `HH:MM` each, by commas or
 * semicolons, an hour of one digit padded; anything else is left out; DEPARTURE_TIMES_MAX at most.
 */
export function departureTimesOf(listTime: string | undefined): string[] {
  if (listTime === undefined) return [];
  const times: string[] = [];
  for (const part of listTime.split(/[,;]/u)) {
    const match = /^(\d{1,2}):(\d{2})$/u.exec(part.trim());
    if (match === null) continue;
    const [hours, minutes] = [Number(match[1]), Number(match[2])];
    if (hours > 23 || minutes > 59) continue;
    const time = `${String(hours).padStart(2, '0')}:${match[2]}`;
    if (!times.includes(time)) times.push(time);
  }
  return times.slice(0, DEPARTURE_TIMES_MAX);
}

/**
 * A price as an offer of the common model; `row` — the price as it came (stage 10, part 83: what it
 * said of its sale, which flag stopped it).
 */
export function toSupplierOffer(
  price: SamoPrice,
  context: SamoPriceContext,
  row?: unknown,
): SupplierOffer {
  const request: SamoOfferRequest = {
    departureId: context.departureId,
    countryId: context.countryId,
    hotelId: price.hotelKey,
    checkIn: price.checkIn,
    nights: price.nights,
    adults: context.adults,
    childrenAges: [...context.childrenAges],
    currencyId: context.currencyId,
  };
  if (price.roomKey !== undefined) request.roomKey = price.roomKey;
  if (price.mealKey !== undefined) request.mealKey = price.mealKey;
  if (price.htPlaceKey !== undefined) request.placementKey = price.htPlaceKey;
  if (price.tourKey !== undefined) request.tourKey = price.tourKey;
  if (price.programTypeKey !== undefined) request.programTypeKey = price.programTypeKey;
  const details: Record<string, string | number | boolean | readonly string[]> = {};
  if (price.tour) details['tour'] = price.tour;
  if (price.programType) details['programType'] = price.programType;
  if (price.htPlace) details['placement'] = price.htPlace;
  if (price.checkOut !== undefined) details['checkOut'] = price.checkOut;
  if (price.hotelAvailability) details['hotelAvailability'] = price.hotelAvailability;
  if (price.spo) details['specialOffer'] = price.spo;
  // `bron` (can be booked) is kept, not acted on: every price of the live answers of Kompas has
  // `true`, so what an operator's "no" would mean for a price the search shows is still unseen.
  if (price.bron !== undefined) details['bookable'] = price.bron;
  // A scheduled flight or not (stage 10, part 31): only `Y` and `N` say it.
  const external = price.freightExternal?.toUpperCase();
  if (external === 'Y' || external === 'N') details['regularFlight'] = external === 'Y';
  // What a manager reads in the card of the tour (stage 4, part 7); the AI is not given these.
  if (price.hnights !== undefined) details['hotelNights'] = price.hnights;
  if (price.hotelUrl !== undefined) details['hotelUrl'] = price.hotelUrl;
  if (price.tourUrl !== undefined) details['tourUrl'] = price.tourUrl;
  if (price.attributes !== undefined && price.attributes.length > 0) {
    details['hotelAttributes'] = price.attributes;
  }
  if (price.roomNote) details['roomNote'] = price.roomNote;
  if (price.mealNote) details['mealNote'] = price.mealNote;
  if (price.mealGroup) details['mealGroup'] = price.mealGroup;
  if (price.spoNote) details['specialOfferNote'] = price.spoNote;
  if (price.note) details['note'] = price.note;
  if (price.spoEarlyBooking === true) details['earlyBooking'] = true;
  if (price.spoDateEnd !== undefined) details['specialOfferUntil'] = price.spoDateEnd;
  if (price.externalCancelDate !== undefined) details['cancelBefore'] = price.externalCancelDate;
  if (price.externalCancelPenalty !== undefined) {
    details['cancelPenalty'] = price.externalCancelPenalty;
  }
  if (price.externalCancelPenaltyCurr !== undefined) {
    details['cancelPenaltyCurrency'] = price.externalCancelPenaltyCurr;
  }
  if (price.partnerIncoming) details['receivingParty'] = price.partnerIncoming;
  if (price.flightData) details['flight'] = price.flightData;
  // The times of the flights there and the kind of the package (stage 9, part 3).
  const times = departureTimesOf(price.listTime);
  if (times.length > 0) details['departureTimes'] = times;
  // 0 — the whole package, as every live price of Kompas: kept only when the package lacks a part.
  if (price.packetType !== undefined && price.packetType !== 0) {
    details['packetType'] = price.packetType;
  }
  // The days in the hotel when they are not the days of the flights, and the currency of the
  // price by its id: the paid extras of the offer are asked in it (stage 9, part 5).
  if (price.hotelCheckIn !== undefined && price.hotelCheckIn !== price.checkIn) {
    details['hotelCheckIn'] = price.hotelCheckIn;
  }
  if (price.hotelCheckOut !== undefined && price.hotelCheckOut !== price.checkOut) {
    details['hotelCheckOut'] = price.hotelCheckOut;
  }
  if (price.currencyKey !== undefined) details['currencyId'] = price.currencyKey;
  const flightClass = flightClassOf(price.freights);
  if (flightClass !== undefined) details['flightClass'] = flightClass;
  // What the price said of its sale, as it came (stage 10, part 83): for the report of the rows of
  // a search; its stop flags and instant confirmation are kept in its details too.
  const facts = row === undefined ? undefined : rowFactsOf(row);
  if (facts !== undefined) {
    const flags = KEPT_FLAGS.flatMap((name) =>
      facts[name] === undefined ? [] : [`${name}=${facts[name]}`],
    );
    if (flags.length > 0) details['supplierFlags'] = flags.join(' ');
  }
  const offer: SupplierOffer = {
    externalId: price.id,
    hotelExternalId: price.hotelKey,
    hotelName: price.hotel,
    resortExternalId: price.townKey,
    resortName: price.town ?? '',
    room: price.room ?? '',
    meal: price.meal ?? '',
    checkIn: price.checkIn,
    nights: price.nights,
    price: price.price,
    currency: price.currency,
    hotelAvailability: hotelAvailabilityOf(price.hotelAvailability),
    flightThere: flightAvailabilityOf(price.freights, 'in'),
    flightBack: flightAvailabilityOf(price.freights, 'out'),
    // `stopSpog`: the special offer the price comes from is stopped; the price cannot be booked.
    stopSale: price.stopSale === true || price.stopSpog === true,
    request,
    details,
  };
  if (price.star) offer.category = price.star;
  if (price.momentConfirm !== undefined) offer.instantConfirmation = price.momentConfirm;
  if (facts !== undefined) {
    offer.rowFacts = facts;
    if (offer.stopSale) offer.stopBy = stopByOf(row);
  }
  return offer;
}

/**
 * The flags as request parameters: `1`/`0`, as the flag codec encodes them; `withoutSeats` —
 * `FREIGHT=0`, the tours whose flight is full too (stage 10, part 9).
 */
function flagParams(withoutSeats = false): Record<string, number> {
  const flags = withoutSeats ? { ...SAMO_PRICE_FLAGS, FREIGHT: false } : SAMO_PRICE_FLAGS;
  return Object.fromEntries(
    Object.entries(flags).map(([name, on]) => [name, Number(z.encode(samoBoolean, on))]),
  );
}

/** The party: `ADULT`, `CHILD` and, with children, their ages (`AGES=3,12`). */
function partyParams(
  adults: number,
  childrenAges: readonly number[],
): Record<string, string | number> {
  return {
    ADULT: adults,
    CHILD: childrenAges.length,
    ...(childrenAges.length > 0 ? { AGES: childrenAges.join(',') } : {}),
  };
}

/**
 * `PARTITION_PRICE` of a search (the codes above): every variant of the hotels named (191: the tour
 * is one of its groups); else the cheapest of each date, of each hotel and date of the hotels named,
 * or of each hotel — and of each tour too with `byTour`.
 */
function groupingOf(query: SupplierSearchQuery, named: boolean): number {
  if (query.allVariants === true && named) return SAMO_ALL_VARIANTS_GROUPING;
  const base =
    query.byDate === true
      ? SAMO_DATES_GROUPING
      : named && query.cheapestOfHotel !== true
        ? SAMO_HOTEL_DATES_GROUPING
        : SAMO_SEARCH_GROUPING;
  return base + (query.byTour === true ? SAMO_TOUR_GROUPING : 0);
}

/** The parameters of a search for page `page` of a query, in currency `currencyId`. */
export function searchParams(
  query: SupplierSearchQuery,
  page: number,
  currencyId: string,
): Record<string, string | number> {
  const hotels = query.hotelIds ?? [];
  const tours = query.tourIds ?? [];
  return {
    TOWNFROMINC: query.departureId,
    STATEINC: query.countryId,
    CHECKIN_BEG: z.encode(samoDate, query.checkIn.from),
    CHECKIN_END: z.encode(samoDate, query.checkIn.to),
    NIGHTS_FROM: query.nights.from,
    NIGHTS_TILL: query.nights.to,
    ...partyParams(query.adults, query.childrenAges),
    CURRENCY: currencyId,
    ...(query.resortIds.length > 0 ? { TOWNS: query.resortIds.join(',') } : {}),
    ...(query.mealIds.length > 0 ? { MEALS: query.mealIds.join(',') } : {}),
    ...(query.starGroupIds.length > 0 ? { STARS: query.starGroupIds.join(',') } : {}),
    ...(hotels.length > 0 ? { HOTELS: hotels.join(',') } : {}),
    // The tours of the flight asked (stage 10, part 34b).
    ...(tours.length > 0 ? { TOURS: tours.join(',') } : {}),
    ...flagParams(query.withoutSeats === true),
    PARTITION_PRICE: groupingOf(query, hotels.length > 0),
    SORT: 'ASC',
    PRICEPAGE: page,
  };
}

/** The parameters of a recheck: the offer's hotel, date, nights and party, its variants apart. */
export function recheckParams(request: SamoOfferRequest): Record<string, string | number> {
  const date = z.encode(samoDate, request.checkIn);
  return {
    TOWNFROMINC: request.departureId,
    STATEINC: request.countryId,
    CHECKIN_BEG: date,
    CHECKIN_END: date,
    NIGHTS_FROM: request.nights,
    NIGHTS_TILL: request.nights,
    ...partyParams(request.adults, request.childrenAges),
    CURRENCY: request.currencyId,
    HOTELS: request.hotelId,
    ...flagParams(),
    PARTITION_PRICE: SAMO_RECHECK_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: 1,
  };
}

/**
 * The offer of a recheck among the prices of its answer: by the supplier's id; when the id is not
 * there — at Kompas the id of the same offer differs from one request to the next in two hex
 * digits, so it is usually not (reference, section 7, question 13) — the cheapest price whose
 * hotel, date, nights and keys (room, meal, placement, tour, program type) are the same; a key the
 * original lacks is not a wildcard — the price must lack it too, or a recheck could answer for
 * another room or meal of the hotel. The flight and the special offer (`spoKey`) are not keys: at
 * Kompas the airline is part of the tour and the fare rule of the program, so `PARTITION_PRICE=63`
 * gives one row per meal; were an installation to split a variant further, the cheapest match is
 * taken — a recheck may then say `changed` or find a lower price, never `same` for a dearer offer.
 */
export function findRechecked(
  offers: readonly SupplierOffer[],
  externalId: string,
  request: SamoOfferRequest,
): SupplierOffer | undefined {
  const byId = offers.find((offer) => offer.externalId === externalId);
  if (byId) return byId;
  const same = (offer: SupplierOffer) => {
    const other = SamoOfferRequestSchema.safeParse(offer.request);
    if (!other.success) return false;
    const keys = ['roomKey', 'mealKey', 'placementKey', 'tourKey', 'programTypeKey'] as const;
    return (
      offer.hotelExternalId === request.hotelId &&
      offer.checkIn === request.checkIn &&
      offer.nights === request.nights &&
      keys.every((key) => other.data[key] === request[key])
    );
  };
  return offers.filter(same).sort((one, other) => one.price - other.price)[0];
}
