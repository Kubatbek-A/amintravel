import type { KgsRates, OfferChoice, SearchQuery } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Search } from '../db/schema.js';
import { HotelVariants } from './hotel-variants.js';
import { readOfferRaw } from './offer-details.js';
import { asksRoomOnly } from './room-only.js';
import { normalizeName } from './search-plan.js';
import { priceInBudgetCurrency } from './search-results.js';
import { SearchStore, type StoredOffer } from './search-store.js';
import { nightFlight, type VariantChoice, type VariantParty } from './suitable-variant.js';

/*
 * The hotels of the AI's list studied whole (stage 9, part 6; the owner, 2026-11-17: «сперва бот
 * будет брать полную информацию, а потом только решать, что показывать клиенту»): for a family
 * (children) every variant of each hotel of the shortlist on its date,
 * nights and party — the request of `get_hotel_variants` (`PARTITION_PRICE=63`), made, stored and
 * reused as its search (HotelVariants), so `get_hotel_variants` of a hotel of the list asks the
 * supplier nothing again. The requests go at once, within the limits of the transport
 * (`search.supplierConcurrency` per supplier), for STUDY_DEADLINE_MS at most; a hotel not studied
 * by then, or whose supplier failed, stays as the search found it. Nothing here fails the search.
 */

/**
 * How long the study of the hotels of a list takes at most. The narrowed request of a hotel takes
 * 0.3–0.7 s at Kompas (the reference of SAMO, section 8: a recheck is the same request), so 12
 * hotels of one supplier, 2 at a time, take 1.8–4.2 s; the owner agreed to an answer 5–8 s longer.
 */
export const STUDY_DEADLINE_MS = 6_000;
/** The variants of a hotel read at most (the live answers: 4–40 rows of a hotel). */
export const STUDY_VARIANTS_MAX = 40;

export interface StudyOptions {
  /** The conversation whose AI searches: the searches of the variants are stored with it. */
  conversationId?: string;
  /** Instead of STUDY_DEADLINE_MS (tests). */
  deadlineMs?: number;
  /** How long the variants studied are reused (stage 10, part 49: `search.studyCacheMinutes`). */
  reuseMinutes?: number;
}

/** What the log `ai list studied` tells of a family's list (stage 10, part 49). */
export interface StudyTally {
  /** The hotels of the shortlist. */
  shortlist: number;
  /** Those studied (a variant chosen). */
  studied: number;
  /** The hotels of the list. */
  listed: number;
  /** Of them, the studied. */
  listedStudied: number;
  /** The farthest place in the shortlist of a hotel of the list, from 1; 0 — none listed. */
  deepest: number;
}

/**
 * How many hotels of a family's shortlist were studied and listed (stage 10, part 49 — the task of
 * 01.12: «сколько из 12-13 изученных отелей попадает в ответ»): `pool` — the candidates of the
 * shortlist in its order (a studied one with its `choice`), `listed` — the ids of the offers of the
 * list. `deepest` tells whether a shorter shortlist would give the same list.
 */
export function studyTally(
  pool: readonly { hotel: string; choice?: unknown; stored: { id: string } }[],
  listed: ReadonlySet<string>,
): StudyTally {
  const hotels = [...new Set(pool.map((one) => one.hotel))];
  const studied = new Set(pool.filter((one) => one.choice !== undefined).map((one) => one.hotel));
  const shown = [
    ...new Set(pool.filter((one) => listed.has(one.stored.id)).map((one) => one.hotel)),
  ];
  return {
    shortlist: hotels.length,
    studied: studied.size,
    listed: shown.length,
    listedStudied: shown.filter((hotel) => studied.has(hotel)).length,
    deepest: Math.max(0, ...shown.map((hotel) => hotels.indexOf(hotel) + 1)),
  };
}

/** Where OfferStudy writes its lines (ids, codes and numbers). PinoLogger fits it. */
export interface OfferStudyLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** A stored variant as the choice reads it (chooseVariant). */
export interface StudiedVariant {
  room: string;
  meal: string;
  /** In som when it has one: the variants of a hotel are of one currency. */
  price: number;
  placement: string | null;
  stored: StoredOffer;
}

/** A stored variant for the choice. */
export function studiedVariant(stored: StoredOffer): StudiedVariant {
  return {
    room: stored.room,
    meal: stored.meal,
    price: stored.priceKgs ?? stored.price,
    placement: readOfferRaw(stored.raw).placement ?? null,
    stored,
  };
}

