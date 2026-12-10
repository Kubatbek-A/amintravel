import type { DepartureSeats, OfferAvailability, PackageItemKind } from '@amin/contracts';

/**
 * What a supplier adapter can do (spec, section 5). An adapter declares its capabilities; the core
 * checks the declaration before it calls. `reference`, `hotels`, `search` and `recheck` are
 * required of every adapter, so their methods are required members of TravelSupplier: parts 1 and
 * 2 have `reference` and `hotels` (hotel details, `getHotel`, come with the first hotel card),
 * part 4 `search` and `recheck`. `booking` is optional and no adapter of v1 has it: its
 * methods, when they come, are optional members (`createBooking?`), present only on an adapter
 * that declares `booking`.
 */
export const SUPPLIER_CAPABILITIES = [
  'reference',
  'hotels',
  'search',
  'recheck',
  /** The description and the photos of a hotel (stage 5, part 6): optional, `getHotelDetails`. */
  'hotelDetails',
  /** Every variant of a hotel for an offer's date, nights and party (stage 6, part 5e): optional, `listHotelVariants`. */
  'hotelVariants',
  /** The tours of a direction and the dates they depart on (stage 6, part 5k): optional, `listTours`, `listCheckIns`. */
  'calendar',
  /** A search of named hotels, their price on each date (stage 9, part 1): `hotelIds` of a search. */
  'hotelSearch',
  /**
   * What the package of an offer is made of, its flights and its paid extras (stage 9, part 5):
   * optional, `getOfferContents`.
   */
  'offerContents',
  /**
   * The price of a draft of a claim (stage 10, part 41: SAMO's `Booking_Init`, `Booking_GetClaimInfo`,
   * `Booking_CalcClaim`; part 51: `Booking_GetFreights` — nothing else of its booking): optional,
   * `calcOffer`.
   */
  'bookingCalc',
  'booking',
] as const;
export type SupplierCapability = (typeof SUPPLIER_CAPABILITIES)[number];

export interface SupplierCallOptions {
  /** Cancels the call: the method rejects with the signal's reason. */
  signal?: AbortSignal;
}

/**
 * Names as a supplier gives them. `name` is the one to show: Russian where the supplier has it;
 * `latinName` is the Latin one, when the supplier sends one besides the Russian.
 */
interface SupplierNames {
  name: string;
  latinName?: string;
}

/** A city tours depart from, as the supplier names and numbers it. */
export interface SupplierDeparture extends SupplierNames {
  /** The supplier's id, as text (SAMO: `TOWNFROMINC`). */
  externalId: string;
}

/** A country the supplier sells tours to from a departure city. */
export interface SupplierCountry extends SupplierNames {
  /** SAMO: `STATEINC`. */
  externalId: string;
}

/** A resort (SAMO: a town) of a country. */
export interface SupplierResort extends SupplierNames {
  /** SAMO: the town id, the search filter `TOWNS`. */
  externalId: string;
  countryExternalId: string;
  /**
   * The region the town is in (SAMO `region`, `regionAlt`, `regionKey`; stage 10, part 3): the
   * city or the resort the AI asks the customer to choose, its districts and villages in it; none —
   * the supplier gives none.
   */
  region?: SupplierNames & { externalId: string };
}

/** A meal group (`AI`, `BB`): what a search filters meals by. */
export interface SupplierMeal extends SupplierNames {
  /** SAMO: the meal group id, the search filter `MEALS`. */
  externalId: string;
}

/**
 * A tour of a direction (stage 6, part 5k): SAMO's own name says how its flight is sold —
 * «VN: Фукуок из Бишкека (BLOCK: SCAT)» on the operator's block of seats, «… (GDS)» on a
 * scheduled flight.
 */
export interface SupplierTour {
  /** SAMO: the tour id, the filter `TOURS`. */
  externalId: string;
  name: string;
}

/** A day of departure of a direction and the seats of its flight for a party (stage 10, part 75). */
export interface SupplierCheckInDay {
  /** `YYYY-MM-DD`. */
  date: string;
  seats: DepartureSeats;
}

