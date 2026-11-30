import type {
  FlightLeg,
  FlightPoint,
  OfferContentsResponse,
  PackageItem,
  PaidExtra,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type {
  SupplierExtra,
  SupplierFlight,
  SupplierFlightPoint,
  SupplierOfferContents,
  SupplierOfferFlights,
  SupplierPackageItem,
} from '../suppliers/travel-supplier.js';
import { readOfferRaw } from './offer-details.js';
import { kgsPriceOf } from './search-results.js';
import { addDays } from './search-plan.js';
import type { StoredOffer } from './search-store.js';

/*
 * What an offer is made of (stage 9, part 5): the lines of its package, its flights there and back
 * and its paid extras, asked of its supplier by the id of the offer (the adapter's
 * `getOfferContents`) for the AI's `get_offer_details` and the card of a tour. Nothing is stored:
 * an answer is kept in the memory of the process OFFER_CONTENTS_TTL_MS — a customer who asks again
 * in the same conversation is answered without the supplier — and callers that come while it is
 * asked share one request. The extras come in the currency of the price or in dollars, so the AI
 * names their price as it names the price of the tour, in its currency and, for the first, in som
 * by the rate of the offer.
 *
 * The flights of an AI's list (stage 10, part 6: `listFlights`): the flights of an offer are those
 * of its tour on its day for its nights — the monitor of the flights of SAMO is of the tour, not of
 * the hotel —, so one request for the first offer of the tour most of the list has tells them for
 * every offer of it (flightsKeyOf); kept OFFER_CONTENTS_TTL_MS by that key, or taken from the
 * contents of any offer of it already read.
 */

/** How long an answer is used: the seats and the prices of the extras change. */
export const OFFER_CONTENTS_TTL_MS = 10 * 60 * 1_000;
/** How long the AI's tool waits for the supplier; the request goes on after it. */
export const OFFER_CONTENTS_AI_WAIT_MS = 8_000;
/** How long the card of a tour waits: less than the supplier's request time by default (15 s). */
export const OFFER_CONTENTS_CARD_WAIT_MS = 12_000;
/** Offers whose answer is kept at most; the oldest is forgotten first. */
export const OFFER_CONTENTS_KEPT = 500;
/** How long an answer some request of which failed is used: the next caller asks again soon. */
export const OFFER_CONTENTS_RETRY_MS = 60 * 1_000;
/**
 * How long the AI's list waits for the flights of its tour (stage 10, part 6): the list goes
 * without what they tell after it; the request goes on and keeps its answer for the next list.
 */
export const LIST_FLIGHTS_WAIT_MS = 4_000;
/**
 * The groups of the offers of a list (flightsKeyOf) whose flights are asked at most, the biggest
 * first (stage 10, part 32a: every group, not only the biggest — the flights of Crystal Bay, two of
 * five, were never asked).
 */
export const LIST_FLIGHT_GROUPS_MAX = 4;
/**
 * The offers of a list whose package is asked at most, a request each (stage 10, part 32a): the
 * package has the line of the hotel and, at Kompas, the transfer to it — two hotels of one tour
 * are not known to include the same without it.
 */
export const LIST_PACKAGES_MAX = 8;

/** What of an offer the contents need. */
export type ContentsOffer = Pick<
  StoredOffer,
  'id' | 'supplierId' | 'externalOfferId' | 'currency' | 'fxRate' | 'request' | 'raw'
>;

/** What of an offer of a list its flights need (stage 10, part 6): its day and nights too. */
export type FlightsOffer = ContentsOffer & Pick<StoredOffer, 'checkIn' | 'nights'>;

/** The flights of an offer as the AI reads them. */
export type OfferFlights = Pick<
  OfferContentsResponse,
  'there' | 'back' | 'thereOptions' | 'backOptions'
>;

/**
 * The flights of the offers of a list of one tour, day and nights (stage 10, part 6): the ids of
 * those offers, their flights and the dates of their trip.
 */
export interface ListFlights {
  offerIds: string[];
  flights: OfferFlights;
  checkIn: string;
  checkOut: string;
}

/**
 * What the code reads of the offers of an AI's list before it is shown (stage 10, part 32a): the
 * flights of each group known, the biggest first, and the lines of the package of each offer known,
 * by its id; an offer of no group or package known has none.
 */
export interface ListFacts {
  groups: ListFlights[];
  items: ReadonlyMap<string, PackageItem[]>;
}

const NOTHING = { items: null, there: null, back: null, extras: null } as const;
const OFF: OfferContentsResponse = { status: 'off', ...NOTHING };
const UNAVAILABLE: OfferContentsResponse = { status: 'unavailable', ...NOTHING };

/** The contents as nobody has them: what the tools get where there is no service (tests). */
export const NO_OFFER_CONTENTS: Pick<OfferContents, 'forOffer'> = {
  forOffer: () => Promise.resolve(OFF),
};

/** Where the service writes its line of a failure (an id and a code). PinoLogger fits it. */
export interface OfferContentsLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The supplier's id of the currency the extras of an offer are asked in: of its price (`currencyId`
 * of `offers.raw`, stage 9, part 5), else of its search (`request.currencyId`: the offers stored
 * before) — whose extras of another currency are then left out; none — the supplier's own.
 */