/**
 * Whether a variant answers what the customer asked of the search: the meal named — one of `meals`,
 * those of the hotel's offers the search found (`normalizeName`) — and the budget, as the search
 * applies it (no rate of the currency — no budget). The variants are asked without the filters of
 * the search.
 */
export function fitsSearch(
  variant: Pick<StoredOffer, 'meal' | 'price' | 'currency'>,
  query: Pick<SearchQuery, 'meals' | 'budget'>,
  meals: ReadonlySet<string>,
  rates: KgsRates,
): boolean {
  if (query.meals.length > 0 && !meals.has(normalizeName(variant.meal))) return false;
  if (query.budget === undefined) return true;
  const price = priceInBudgetCurrency(variant, query.budget, rates);
  return price === undefined || price <= query.budget.max;
}

/**
 * What the AI is told of the variant chosen for a hotel (OfferChoice): the choice, the flight there
 * in the deep of the night for a party with children (`listTime` of the variant), and the cheapest
 * variant of the hotel when it is not the chosen.
 */
export function offerChoiceOf(
  choice: VariantChoice<StudiedVariant>,
  party: VariantParty,
  variants: number,
): OfferChoice {
  const minuses = [...choice.minuses];
  const times = readOfferRaw(choice.chosen.stored.raw).departureTimes;
  if (party.childrenAges.length > 0 && nightFlight(times, party.nightUntil)) {
    minuses.push('night_flight');
  }
  const cheapest = choice.cheapest;
  return {
    why: [...choice.why],
    childBed: choice.childBed,
    familyRoom: choice.familyRoom,
    minuses,
    cheaper:
      cheapest === choice.chosen
        ? null
        : {
            room: cheapest.stored.room,
            placement: cheapest.placement,
            meal: cheapest.stored.meal,
            price: cheapest.stored.price,
            currency: cheapest.stored.currency,
            priceKgs: cheapest.stored.priceKgs,
          },
    variants,
  };
}

/** No study: what the search gets where there is none (tests). */
export const NO_STUDY: Pick<OfferStudy, 'study'> = {
  study: () => Promise.resolve(new Map()),
};

@Injectable()
export class OfferStudy {
  constructor(
    @Inject(HotelVariants) private readonly variants: Pick<HotelVariants, 'storedVariants'>,
    @Inject(SearchStore) private readonly store: Pick<SearchStore, 'page'>,
    @InjectPinoLogger(OfferStudy.name) private readonly logger: OfferStudyLogger,
  ) {}

  /**
   * Every variant of the hotel of each of `offers` (offers of the search `parent`), by the id of the
   * offer, cheapest first: asked at once, for the deadline at most. A hotel whose supplier failed,
   * that did not answer in time or has nothing that can be sold is not in the map.
   */
  async study(
    offers: readonly StoredOffer[],
    parent: Pick<Search, 'query'>,
    options: StudyOptions = {},
  ): Promise<Map<string, StoredOffer[]>> {
    const started = performance.now();
    const studied = new Map<string, StoredOffer[]>();
    if (offers.length === 0) return studied;
    const signal = AbortSignal.timeout(options.deadlineMs ?? STUDY_DEADLINE_MS);
    let failed = 0;
    const one = async (offer: StoredOffer): Promise<void> => {
      try {
        const found = await this.variants.storedVariants(offer, parent, {
          ...(options.conversationId === undefined
            ? {}
            : { conversationId: options.conversationId }),
          // The variants without a meal only of a search that asked for them (stage 10, part 42).
          ...(asksRoomOnly(parent.query.meals) ? { roomOnly: true } : {}),
          // Kept longer than the search (stage 10, part 49).
          ...(options.reuseMinutes === undefined ? {} : { reuseMinutes: options.reuseMinutes }),
          signal,
        });
        if (found.kind !== 'found') {
          failed += 1;
          return;
        }
        if (found.search.resultCount === 0) return;
        studied.set(offer.id, await this.store.page(found.search.id, 1, STUDY_VARIANTS_MAX));
      } catch (error) {
        failed += 1;
        this.logger.warn({ err: error, offerId: offer.id }, 'a hotel of the list was not studied');
      }
    };
    const late = new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
    await Promise.race([Promise.all(offers.map(one)), late]);
    // What comes after the deadline is not waited for: those hotels stay as the search found them.
    const result = new Map(studied);
    this.logger.info(
      {
        hotels: offers.length,
        studied: result.size,
        failed,
        late: signal.aborted,
        durationMs: Math.round(performance.now() - started),
      },
      'hotels of the list studied',
    );
    return result;
  }
}