/** A hotel of a country: what is needed to name, place and filter it. */
export interface SupplierHotel extends SupplierNames {
  /** SAMO: the hotel id, the search filter `HOTELS` and `hotelKey` of a price. */
  externalId: string;
  /** The country it was listed under. */
  countryExternalId: string;
  resortExternalId: string;
  /** The category as the supplier writes it (`*****`, `HV-1`); absent when it has none. */
  stars?: string;
  /** The id of that category. */
  starKey?: string;
  /** The category groups it belongs to (SAMO: the search filter `STARS`); may be empty. */
  starGroupKeys: string[];
  /** Both or neither, within the ranges of the globe. */
  latitude?: number;
  longitude?: number;
}

/** A photo of a hotel at the supplier: an `https://` link, and what it shows when it is said. */
export interface SupplierHotelPhoto {
  url: string;
  note?: string;
}

/**
 * A feature of a hotel as the supplier lists it (stage 5, part 6b): its group («Бассейн»), its name
 * («Открытый бассейн»), and what it says beyond "there is" — a number or a short text («35» of «до
 * аэропорта (км)») — when it says more.
 */
export interface SupplierHotelAmenity {
  group?: string;
  name: string;
  value?: string;
}

/**
 * What a supplier says of a hotel (`hotelDetails`, stage 5, part 6): its texts as plain text (no
 * markup), its photos as links; what it did not say is absent. Nothing of our credentials is in it.
 */
export interface SupplierHotelDetails {
  /** The hotel's id as the answer gives it: the one asked for, if the supplier answered right. */
  externalId?: string;
  /** Its name as the answer gives it (the probe compares it with the offer's). */
  name?: string;
  description?: string;
  /** Where it is: the beach, the airport, the centre. */
  location?: string;
  transfer?: string;
  /** Its address, on one line (stage 5, part 6b). */
  address?: string;
  /** What it has, as the supplier lists it (`attributes`, stage 5, part 6b); absent when nothing. */
  amenities?: SupplierHotelAmenity[];
  photos: SupplierHotelPhoto[];
  /** Photos left out: not `https://`, not a link, too long, or showing our credentials. */
  skippedPhotos: number;
}

/**
 * The supplier's own values of a row's fields, as they came, by name (stage 10, part 83: the report
 * of the rows of a search) — `stopSpog` → `"1"`.
 */
export type SupplierRowFacts = Readonly<Record<string, string>>;

/** What of a row left out could be read, as text (stage 10, part 83). */
export interface SupplierRowText {
  hotel?: string;
  category?: string;
  resort?: string;
  room?: string;
  meal?: string;
  checkIn?: string;
  nights?: string;
  price?: string;
  currency?: string;
  tour?: string;
}

/** A row of an answer left out as unreadable (stage 10, part 83). */
export interface SupplierUnreadRow {
  /** The first field it failed on (`hotel`); empty — the row itself is not of the form. */
  field: string;
  text: SupplierRowText;
  facts: SupplierRowFacts;
}

/**
 * A large directory as read: the rows that could be read, and how many could not. A row without a
 * field we need (an id, a name, a hotel's resort) is left out rather than failing the whole
 * directory; too many such rows fail the call (`unknown`): then it is our reading that is wrong.
 */
export interface SupplierListing<T> {
  items: T[];
  /** Rows left out. */
  skipped: number;
  /** Where the first few left-out rows went wrong (`[3].townKey`), without their values. */
  problems: string[];
  /**
   * A list that comes in pages (the offers of a search): this is page `current` of `total`, as the
   * supplier says; absent when it does not say.
   */
  pages?: { current: number; total: number };
  /**
   * The rows left out, each with the field it failed on and what of it could be read (stage 10,
   * part 83: the report of the rows of a search); absent when none, or the list does not keep them.
   */
  unread?: SupplierUnreadRow[];
  /**
   * The answer says the supplier has dynamic tours, asked apart (SAMO: a `searchKey`,
   * `DYN_SEPARATE`; stage 10, part 83); absent — not said.
   */
  dynamic?: boolean;
}

/**
 * A search as one supplier is asked: the names of the request already turned into this supplier's
 * ids by its catalog, and one window of departure dates. Empty lists filter nothing.
 */
