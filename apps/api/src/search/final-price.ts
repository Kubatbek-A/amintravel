import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { toCents } from '../money/money.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import type { SupplierGdsPriced } from '../suppliers/travel-supplier.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { type OfferCharges, roomOfferIds } from './offer-charges.js';
import {
  type ChargesOffer,
  type ContentsOffer,
  contentsCurrencyOf,
  flightsOf,
  type OfferFlights,
} from './offer-contents.js';
import { SearchStore } from './search-store.js';

/*
 * The final price of a variant the customer chose (stage 10, part 41 — the owner, 2026-12-01: «на
 * сайте у них есть кнопка пересчитать. можно ли у нас по api узнавать окончательную прям цену?»;
 * the probe, reference, section 15): the price of a draft of a claim of each room's offer
 * (`calcOffer` of the adapter: the supplier adds the required extras itself), taken only when every
 * room's draft is of a flight on a block of seats (a scheduled flight, `is_gds_freight`, is not in
 * it) and in the currency of the price; else the price of the search and the required extras
 * (OfferCharges.total). Asked in the details of a variant and at its lead, never for a list (2–3
 * requests a room). Kept in the memory of the process FINAL_PRICE_TTL_MS. No commission is read.
 * Stage 10, part 51: the details ask the flights of a scheduled flight too (`flights`), read off the
 * same draft — the monitor of the flights tells none of them. Part 60 (the owner, 2026-12-07:
 * «Можно ли делать пересчёт и уже отдавать конечную сумму?»): with `search.bookingCalcGds` on, a
 * tour on a scheduled flight is priced with a flight of its booking chosen in the draft — the price
 * with its flights and fare, kept GDS_PRICE_TTL_MS, asked anew at the lead (`fresh`).
 */

/** How long the draft of a room is waited for: its chain took 0.9–2.2 s at Kompas (2026-12-01). */
export const BOOKING_CALC_WAIT_MS = 9_000;
/**
 * How long the draft of a room is waited for when the flights of a scheduled flight are asked too
 * (stage 10, part 51): the draft and its claim (up to 2 s at Kompas), the search of its flights
 * (`DRAFT_FLIGHTS_TIMING` of the adapter: 8 s) and its last answer.
 */
export const BOOKING_FLIGHTS_WAIT_MS = 14_000;
/**
 * How long the draft of a room of a scheduled flight priced with its flights is waited for (stage
 * 10, part 60; the probe of 07.12.2026: the whole chain 7–15 s, the price after the choice of the
 * flight up to 10.6 s); not in time — the price of the search.
 */
export const BOOKING_GDS_WAIT_MS = 20_000;
/** How long the price of a draft is used. */
export const FINAL_PRICE_TTL_MS = 10 * 60 * 1_000;
/**
 * How long the price of a draft of a scheduled flight priced with its flights is used (stage 10,
 * part 60): the fare of a scheduled flight changes more often than a block's price; at the lead it
 * is asked anew.
 */
export const GDS_PRICE_TTL_MS = 5 * 60 * 1_000;
/** Prices of drafts kept at most; the oldest is forgotten first. */
const FINAL_PRICES_KEPT = 500;

/**
 * Why a room's draft was not taken: `gds` — a scheduled flight sold apart (the draft has no flight);
 * `other_currency` — another currency than the price's; `off` — the supplier's API has no booking,
 * or the adapter none; `failed` — a failure, or no answer in time; `disabled` — `search.bookingCalc`.
 */
export type FinalPriceReason = 'gds' | 'other_currency' | 'off' | 'failed' | 'disabled';

/**
 * The price the customer pays: `calc` — of the drafts of every room; `sum` — of the search and the
 * required extras (`reason` — why); `listTotal` — the total of the list, to tell a change.
 */
export interface FinalPrice {
  total: number;
  currency: string;
  source: 'calc' | 'sum';
  reason?: FinalPriceReason;
  listTotal: number;
  /**
   * The flights of a scheduled flight the booking found for the draft (stage 10, part 51): when
   * they were asked and told; absent — not asked, or none told.
   */
  flights?: OfferFlights;
  /**
   * A scheduled flight priced with its flights (stage 10, part 60): the words of its fare, and the
   * prices of the other offers of flights of the first room (a variant of one room; null — none).
   */
  gds?: { fare: SupplierGdsPriced['fare']; others: SupplierGdsPriced['others'] };
}

