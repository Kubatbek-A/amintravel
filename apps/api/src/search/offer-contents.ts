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
  SupplierPackageItem,
} from '../suppliers/travel-supplier.js';
import { readOfferRaw } from './offer-details.js';
import { kgsPriceOf } from './search-results.js';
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

/** What of an offer the contents need. */
export type ContentsOffer = Pick<
  StoredOffer,
  'id' | 'supplierId' | 'externalOfferId' | 'currency' | 'fxRate' | 'request' | 'raw'
>;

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
    there: contents.there?.map(legOf) ?? null,
    back: contents.back?.map(legOf) ?? null,
    // The flights of a day to choose from (stage 9, part 5b), only when there are some.
    ...(contents.thereOptions === undefined
      ? {}
      : { thereOptions: contents.thereOptions.map(legOf) }),
    ...(contents.backOptions === undefined ? {} : { backOptions: contents.backOptions.map(legOf) }),
    extras: extras.length === 0 ? null : extras.map(extraOf),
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

@Injectable()
export class OfferContents {
  /** The answers, by the id of the offer, and until when each is used. */
  readonly #kept = new Map<string, { until: number; contents: OfferContentsResponse }>();
  /** Requests under way, by the id of the offer: callers that come meanwhile share one. */
  readonly #loading = new Map<string, Promise<OfferContentsResponse>>();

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
    if (kept !== undefined && kept.until > Date.now()) return Promise.resolve(kept.contents);
    let loading = this.#loading.get(offer.id);
    if (loading === undefined) {
      loading = this.#ask(offer).finally(() => {
        this.#loading.delete(offer.id);
      });
      this.#loading.set(offer.id, loading);
    }
    return within(loading, waitMs, UNAVAILABLE);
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
      this.#keep(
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

  #keep(offerId: string, contents: OfferContentsResponse, ttlMs: number): void {
    this.#kept.delete(offerId);
    if (this.#kept.size >= OFFER_CONTENTS_KEPT) {
      const [oldest] = this.#kept.keys();
      if (oldest !== undefined) this.#kept.delete(oldest);
    }
    this.#kept.set(offerId, { until: Date.now() + ttlMs, contents });
  }
}