export interface SupplierSearchQuery {
  departureId: string;
  countryId: string;
  /** Resorts (SAMO: `TOWNS`). */
  resortIds: readonly string[];
  /** Meal groups (SAMO: `MEALS`). */
  mealIds: readonly string[];
  /** Hotel category groups (SAMO: `STARS`). */
  starGroupIds: readonly string[];
  /**
   * Only these hotels (SAMO: `HOTELS`), each on every date of the range (stage 9, part 1); none —
   * every hotel. Given only to an adapter of `hotelSearch`.
   */
  hotelIds?: readonly string[];
  /**
   * With `hotelIds`: the cheapest price of each of these hotels over the range, not of each date
   * (stage 10, part 2: the hotels of the agency's list asked apart — a row a hotel, a hundred a page
   * at Kompas).
   */
  cheapestOfHotel?: boolean;
  /**
   * The tours whose flight has no seats left too (SAMO: `FREIGHT=0`; stage 10, part 9): the AI's
   * empty search asks once why it is empty. Such an offer is never sold or shown (`isSellable`).
   */
  withoutSeats?: boolean;
  /**
   * The cheapest price of each date of departure, not of each hotel (SAMO: `PARTITION_PRICE=128`;
   * stage 10, part 9: the nearest dates of an empty search). The range is at most 31 days.
   */
  byDate?: boolean;
  /** Only the tours of these ids (SAMO: `TOURS`; stage 10, part 34b: the tours of the flight asked). */
  tourIds?: readonly string[];
  /**
   * The cheapest price of each tour too (SAMO: `PARTITION_PRICE` + 8; stage 10, part 34b): the
   * flight asked of tours not known — the other tours of a hotel do not hide it.
   */
  byTour?: boolean;
  /**
   * With `hotelIds`: every variant of these hotels on each date — a row a tour, meal, placement,
   * room and type of program (SAMO: `PARTITION_PRICE=191`; stage 10, part 84: the hotels named of
   * the page and «Найти больше туров» of a hotel). Without `hotelIds` — not asked.
   */
  allVariants?: boolean;
  /** Departure dates, ISO `YYYY-MM-DD`, both ends included. */
  checkIn: { from: string; to: string };
  nights: { from: number; to: number };
  adults: number;
  childrenAges: readonly number[];
}

/**
 * What an adapter needs to ask for an offer again (`recheckOffer`): its own parameters, plain JSON,
 * kept with the offer as they came. The core stores it and gives it back, never reads it.
 */
export type SupplierOfferRequest = Readonly<Record<string, unknown>>;

/**
 * An offer in the common model (spec, section 4 «Продажа», `offers`): one tour of one hotel, as
 * the supplier priced it for the party of the request.
 */
export interface SupplierOffer {
  /** The supplier's id of the offer (SAMO: the `id` of a price). */
  externalId: string;
  hotelExternalId: string;
  hotelName: string;
  resortExternalId: string;
  resortName: string;
  /** The hotel's category as the supplier writes it (`*****`, `HV-1`); absent when it has none. */
  category?: string;
  room: string;
  meal: string;
  /** The departure date, ISO `YYYY-MM-DD`. */
  checkIn: string;
  nights: number;
  /** The price for the whole party, in `currency` as the supplier names it (`USD`). */
  price: number;
  currency: string;
  hotelAvailability: OfferAvailability;
  flightThere: OfferAvailability;
  flightBack: OfferAvailability;
  /** Confirmed at once on booking; absent when the supplier does not say. */
  instantConfirmation?: boolean;
  /** The supplier stopped selling it (stop-sale). */
  stopSale: boolean;
  /**
   * Which flag stopped it (stage 10, part 83: the report of the rows of a search): the supplier's
   * stop-sale (`stop_sale`), its stop of the special offer (`stop_spog`), a flag of an unexpected
   * form read as stopped (`stop_flag`); absent — not stopped, or the adapter does not say.
   */
  stopBy?: 'stop_sale' | 'stop_spog' | 'stop_flag';
  /**
   * The supplier's own values of the fields its sale is decided by (stage 10, part 83): for the
   * report of the rows of a search, never stored with the offer.
   */
  rowFacts?: SupplierRowFacts;
  request: SupplierOfferRequest;
  /**
   * What else the supplier said of the offer that is worth keeping with it (`offers.raw`): words,
   * numbers, flags and lists of words (the features of a hotel), never an object.
   */
  details: Readonly<Record<string, string | number | boolean | readonly string[]>>;
}

/** An offer as it was found, for a recheck: the supplier's id, the price and the request. */
export interface SupplierOfferSnapshot {
  externalId: string;
  price: number;
  currency: string;
  request: SupplierOfferRequest;
}

/**
 * What a recheck found (spec, section 5): `same` and `changed` carry the offer as it is now (the
 * new price with `changed`); `unavailable` — it is gone, out of places or stopped.
 */