export function contentsCurrencyOf(
  offer: Pick<StoredOffer, 'request' | 'raw'>,
): string | undefined {
  const own = readOfferRaw(offer.raw).currencyId;
  if (own !== undefined) return own;
  const asked = offer.request['currencyId'];
  return typeof asked === 'string' && /^\d+$/u.test(asked) ? asked : undefined;
}

/**
 * The key of the flights of an offer (stage 10, part 6): its supplier, its city of departure, its
 * tour, its day, its nights and the times of the flight there of its price (`listTime`: the flight
 * there among those of the day); undefined — the offer has no tour (`request.tourKey`), its flights
 * are its own.
 */
export function flightsKeyOf(
  offer: Pick<StoredOffer, 'supplierId' | 'request' | 'raw' | 'checkIn' | 'nights'>,
): string | undefined {
  const tour = offer.request['tourKey'];
  if (typeof tour !== 'string' && typeof tour !== 'number') return undefined;
  const departure = offer.request['departureId'];
  return JSON.stringify([
    offer.supplierId,
    typeof departure === 'string' || typeof departure === 'number' ? String(departure) : '',
    String(tour),
    offer.checkIn,
    offer.nights,
    readOfferRaw(offer.raw).departureTimes ?? [],
  ]);
}

const itemOf = (item: SupplierPackageItem): PackageItem => ({
  kind: item.kind,
  name: item.name,
  dateFrom: item.dateFrom ?? null,
  dateTo: item.dateTo ?? null,
  url: item.url ?? null,
  stopped: item.stopped,
});

const pointOf = (point: SupplierFlightPoint): FlightPoint => ({
  town: point.town ?? null,
  airport: point.airport ?? null,
  code: point.code ?? null,
  terminal: point.terminal ?? null,
  time: point.time ?? null,
});

const legOf = (flight: SupplierFlight): FlightLeg => ({
  date: flight.date ?? null,
  number: flight.number,
  airline: flight.airline ?? null,
  aircraft: flight.aircraft ?? null,
  departure: pointOf(flight.departure),
  arrival: pointOf(flight.arrival),
  arrivalDayShift: flight.arrivalDayShift,
  seats: flight.seats,
  baggageKg: flight.baggageKg ?? null,
  handBaggageKg: flight.handBaggageKg ?? null,
});

/** The flights the supplier said, as the card and the AI read them. */
function flightsOf(said: SupplierOfferFlights): OfferFlights {
  return {
    there: said.there?.map(legOf) ?? null,
    back: said.back?.map(legOf) ?? null,
    // The flights of a day to choose from (stage 9, part 5b), only when there are some.
    ...(said.thereOptions === undefined ? {} : { thereOptions: said.thereOptions.map(legOf) }),
    ...(said.backOptions === undefined ? {} : { backOptions: said.backOptions.map(legOf) }),
  };
}

