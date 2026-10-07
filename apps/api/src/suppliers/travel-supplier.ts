/**
 * What a supplier adapter can do (spec, section 5). An adapter declares its capabilities; the core
 * checks the declaration before it calls. `reference`, `hotels`, `search` and `recheck` are
 * required of every adapter, so their methods are required members of TravelSupplier: parts 1 and
 * 2 have `reference` and `hotels` (hotel details, `getHotel`, come with the first hotel card),
 * part 4 adds `search` and `recheck`. `booking` is optional and no adapter of v1 has it: its
 * methods, when they come, are optional members (`createBooking?`), present only on an adapter
 * that declares `booking`.
 */
export const SUPPLIER_CAPABILITIES = [
  'reference',
  'hotels',
  'search',
  'recheck',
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
}

/** A meal group (`AI`, `BB`): what a search filters meals by. */
export interface SupplierMeal extends SupplierNames {
  /** SAMO: the meal group id, the search filter `MEALS`. */
  externalId: string;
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
}

/**
 * The contract every supplier adapter implements. A method fails with a SupplierError, whose
 * `code` is one of SUPPLIER_ERROR_CODES (supplier-error.ts), except a call the caller cancelled:
 * that one rejects with the reason of the caller's signal, which need not be a SupplierError.
 * A list method answers an empty list when the supplier reports that nothing matches
 * (`no_results`). The departure cities and the countries are read strictly (a bad row fails the
 * call: they decide what the rest of the catalog is); the large directories of a country are read
 * row by row (`SupplierListing`). Later parts add methods here, one group per capability; the shape stays.
 *
 * The lists of a country take the departure city too: SAMO answers them only for a pair of
 * departure city and country (`TOWNFROMINC` and `STATEINC` are both required), so the spec's
 * `listResorts(country)` and `listMeals()` became `(departure, country)`.
 */
export interface TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability>;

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
}