/**
 * What is asked besides the price (stage 10, part 51): `flights` — of a scheduled flight; `fresh`
 * (part 60) — a scheduled flight priced with its flights asked anew, not kept (the lead).
 */
export interface FinalPriceOptions {
  flights?: boolean;
  fresh?: boolean;
}

/**
 * A room's draft: its price, or why there is none — of a scheduled flight with the flights the
 * booking found when they were asked (null — asked, none told; absent — not asked).
 */
type RoomDraft =
  | { price: number; gds?: Omit<SupplierGdsPriced, 'flights'> & { flights: OfferFlights } }
  | { reason: FinalPriceReason; flights?: OfferFlights | null };

/** A draft of a scheduled flight: priced with its flights, or not priced for it. */
const isGdsDraft = (draft: RoomDraft): boolean =>
  'gds' in draft ? draft.gds !== undefined : 'reason' in draft && draft.reason === 'gds';

/** A draft of a scheduled flight kept without its flights: asked again when they are wanted. */
const lacksFlights = (draft: RoomDraft): boolean =>
  'reason' in draft && draft.reason === 'gds' && draft.flights === undefined;

/** Where the service writes its line of a failure (an id and a code). PinoLogger fits it. */
export interface FinalPriceLogger {
  warn(fields: Record<string, unknown>, message: string): void;
  /** The count of the prices of scheduled flights of a day (stage 10, part 60). */
  info?(fields: Record<string, unknown>, message: string): void;
}

/** No final price: what the tools get where there is no service (tests) — the list's total. */
export const NO_FINAL_PRICE: Pick<OfferFinalPrice, 'forOffer'> = {
  forOffer: (_offer, charges) =>
    Promise.resolve({
      total: charges.total,
      currency: charges.currency,
      source: 'sum',
      reason: 'off',
      listTotal: charges.total,
    }),
};

@Injectable()
export class OfferFinalPrice {
  /** The drafts of the prices, by the supplier, the id of the price and its currency. */
  readonly #kept = new Map<string, { until: number; value: RoomDraft }>();
  /** Drafts asked now, by the same key: a second question waits for the first (part 60). */
  readonly #asking = new Map<string, Promise<RoomDraft>>();
  /** The prices of scheduled flights asked this day (UTC), for the log (stage 10, part 60). */
  #gdsDay = { day: '', count: 0 };

  constructor(
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(OfferFinalPrice.name) private readonly logger: FinalPriceLogger,
    @Optional()
    @Inject(SearchStore)
    private readonly store?: Pick<SearchStore, 'findOffer'>,
  ) {}