export type SupplierRecheck =
  | { status: 'same'; offer: SupplierOffer }
  | { status: 'changed'; offer: SupplierOffer }
  | { status: 'unavailable' };

/** A line of the package of an offer as the supplier lists it (stage 9, part 5). */
export interface SupplierPackageItem {
  kind: PackageItemKind;
  /** The supplier's words (`Трансфер: Th: Group: A/P Phuket - Hotel Phuket.`). */
  name: string;
  /** Its first and last day, ISO, when said. */
  dateFrom?: string;
  dateTo?: string;
  /** A page of the supplier about it: `https://` only. */
  url?: string;
  /** The supplier marks it stopped (stop-sale). */
  stopped: boolean;
}

/**
 * An end of a flight, as far as the supplier says: the town, the airport, its code, the terminal,
 * the time `HH:MM`.
 */
export interface SupplierFlightPoint {
  town?: string;
  airport?: string;
  code?: string;
  terminal?: string;
  time?: string;
}

/**
 * A flight of an offer, there or back (stage 9, part 5): its number and the time it departs at
 * least — a scheduled flight the supplier names without them («Регулярный») is not one.
 */
export interface SupplierFlight {
  /** The day it departs, ISO. */
  date?: string;
  /** As the supplier writes it (`VSV 5229`). */
  number: string;
  airline?: string;
  aircraft?: string;
  departure: SupplierFlightPoint;
  arrival: SupplierFlightPoint;
  /** Days after the departure it lands (`03:25+1` → 1). */
  arrivalDayShift: number;
  /** Seats in the economy class, the class of the price. */
  seats: OfferAvailability;
  /** Kilograms of the baggage and of the hand baggage, when said. */
  baggageKg?: number;
  handBaggageKg?: number;
}

/**
 * A paid extra of an offer (not in its price), as the supplier prices it for the party of the offer
 * — of one room: a variant of several rooms has the extras of each room's offer (stage 10, part 41).
 */
export interface SupplierExtra {
  /** The supplier's group («VIP-услуга», «Трансфер»). */
  group: string;
  name: string;
  /** The name with the hotel and the route (`… (Алматы—>Пхукет)`). */
  title: string;
  price: number;
  /** As the supplier names it (`USD`). */
  currency: string;
  required: boolean;
  dateFrom?: string;
  dateTo?: string;
  url?: string;
}

/** What an offer is made of (`offerContents`): each part null when the supplier said nothing of it. */
export interface SupplierOfferContents {
  items: SupplierPackageItem[] | null;
  there: SupplierFlight[] | null;
  back: SupplierFlight[] | null;
  /**
   * The flights of the day there or back may be, when its flight is not one: one of them the
   * booking takes (stage 9, part 5b); absent — none.
   */
  thereOptions?: SupplierFlight[];
  backOptions?: SupplierFlight[];
  /** `[]` — the supplier said it has none (stage 10, part 41); null — not said, or not read. */
  extras: SupplierExtra[] | null;
  /**
   * The requests that failed (no answer in time, an error answer): their parts are null too, but
   * a failure is not kept as an answer (stage 9, part 5 review). 0 — every request was answered.
   */
  failed: number;
}

/** The flights of an offer alone (stage 10, part 6): those of its contents. */
export type SupplierOfferFlights = Pick<
  SupplierOfferContents,
  'there' | 'back' | 'thereOptions' | 'backOptions'
>;

/**
 * What the draft of a claim says (stage 10, part 41): `priced` — the price for the whole party in
 * `currency` (`currencyId` — the supplier's id of it); `gds` — the tour flies a scheduled flight sold
 * apart (SAMO `is_gds_freight`: the price of its draft has no flight — reference, section 15 — and is
 * not asked, part 51), with the flights the booking found for the draft when they were asked (null —
 * not asked, or none told); `off` — the supplier's API has no booking. No commission, no sum of the
 * agency.
 */
export type SupplierBookingCalc =
  | {
      status: 'priced';
      price: number;
      currency: string;
      currencyId: string;
      /** Of a tour on a scheduled flight priced with its flights (stage 10, part 60). */
      gds?: SupplierGdsPriced;
    }
  | { status: 'gds'; flights: SupplierOfferFlights | null }
  | { status: 'off' };