/** The flights of contents read (stage 10, part 6). */
function flightsOfContents(contents: OfferContentsResponse): OfferFlights {
  return {
    there: contents.there,
    back: contents.back,
    ...(contents.thereOptions === undefined ? {} : { thereOptions: contents.thereOptions }),
    ...(contents.backOptions === undefined ? {} : { backOptions: contents.backOptions }),
  };
}

/**
 * What the supplier said, as the card and the AI read it: the extras in the currency of the price
 * or in dollars (any other is left out), each named in the currency it came in, with its som price
 * by the rate of the offer when it is in the currency of the price (there is no rate of dollars
 * for a tour in euros).
 */
export function toOfferContents(
  contents: SupplierOfferContents,
  offer: Pick<StoredOffer, 'currency' | 'fxRate'>,
): OfferContentsResponse {
  const currency = offer.currency.trim().toUpperCase();
  const same = (extra: SupplierExtra): boolean => extra.currency.trim().toUpperCase() === currency;
  // The currency of the tour or dollars (owner, 2026-11-17: «в долларах тоже можно»); any other is left out.
  const extras = (contents.extras ?? []).filter(
    (extra) => same(extra) || extra.currency.trim().toUpperCase() === 'USD',
  );
  const extraOf = (extra: SupplierExtra): PaidExtra => ({
    group: extra.group,
    name: extra.name,
    title: extra.title,
    price: extra.price,
    // As the supplier priced it; the rate of the offer is of the currency of the tour only.
    currency: same(extra) ? offer.currency : extra.currency.trim().toUpperCase(),
    priceKgs: offer.fxRate === null || !same(extra) ? null : kgsPriceOf(extra.price, offer.fxRate),
    required: extra.required,
    dateFrom: extra.dateFrom ?? null,
    dateTo: extra.dateTo ?? null,
    url: extra.url ?? null,
  });
  return {
    status: 'found',
    items: contents.items?.map(itemOf) ?? null,
    ...flightsOf(contents),
    // `[]` — the supplier said it has none (stage 10, part 41); null — not said.
    extras: contents.extras === null ? null : extras.map(extraOf),
  };
}