  /**
   * The final price of `offer` whose list total is `charges.total`: the drafts of every room, all
   * at once, each waited BOOKING_CALC_WAIT_MS at most (BOOKING_FLIGHTS_WAIT_MS with `flights`); any
   * room not taken — the list's total, and the flights of a scheduled flight when they were asked.
   */
  async forOffer(
    offer: ChargesOffer,
    charges: OfferCharges,
    options: FinalPriceOptions = {},
  ): Promise<FinalPrice> {
    const sum = (reason: FinalPriceReason): FinalPrice => ({
      total: charges.total,
      currency: charges.currency,
      source: 'sum',
      reason,
      listTotal: charges.total,
    });
    if (!(await this.settings.get('search.bookingCalc'))) return sum('disabled');
    const gdsPrice = await this.settings.get('search.bookingCalcGds');
    const ids = roomOfferIds(offer.raw);
    const rooms: (ContentsOffer | undefined)[] =
      ids === undefined
        ? [offer]
        : await Promise.all(
            ids.map(async (id) => this.store?.findOffer(id).catch(() => undefined)),
          );
    const flights = options.flights === true;
    const drafts = await Promise.all(
      // The rooms of a variant fly one tour: the flights are asked of the first room only.
      rooms.map((room, index): Promise<RoomDraft> =>
        room === undefined
          ? Promise.resolve({ reason: 'failed' })
          : this.#draftOf(room, {
              flights: flights && index === 0,
              gdsPrice,
              fresh: options.fresh === true,
            }),
      ),
    );
    const missing = drafts.find((draft) => 'reason' in draft);
    if (missing !== undefined && 'reason' in missing) {
      // The rooms of a variant fly one tour on one day: the flights of the first that has them.
      const found = drafts
        .map((draft) => ('reason' in draft ? draft.flights : draft.gds?.flights))
        .find((one): one is OfferFlights => one !== undefined && one !== null);
      return found === undefined ? sum(missing.reason) : { ...sum(missing.reason), flights: found };
    }
    // The rooms of a variant fly one tour: priced with other flights or another fare — no sum of them
    // (review of part 60); the price of the search, and the flights of the first room.
    const gdsOf = (draft: RoomDraft) => ('gds' in draft ? draft.gds : undefined);
    const [firstDraft] = drafts;
    const firstGds = firstDraft === undefined ? undefined : gdsOf(firstDraft);
    if (
      firstGds !== undefined &&
      drafts.some(
        (draft) =>
          JSON.stringify(gdsOf(draft)?.flights) !== JSON.stringify(firstGds.flights) ||
          JSON.stringify(gdsOf(draft)?.fare) !== JSON.stringify(firstGds.fare),
      )
    ) {
      return { ...sum('gds'), flights: firstGds.flights };
    }
    const total = drafts.reduce(
      (all, draft) => toCents(all + ('price' in draft ? draft.price : 0)),
      0,
    );
    const priced: FinalPrice = {
      total,
      currency: charges.currency,
      source: 'calc',
      listTotal: charges.total,
    };
    // A scheduled flight priced with its flights (part 60): those of the first room, its fare; the
    // other offers' prices — of a variant of one room only.
    const [first] = drafts;
    const gds = first !== undefined && 'gds' in first ? first.gds : undefined;
    if (gds === undefined) return priced;
    return {
      ...priced,
      flights: gds.flights,
      gds: { fare: gds.fare, others: drafts.length === 1 ? gds.others : null },
    };
  }

  /**
   * The draft of one room's offer: kept, else asked within BOOKING_CALC_WAIT_MS (with `flights` —
   * BOOKING_FLIGHTS_WAIT_MS; with `gdsPrice` — BOOKING_GDS_WAIT_MS); never throws. A scheduled
   * flight with `fresh` is asked anew; a draft asked now is waited for, not asked twice.
   */
  async #draftOf(
    room: ContentsOffer,
    ask: { flights: boolean; gdsPrice: boolean; fresh: boolean },
  ): Promise<RoomDraft> {
    const currencyId = contentsCurrencyOf(room);
    if (currencyId === undefined) return { reason: 'other_currency' };
    const key = JSON.stringify([room.supplierId, room.externalOfferId, currencyId, ask.gdsPrice]);
    const kept = this.#kept.get(key);
    if (
      kept !== undefined &&
      kept.until > Date.now() &&
      !(ask.flights && lacksFlights(kept.value)) &&
      !(ask.fresh && ask.gdsPrice && isGdsDraft(kept.value))
    ) {
      return kept.value;
    }
    // A new price at the lead that fails or is late gives the price the customer was told, while it
    // is kept (review of part 60).
    const fallback =
      ask.fresh && kept !== undefined && kept.until > Date.now() && 'price' in kept.value
        ? kept.value
        : undefined;
    const settle = (got: RoomDraft): RoomDraft =>
      fallback !== undefined && 'reason' in got && got.reason === 'failed' ? fallback : got;
    // Questions with and without the flights do not share an answer; the key of keeping is the same.
    const askingKey = JSON.stringify([key, ask.flights]);
    const asking = this.#asking.get(askingKey);
    if (asking !== undefined) return settle(await asking);
    const draft = this.#askDraft(room, currencyId, key, ask);
    this.#asking.set(askingKey, draft);
    try {
      return settle(await draft);
    } finally {
      this.#asking.delete(askingKey);
    }
  }

  async #askDraft(
    room: ContentsOffer,
    currencyId: string,
    key: string,
    ask: { flights: boolean; gdsPrice: boolean },
  ): Promise<RoomDraft> {
    const { flights } = ask;
    const late = new AbortController();
    const giveUp = () => {
      late.abort(new Error('the draft was not priced in time'));
    };
    const started = Date.now();
    const usual = flights ? BOOKING_FLIGHTS_WAIT_MS : BOOKING_CALC_WAIT_MS;
    let timer = setTimeout(giveUp, usual);
    // A tour on a scheduled flight priced with its flights waits longer; a charter keeps its time
    // (review of part 60): the adapter tells which it is once it knows.
    const scheduled = () => {
      if (!ask.gdsPrice) return;
      clearTimeout(timer);
      timer = setTimeout(giveUp, Math.max(0, started + BOOKING_GDS_WAIT_MS - Date.now()));
    };
    try {
      const supplier = await this.suppliers.findById(room.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.calcOffer === undefined || !adapter.capabilities.has('bookingCalc')) {
        return { reason: 'off' };
      }
      const said = await adapter.calcOffer(
        {
          externalId: room.externalOfferId,
          currencyId,
          ...(flights ? { flights: true } : {}),
          ...(ask.gdsPrice ? { gdsPrice: true, onScheduledFlight: scheduled } : {}),
        },
        { signal: late.signal },
      );
      if (said.status === 'off') return { reason: 'off' };
      if (ask.gdsPrice && (said.status === 'gds' || said.gds !== undefined)) {
        this.#countGds(room.supplierId, said.status === 'gds' ? 'no_price' : 'priced', started);
      }
      // What the supplier said is kept, a price or why there is none (a scheduled flight — with its
      // flights when they were asked —, another currency); a failure and «off» are not.
      if (said.status === 'gds') {
        return this.#keep(
          key,
          // Priced with its flights (part 60), the flights were read anyway: kept, not asked again.
          flights || ask.gdsPrice
            ? { reason: 'gds', flights: said.flights === null ? null : flightsOf(said.flights) }
            : { reason: 'gds' },
          ask.gdsPrice ? GDS_PRICE_TTL_MS : FINAL_PRICE_TTL_MS,
        );
      }
      if (said.currency !== room.currency.trim().toUpperCase()) {
        return this.#keep(key, { reason: 'other_currency' });
      }
      if (said.gds !== undefined) {
        const { flights: priced, ...rest } = said.gds;
        return this.#keep(
          key,
          { price: said.price, gds: { ...rest, flights: flightsOf(priced) } },
          GDS_PRICE_TTL_MS,
        );
      }
      return this.#keep(key, { price: said.price });
    } catch (error) {
      if (ask.gdsPrice) this.#countGds(room.supplierId, 'failed', started);
      this.logger.warn(
        {
          offerId: room.id,
          code: late.signal.aborted
            ? 'timeout'
            : error instanceof SupplierError
              ? error.code
              : 'internal',
        },
        'the draft of the offer was not priced',
      );
      return { reason: 'failed' };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * One line of the log a price of a scheduled flight asked (stage 10, part 60): the supplier, the
   * outcome (a failure too), its time and how many were asked this day (UTC) — nothing of the customer or the tour.
   */
  #countGds(supplierId: string, outcome: 'priced' | 'no_price' | 'failed', started: number): void {
    const day = new Date().toISOString().slice(0, 10);
    this.#gdsDay = { day, count: this.#gdsDay.day === day ? this.#gdsDay.count + 1 : 1 };
    this.logger.info?.(
      {
        supplierId,
        outcome,
        durationMs: Date.now() - started,
        gdsPricesToday: this.#gdsDay.count,
      },
      'the price of a scheduled flight was asked',
    );
  }

  #keep(key: string, draft: RoomDraft, ttlMs = FINAL_PRICE_TTL_MS): RoomDraft {
    this.#kept.delete(key);
    if (this.#kept.size >= FINAL_PRICES_KEPT) {
      const [oldest] = this.#kept.keys();
      if (oldest !== undefined) this.#kept.delete(oldest);
    }
    this.#kept.set(key, { until: Date.now() + ttlMs, value: draft });
    return draft;
  }
}