/**
 * The price of a draft of a tour on a scheduled flight with a flight of its booking chosen (stage
 * 10, part 60: SAMO `Booking_SetFreight`, then `Booking_CalcClaim`): `flights` — those it was
 * priced with (their baggage in kilograms when the fare says one number), `fare` — the words of the
 * fare (baggage, its name, a refund; null — not said), `others` — the prices of the other offers of
 * flights priced (other flights or another fare; null — none).
 */
export interface SupplierGdsPriced {
  flights: SupplierOfferFlights;
  fare: { baggage: string | null; tariff: string | null; refund: string | null };
  others: { from: number; to: number } | null;
}

/** The offer whose contents are asked for: the supplier's id of it, and the currency of its price. */
export interface SupplierContentsQuery {
  externalId: string;
  /** The supplier's id of the currency the extras are priced in (SAMO: `CURRENCY`); none — its own. */
  currencyId?: string;
  /**
   * The times the flight there of the price may depart at, `HH:MM` (SAMO: `listTime`; stage 9,
   * part 5b): of the flights of a day there, the one at the only time listed is the offer's.
   */
  departureTimes?: readonly string[];
}

/**
 * An offer that can be sold: places in the hotel and on both flights are not known to be gone, and
 * it is not stopped (spec, section 6, step 7). Places on request and unknown places count as
 * places: the manager asks.
 */
export function isSellable(offer: SupplierOffer): boolean {
  return (
    !offer.stopSale &&
    offer.hotelAvailability !== 'no' &&
    offer.flightThere !== 'no' &&
    offer.flightBack !== 'no'
  );
}

/** A rate of a supplier: `rate` units of `to` for one unit of `from` (ISO codes, upper case). */
export interface SupplierCurrencyRate {
  from: string;
  to: string;
  rate: number;
}

/**
 * The contract every supplier adapter implements. A method fails with a SupplierError, whose
 * `code` is one of SUPPLIER_ERROR_CODES (supplier-error.ts), except a call the caller cancelled:
 * that one rejects with the reason of the caller's signal, which need not be a SupplierError.
 * A list method answers an empty list when the supplier reports that nothing matches
 * (`no_results`). The departure cities and the countries are read strictly (a bad row fails the
 * call: they decide what the rest of the catalog is); the large directories of a country are read
 * row by row (`SupplierListing`), and so are the offers of a search. Later parts add methods here,
 * one group per capability; the shape stays.
 *
 * The lists of a country take the departure city too: SAMO answers them only for a pair of
 * departure city and country (`TOWNFROMINC` and `STATEINC` are both required), so the spec's
 * `listResorts(country)` and `listMeals()` became `(departure, country)`.
 */