/** `promise`, or `late` when it takes longer than `ms`; it goes on either way. It never rejects. */
function within<T>(promise: Promise<T>, ms: number, late: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(late), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

/** Keeps `value` under `key` until `until`, forgetting the oldest beyond OFFER_CONTENTS_KEPT. */
function keep<T>(
  kept: Map<string, { until: number; value: T }>,
  key: string,
  value: T,
  ttlMs: number,
): void {
  kept.delete(key);
  if (kept.size >= OFFER_CONTENTS_KEPT) {
    const [oldest] = kept.keys();
    if (oldest !== undefined) kept.delete(oldest);
  }
  kept.set(key, { until: Date.now() + ttlMs, value });
}

/** Remembers a failed request OFFER_CONTENTS_RETRY_MS by `key`, forgetting the oldest beyond OFFER_CONTENTS_KEPT. */
function failedFor(failed: Map<string, number>, key: string): void {
  failed.delete(key);
  if (failed.size >= OFFER_CONTENTS_KEPT) {
    const [oldest] = failed.keys();
    if (oldest !== undefined) failed.delete(oldest);
  }
  failed.set(key, Date.now() + OFFER_CONTENTS_RETRY_MS);
}

@Injectable()
export class OfferContents {
  /** The answers, by the id of the offer, and until when each is used. */
  readonly #kept = new Map<string, { until: number; value: OfferContentsResponse }>();
  /** Requests under way, by the id of the offer: callers that come meanwhile share one. */
  readonly #loading = new Map<string, Promise<OfferContentsResponse>>();
  /** The flights of the tours of the lists, by flightsKeyOf (stage 10, part 6). */
  readonly #flights = new Map<string, { until: number; value: OfferFlights }>();
  /** Until when a failed request of flights is not repeated, by flightsKeyOf. */
  readonly #flightsFailed = new Map<string, number>();
  /** Requests of flights under way, by flightsKeyOf. */
  readonly #flightsLoading = new Map<string, Promise<OfferFlights | null>>();
  /** The packages of the offers of the lists, by the id of the offer (stage 10, part 32a). */
  readonly #packages = new Map<string, { until: number; value: PackageItem[] }>();
  /** Until when a failed request of a package is not repeated, by the id of the offer. */
  readonly #packagesFailed = new Map<string, number>();
  /** Requests of packages under way, by the id of the offer. */
  readonly #packagesLoading = new Map<string, Promise<PackageItem[] | null>>();

  constructor(
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @InjectPinoLogger(OfferContents.name) private readonly logger: OfferContentsLogger,
  ) {}

  /**
   * What the offer is made of: the answer kept, else one request to its supplier, waited for
   * `waitMs` at most (then `unavailable`, while the request goes on and keeps its answer for the
   * next caller). `off` — the supplier is switched off or cannot tell.
   */
  forOffer(offer: ContentsOffer, waitMs: number): Promise<OfferContentsResponse> {
    const kept = this.#kept.get(offer.id);
    if (kept !== undefined && kept.until > Date.now()) return Promise.resolve(kept.value);
    let loading = this.#loading.get(offer.id);
    if (loading === undefined) {
      loading = this.#ask(offer).finally(() => {
        this.#loading.delete(offer.id);
      });
      this.#loading.set(offer.id, loading);
    }
    return within(loading, waitMs, UNAVAILABLE);
  }

  /**
   * The flights of an AI's list (stage 10, part 6): of the offers of one flightsKeyOf — the most of
   * `offers`, the first of them on a tie —, from the contents of any of them already read, from
   * those kept, else (`ask` — the search left a request of its limit) one request for the first of
   * them, waited for `waitMs` at most; undefined — no offer has a tour, nothing known and nothing
   * asked, a failure, or no answer in time (the request goes on and keeps its answer).
   */
  async listFlights(
    offers: readonly FlightsOffer[],
    waitMs: number,
    options: { ask: boolean },
  ): Promise<ListFlights | undefined> {
    const groups = new Map<string, FlightsOffer[]>();
    for (const offer of offers) {
      const key = flightsKeyOf(offer);
      if (key !== undefined) groups.set(key, [...(groups.get(key) ?? []), offer]);
    }
    let best: [string, FlightsOffer[]] | undefined;
    for (const group of groups) {
      if (best === undefined || group[1].length > best[1].length) best = group;
    }
    if (best === undefined) return undefined;
    const [key, group] = best;
    return this.#groupFlights(key, group, waitMs, options.ask);
  }

  /**
   * What an AI's list is made of, read before it is shown (stage 10, part 32a): the flights of each
   * group of `offers` (flightsKeyOf; LIST_FLIGHT_GROUPS_MAX at most, the biggest first — a request
   * each) and the package of each offer (LIST_PACKAGES_MAX at most — a request each), all at once:
   * from what is known (the contents of an offer read, the flights and the packages kept), else —
   * `ask` — of the supplier, waited for `waitMs` at most. A failure or no answer in time — none of
   * it, and the list does not wait longer; a request goes on and keeps its answer for the next.
   */
  async listFacts(
    offers: readonly FlightsOffer[],
    waitMs: number,
    options: { ask: boolean },
  ): Promise<ListFacts> {
    const byKey = new Map<string, FlightsOffer[]>();
    for (const offer of offers) {
      const key = flightsKeyOf(offer);
      if (key !== undefined) byKey.set(key, [...(byKey.get(key) ?? []), offer]);
    }
    // The biggest first; of the same size — in the order of the list (a stable sort).
    const groups = [...byKey]
      .sort((one, two) => two[1].length - one[1].length)
      .slice(0, LIST_FLIGHT_GROUPS_MAX);
    const [flights, packages] = await Promise.all([
      Promise.all(
        groups.map(([key, group]) => this.#groupFlights(key, group, waitMs, options.ask)),
      ),
      Promise.all(
        offers
          .slice(0, LIST_PACKAGES_MAX)
          .map(
            async (offer) => [offer.id, await this.#packageOf(offer, waitMs, options.ask)] as const,
          ),
      ),
    ]);
    const items = new Map<string, PackageItem[]>();
    for (const [id, package_] of packages) if (package_ !== undefined) items.set(id, package_);
    return { groups: flights.filter((one) => one !== undefined), items };
  }

  /** The flights of one group of a list: known, else — `ask` — one request, waited `waitMs`. */
  async #groupFlights(
    key: string,
    group: readonly FlightsOffer[],
    waitMs: number,
    ask: boolean,
  ): Promise<ListFlights | undefined> {
    const first = group[0]!;
    const failedUntil = this.#flightsFailed.get(key);
    const flights =
      this.#knownFlights(key, group) ??
      (ask && !(failedUntil !== undefined && failedUntil > Date.now())
        ? await this.#flightsOf(key, first, waitMs)
        : undefined);
    if (flights === undefined) return undefined;
    return {
      offerIds: group.map((offer) => offer.id),
      flights,
      checkIn: first.checkIn,
      checkOut: readOfferRaw(first.raw).checkOut ?? addDays(first.checkIn, first.nights),
    };
  }

  /**
   * The package of an offer of a list (stage 10, part 32a): of its contents read, kept, else —
   * `ask`, no failure this minute — one request, shared, waited `waitMs` at most.
   */
  async #packageOf(
    offer: ContentsOffer,
    waitMs: number,
    ask: boolean,
  ): Promise<PackageItem[] | undefined> {
    const now = Date.now();
    const read = this.#kept.get(offer.id);
    if (read !== undefined && read.until > now && read.value.items !== null) {
      return read.value.items;
    }
    const kept = this.#packages.get(offer.id);
    if (kept !== undefined && kept.until > now) return kept.value;
    const failedUntil = this.#packagesFailed.get(offer.id);
    if (!ask || (failedUntil !== undefined && failedUntil > now)) return undefined;
    let loading = this.#packagesLoading.get(offer.id);
    if (loading === undefined) {
      loading = this.#askPackage(offer).finally(() => {
        this.#packagesLoading.delete(offer.id);
      });
      this.#packagesLoading.set(offer.id, loading);
    }
    return (await within(loading, waitMs, null)) ?? undefined;
  }

  /** Asks the supplier the package alone and keeps it; never throws (a failure is null). */
  async #askPackage(offer: ContentsOffer): Promise<PackageItem[] | null> {
    try {
      const supplier = await this.suppliers.findById(offer.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.getOfferPackage === undefined || !adapter.capabilities.has('offerContents')) {
        return null;
      }
      const said = await adapter.getOfferPackage({ externalId: offer.externalOfferId });
      if (said === null) {
        this.logger.warn({ offerId: offer.id, code: 'failed' }, 'offer package not read');
        failedFor(this.#packagesFailed, offer.id);
        return null;
      }
      const items = said.map(itemOf);
      keep(this.#packages, offer.id, items, OFFER_CONTENTS_TTL_MS);
      return items;
    } catch (error) {
      this.logger.warn(
        { offerId: offer.id, code: error instanceof SupplierError ? error.code : 'internal' },
        'offer package not read',
      );
      failedFor(this.#packagesFailed, offer.id);
      return null;
    }
  }

  /** The flights of a group known without a request: of contents read, or kept by its key. */
  #knownFlights(key: string, group: readonly FlightsOffer[]): OfferFlights | undefined {
    const now = Date.now();
    for (const offer of group) {
      const kept = this.#kept.get(offer.id);
      if (kept !== undefined && kept.until > now && kept.value.status === 'found') {
        return flightsOfContents(kept.value);
      }
    }
    const kept = this.#flights.get(key);
    return kept !== undefined && kept.until > now ? kept.value : undefined;
  }

  /** One request of the flights of `offer` for its key, shared, waited for `waitMs` at most. */
  async #flightsOf(
    key: string,
    offer: FlightsOffer,
    waitMs: number,
  ): Promise<OfferFlights | undefined> {
    let loading = this.#flightsLoading.get(key);
    if (loading === undefined) {
      loading = this.#askFlights(key, offer).finally(() => {
        this.#flightsLoading.delete(key);
      });
      this.#flightsLoading.set(key, loading);
    }
    return (await within(loading, waitMs, null)) ?? undefined;
  }

  /** Asks the supplier the flights alone and keeps them by `key`; never throws (a failure is null). */
  async #askFlights(key: string, offer: FlightsOffer): Promise<OfferFlights | null> {
    try {
      const supplier = await this.suppliers.findById(offer.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.getOfferFlights === undefined || !adapter.capabilities.has('offerContents')) {
        return null;
      }
      const times = readOfferRaw(offer.raw).departureTimes;
      const said = await adapter.getOfferFlights({
        externalId: offer.externalOfferId,
        ...(times === undefined ? {} : { departureTimes: times }),
      });
      if (said === null) {
        this.logger.warn({ offerId: offer.id, code: 'failed' }, 'offer flights not read');
        this.#flightsFailedFor(key);
        return null;
      }
      const flights = flightsOf(said);
      keep(this.#flights, key, flights, OFFER_CONTENTS_TTL_MS);
      return flights;
    } catch (error) {
      this.logger.warn(
        { offerId: offer.id, code: error instanceof SupplierError ? error.code : 'internal' },
        'offer flights not read',
      );
      this.#flightsFailedFor(key);
      return null;
    }
  }

  /** Remembers a failed request of flights OFFER_CONTENTS_RETRY_MS: the next lists do not wait for it. */
  #flightsFailedFor(key: string): void {
    this.#flightsFailed.delete(key);
    if (this.#flightsFailed.size >= OFFER_CONTENTS_KEPT) {
      const [oldest] = this.#flightsFailed.keys();
      if (oldest !== undefined) this.#flightsFailed.delete(oldest);
    }
    this.#flightsFailed.set(key, Date.now() + OFFER_CONTENTS_RETRY_MS);
  }

  /** Asks the supplier and keeps a `found` answer; never throws (a failure is `unavailable`). */
  async #ask(offer: ContentsOffer): Promise<OfferContentsResponse> {
    try {
      const supplier = await this.suppliers.findById(offer.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.getOfferContents === undefined || !adapter.capabilities.has('offerContents')) {
        return OFF;
      }
      const currencyId = contentsCurrencyOf(offer);
      const times = readOfferRaw(offer.raw).departureTimes;
      const said = await adapter.getOfferContents({
        externalId: offer.externalOfferId,
        ...(currencyId === undefined ? {} : { currencyId }),
        // The flight there of the price among the flights of its day (stage 9, part 5b).
        ...(times === undefined ? {} : { departureTimes: times }),
      });
      // Every request failed: nothing was said, the supplier did not answer — asked again next time.
      if (said.failed >= 3) {
        this.logger.warn({ offerId: offer.id, code: 'failed' }, 'offer contents not read');
        return UNAVAILABLE;
      }
      const contents = toOfferContents(said, offer);
      keep(
        this.#kept,
        offer.id,
        contents,
        said.failed === 0 ? OFFER_CONTENTS_TTL_MS : OFFER_CONTENTS_RETRY_MS,
      );
      return contents;
    } catch (error) {
      this.logger.warn(
        { offerId: offer.id, code: error instanceof SupplierError ? error.code : 'internal' },
        'offer contents not read',
      );
      return UNAVAILABLE;
    }
  }
}