export interface TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability>;

  /**
   * Closes what the adapter keeps open — its connections to the supplier (stage 10, part 44) — when
   * the application stops; none — nothing to close.
   */
  close?(): Promise<void>;

  /** `reference`: the cities tours depart from. */
  listDepartures(options?: SupplierCallOptions): Promise<SupplierDeparture[]>;

  /** `reference`: the countries sold from a departure city (the routes). */
  listCountries(departureId: string, options?: SupplierCallOptions): Promise<SupplierCountry[]>;

  /** `reference`: the resorts of a country, as sold from a departure city. */
  listResorts(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierResort>>;

  /** `reference`: the meal groups of a country, as sold from a departure city. */
  listMeals(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierMeal>>;

  /** `hotels`: the hotels of a country, as sold from a departure city; one answer, no pages. */
  listHotels(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierHotel>>;

  /**
   * `search`: page `page` (from 1) of the offers matching the query, cheapest first, as the
   * supplier sorts them, with how many pages there are when the supplier says (`pages`); nothing
   * matches, or a page after the last — an empty listing. Every offer comes as the supplier gave
   * it: one without places or stopped is the caller's to drop (`isSellable`).
   */
  searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierOffer>>;

  /**
   * `recheck`: asks for the offer again — the same request narrowed to its hotel, date, nights and
   * party — and finds it in the answer.
   */
  recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options?: SupplierCallOptions,
  ): Promise<SupplierRecheck>;

  /**
   * `hotelDetails`, present only on an adapter that declares it: the description and the photos of
   * a hotel by the supplier's id (`hotelExternalId` of an offer); undefined when the supplier has
   * nothing for it.
   */
  getHotelDetails?(
    hotelId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierHotelDetails | undefined>;

  /**
   * `hotelVariants`, present only on an adapter that declares it (stage 6, part 5e): every variant
   * of the offer's hotel — rooms, meals, placements — for the offer's date, nights and party, as
   * the supplier gives them (one without places or stopped is the caller's to drop), read row by
   * row; nothing matches — an empty listing.
   */
  listHotelVariants?(
    snapshot: SupplierOfferSnapshot,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierOffer>>;

  /**
   * The rates of the supplier's currencies one to another, as a direction lists them (stage 10,
   * part 59: the som rates of Kompas); present only on an adapter that has them. Nothing listed —
   * an empty list.
   */
  listCurrencyRates?(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierCurrencyRate[]>;

  /** `calendar`, present only on an adapter that declares it (stage 6, part 5k): the tours of a direction. */
  listTours?(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierTour>>;

  /**
   * `calendar`, present only on an adapter that declares it (stage 6, part 5k): the dates of
   * departure (`YYYY-MM-DD`, from today on, in order) a direction has tours on — of the tours
   * `tourIds` only, when given; none — an empty list.
   */
  listCheckIns?(
    departureId: string,
    countryId: string,
    tourIds?: readonly string[],
    options?: SupplierCallOptions,
  ): Promise<string[]>;

  /**
   * `calendar` too (stage 10, part 75): the days of departure of a direction (from today on, in
   * order) with the seats of the flight of each for `adults` and `children`; a day without tours is
   * not among them; none — an empty list.
   */
  listCheckInSeats?(
    departureId: string,
    countryId: string,
    party: { adults: number; children: number },
    options?: SupplierCallOptions,
  ): Promise<SupplierCheckInDay[]>;

  /**
   * `offerContents`, present only on an adapter that declares it (stage 9, part 5): what the package
   * of an offer is made of, its flights there and back and its paid extras. A part the supplier
   * cannot tell, does not answer or answers in a form not understood is null: it never fails for
   * the supplier's sake (a call the caller cancelled rejects with its reason); `failed` — how many
   * of its requests failed.
   */
  getOfferContents?(
    query: SupplierContentsQuery,
    options?: SupplierCallOptions,
  ): Promise<SupplierOfferContents>;

  /**
   * `offerContents` too (stage 10, part 6): the flights there and back of an offer alone, one
   * request — the flights of the tour of a list; null when it failed (logged as any failure). A
   * call the caller cancelled rejects with its reason.
   */
  getOfferFlights?(
    query: SupplierContentsQuery,
    options?: SupplierCallOptions,
  ): Promise<SupplierOfferFlights | null>;

  /**
   * `offerContents` too (stage 10, part 32a): the lines of the package of an offer alone, one
   * request — what each variant of an AI's list includes, read before the list is shown; null when
   * it failed or said nothing readable (logged as any failure). A call the caller cancelled rejects
   * with its reason.
   */
  getOfferPackage?(
    query: Pick<SupplierContentsQuery, 'externalId'>,
    options?: SupplierCallOptions,
  ): Promise<SupplierPackageItem[] | null>;

  /**
   * `offerContents` too (stage 10, part 41): the paid extras of an offer alone, one request — the
   * required ones of each variant of an AI's list, read before it is shown; `[]` — the supplier said
   * it has none; null — the request failed or its answer is of a form not read (logged as any
   * failure). A call the caller cancelled rejects with its reason.
   */
  getOfferExtras?(
    query: Pick<SupplierContentsQuery, 'externalId' | 'currencyId'>,
    options?: SupplierCallOptions,
  ): Promise<SupplierExtra[] | null>;

  /**
   * `bookingCalc`, present only on an adapter that declares it (stage 10, part 41): what the
   * supplier prices a draft of a claim of the offer at — its required extras added by the supplier
   * itself — in the currency `currencyId`; `off` — the supplier's API has no booking. `flights` — of
   * a tour on a scheduled flight, its flights read off the same draft too (stage 10, part 51: a few
   * seconds more); `gdsPrice` — such a tour priced with a flight of its booking chosen in the draft
   * (stage 10, part 60: the draft only, nothing saved). Nothing is booked and no tourist is sent.
   * Fails with a
   * SupplierError (a call the caller cancelled rejects with its reason).
   */
  calcOffer?(
    query: {
      externalId: string;
      currencyId: string;
      flights?: boolean;
      gdsPrice?: boolean;
      /** Called once the draft is known to be of a scheduled flight (stage 10, part 60). */
      onScheduledFlight?: () => void;
    },
    options?: SupplierCallOptions,
  ): Promise<SupplierBookingCalc>;
}
