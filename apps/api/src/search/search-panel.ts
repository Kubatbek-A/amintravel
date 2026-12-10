import {
  mealClassOf,
  type PanelCharges,
  type PanelChildBed,
  type PanelHotel,
  type PanelOffer,
  type PanelPartyFit,
  SEARCH_PANEL_DESCRIPTION_MAX,
  SEARCH_PANEL_MAX_OFFERS,
  SEARCH_PANEL_PHOTOS_MAX,
  type SearchPanelResponse,
  type SearchRowsResponse,
  type SupplierHotelRef,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, or } from 'drizzle-orm';
import * as z from 'zod';
import { childBedForAi } from '../ai/ai-format.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelMatches, type Search, supplierHotelDetails } from '../db/schema.js';
import { type HotelRating, HotelLinks, type OfferLinks } from '../hotels/hotel-links.js';
import { type PriorityHit, PriorityHotels } from '../priority-hotels/priority-hotels.js';
import { settingOf } from '../settings/setting-value.js';
import { SettingsService } from '../settings/settings.service.js';
import { flightKindOf } from './flight-kind.js';
import { type OfferCharges, storedCharges } from './offer-charges.js';
import { LIST_EXTRAS_WAIT_MS, OfferContents } from './offer-contents.js';
import { readOfferRaw } from './offer-details.js';
import { answerStatus, rowsResponseOf } from './row-report.js';
import { hotelKeyOf } from './search-results.js';
import { type StoredOffer, SearchStore, toOfferSummary } from './search-store.js';
import { childrenWithoutBed, OWN_BED_FROM_AGE, partyPlaces } from './suitable-variant.js';

/*
 * The offers of a search as the «Поиск туров» page shows them (stage 10, part 45 — the owner,
 * 2026-12-01: «как поиск на tourvisor.ru»): every offer of the search with the hotel it stands for
 * (`hotel_key`: one hotel of two suppliers — the twin at Kompas, HotelMatches — is one card), its
 * flight and the required extras known (part 41); the hotels with what is stored of them. Nothing is
 * asked of a supplier here but the required extras of the offers the page shows (`charges`).
 */

/** The key of the hotel of an offer: its `hotel_key`, or its own (an offer stored before 5c). */
export const offerHotelKey = (
  offer: Pick<StoredOffer, 'hotelKey' | 'supplierId' | 'hotelExternalId'>,
) => offer.hotelKey ?? hotelKeyOf(offer.supplierId, offer.hotelExternalId);

/** A supplier's hotel of a key (`<supplier_id>:<external_id>`). */
export function refOfKey(key: string): SupplierHotelRef | undefined {
  const at = key.indexOf(':');
  if (at <= 0 || at === key.length - 1) return undefined;
  return { supplierId: key.slice(0, at), hotelExternalId: key.slice(at + 1) };
}

/** The charges of the page: the required extras and the total, not the optional ones. */
export function panelChargesOf(charges: OfferCharges): PanelCharges {
  const charge = ({ name, date, amount, currency }: OfferCharges['required'][number]) => ({
    name,
    date,
    amount,
    currency,
  });
  return {
    status: charges.status,
    complete: charges.complete,
    total: charges.total,
    currency: charges.currency,
    required: charges.required.map(charge),
    otherCurrency: charges.otherCurrency.map(charge),
  };
}

/**
 * How the children of an offer sleep, for the column «Номер» of the page (stage 10, part 73): the
 * reading of the bot (childBedForAi, childrenWithoutBed), a child of `ownBedFrom` and older needing a
 * bed of its own (`search.ownBedFromAge`); null — no child needs one, or the placement does not tell.
 */
export function panelChildBedOf(
  placement: string | null | undefined,
  party: { adults: number; childrenAges: readonly number[] },
  ownBedFrom: number = OWN_BED_FROM_AGE,
): PanelChildBed | null {
  const bed = childBedForAi(placement, party.adults, party.childrenAges, ownBedFrom);
  if (bed === 'own') {
    return { bed, children: party.childrenAges.filter((age) => age >= ownBedFrom).length };
  }
  if (bed === 'shared') {
    return { bed, children: childrenWithoutBed(placement, party.childrenAges, ownBedFrom) };
  }
  return null;
}

/**
 * Whether the party of an offer sleeps in it, for the column «Номер» of the page (stage 10, part
 * 92): partyPlaces by the owner's rule, as the bot's list takes it.
 */
export function panelPartyFitOf(
  offer: Pick<StoredOffer, 'room' | 'adults' | 'childrenAges'>,
  placement: string,
  ownBedFrom: number = OWN_BED_FROM_AGE,
): PanelPartyFit {
  const places = partyPlaces(
    { room: offer.room, placement: placement === '' ? null : placement },
    { adults: offer.adults, childrenAges: offer.childrenAges, ownBedFrom },
  );
  return { fit: places.fit, reason: places.reason };
}

/**
 * An offer as the page shows it: the short fields, its hotel, flight, meal and known charges; its
 * placement and how its children sleep (stage 10, part 73).
 */
export function panelOfferOf(
  offer: StoredOffer,
  links: OfferLinks | undefined,
  ownBedFrom: number = OWN_BED_FROM_AGE,
): PanelOffer {
  const raw = readOfferRaw(offer.raw);
  const charges = storedCharges(offer.raw);
  const placement = raw.placement?.trim() ?? '';
  return {
    ...toOfferSummary(offer, links?.hotel ?? null, links?.tour ?? null),
    hotelKey: offerHotelKey(offer),
    flightKind: flightKindOf(raw.tour, raw.regularFlight),
    program: raw.tour ?? null,
    flight: raw.flight ?? null,
    mealClass: mealClassOf(raw.mealGroup, offer.meal),
    charges: charges === undefined ? null : panelChargesOf(charges),
    placement: placement === '' ? null : placement,
    childBed: panelChildBedOf(placement, offer, ownBedFrom),
    partyFit: panelPartyFitOf(offer, placement, ownBedFrom),
  };
}

/** What is stored of a hotel: its description and photos (supplier_hotel_details). */
export interface StoredHotelInfo {
  description: string | null;
  photos: readonly string[];
}

/** The start of a description: whole words up to SEARCH_PANEL_DESCRIPTION_MAX, with «…». */
export function shortDescription(text: string | null | undefined): string | null {
  const plain = (text ?? '').replace(/\s+/gu, ' ').trim();
  if (plain === '') return null;
  if (plain.length <= SEARCH_PANEL_DESCRIPTION_MAX) return plain;
  const cut = plain.slice(0, SEARCH_PANEL_DESCRIPTION_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > SEARCH_PANEL_DESCRIPTION_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * The hotels of the offers (cheapest first), a card each by its key, in the order of their cheapest
 * offer: the name, stars, category and resort of the hotel of the key itself when one of its offers
 * is of it (the twin at Kompas), else of its cheapest offer; the rating, the photos and description,
 * the agency's mark, by its key. Pure.
 */
export function panelHotelsOf(
  offers: readonly StoredOffer[],
  known: {
    ratings: ReadonlyMap<string, HotelRating>;
    info: ReadonlyMap<string, StoredHotelInfo>;
    agency: ReadonlyMap<string, PriorityHit>;
  },
): PanelHotel[] {
  const shown = new Map<string, StoredOffer>();
  for (const offer of offers) {
    const key = offerHotelKey(offer);
    const kept = shown.get(key);
    const own = hotelKeyOf(offer.supplierId, offer.hotelExternalId) === key;
    const keptOwn = kept !== undefined && hotelKeyOf(kept.supplierId, kept.hotelExternalId) === key;
    if (kept === undefined || (own && !keptOwn)) shown.set(key, offer);
  }
  return [...shown].map(([key, offer]) => {
    const rating = known.ratings.get(key);
    const info = known.info.get(key);
    const agency = known.agency.get(key);
    return {
      key,
      name: offer.hotelName,
      stars: offer.stars,
      category: offer.category,
      resort: offer.resortName,
      rating: rating?.score ?? null,
      reviews: rating?.reviews ?? null,
      photos: (info?.photos ?? []).slice(0, SEARCH_PANEL_PHOTOS_MAX),
      description: info?.description ?? null,
      agency: agency === undefined ? null : { mark: agency.mark, note: agency.note || null },
      beachLine: agency?.beachLine ?? null,
    };
  });
}

/**
 * The offers of a search for the page (`panel`), the required extras of some of them (`charges`),
 * the suppliers' hotels of a key of a search (`hotelRefs`: «Найти больше туров» of one hotel).
 */
@Injectable()
export class SearchPanel {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SearchStore) private readonly store: SearchStore,
    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linksFor' | 'ratingsFor'>,
    @Inject(PriorityHotels) private readonly priority: Pick<PriorityHotels, 'marksFor'>,
    @Inject(OfferContents) private readonly contents: Pick<OfferContents, 'chargesFor'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  /** The search `searchId` as the page shows it; undefined — no such search. */
  async panel(searchId: string): Promise<SearchPanelResponse | undefined> {
    const search = await this.store.findSearch(searchId);
    if (search === undefined) return undefined;
    const offers =
      search.resultCount === 0 ? [] : await this.store.page(search.id, 1, SEARCH_PANEL_MAX_OFFERS);
    // One offer of each hotel stands for it: its rating is the hotel's.
    const cheapest = new Map<string, StoredOffer>();
    for (const offer of offers) {
      const key = offerHotelKey(offer);
      if (!cheapest.has(key)) cheapest.set(key, offer);
    }
    const [links, ratings, info, agency, ownBedFrom] = await Promise.all([
      this.links.linksFor(offers),
      this.links.ratingsFor([...cheapest.values()]),
      this.#info(offers),
      this.#agency(search, offers.length > 0),
      // The age of a bed of its own, as the bot reads it (stage 10, part 73).
      settingOf(this.settings, 'search.ownBedFromAge'),
    ]);
    const byKey = new Map<string, HotelRating>();
    for (const [key, offer] of cheapest) {
      const rating = ratings.get(offer.id);
      if (rating !== undefined) byKey.set(key, rating);
    }
    return {
      searchId: search.id,
      query: search.query,
      partial: search.partial,
      searchedAt: search.createdAt.toISOString(),
      // Without the rows of the answers (stage 10, part 83): the administrator's alone (`rows`).
      suppliers: search.supplierResults.map(answerStatus),
      hotels: panelHotelsOf(offers, { ratings: byKey, info, agency }),
      offers: offers.map((offer) => panelOfferOf(offer, links.get(offer.id), ownBedFrom)),
      truncated: search.resultCount > offers.length,
    };
  }

  /**
   * What each supplier's answers to the search `searchId` held (stage 10, part 83): the rows, those
   * shown, those dropped and why, a sample of the dropped; undefined — no such search.
   */
  async rows(searchId: string): Promise<SearchRowsResponse | undefined> {
    const search = await this.store.findSearch(searchId);
    return search === undefined ? undefined : rowsResponseOf(search.id, search.supplierResults);
  }

  /**
   * The required extras of the offers `ids` of the search `searchId` (stage 10, part 41: asked of
   * their suppliers, LIST_EXTRAS_WAIT_MS at most; kept with the offer), by the offer's id; an offer
   * of another search is not asked; undefined — no such search.
   */
  async charges(
    searchId: string,
    ids: readonly string[],
  ): Promise<Map<string, PanelCharges> | undefined> {
    const search = await this.store.findSearch(searchId);
    if (search === undefined) return undefined;
    const offers = (await this.store.offersByIds([...new Set(ids)])).filter(
      (offer) => offer.searchId === search.id,
    );
    const found = await this.contents.chargesFor(offers, LIST_EXTRAS_WAIT_MS);
    return new Map([...found].map(([id, charges]) => [id, panelChargesOf(charges)]));
  }

  /**
   * The hotel `key` of the search at each supplier (stage 10, part 45: «Найти больше туров» of one
   * hotel): the hotels of its offers, the hotel of the key itself, and those the catalog pairs with
   * it (hotel_matches); undefined — the search has no offer of it.
   */
  async hotelRefs(
    searchId: string,
    key: string,
  ): Promise<{ search: Search; name: string; at: SupplierHotelRef[] } | undefined> {
    const search = await this.store.findSearch(searchId);
    if (search === undefined) return undefined;
    const offers = (await this.store.page(search.id, 1, SEARCH_PANEL_MAX_OFFERS)).filter(
      (offer) => offerHotelKey(offer) === key,
    );
    if (offers.length === 0) return undefined;
    const refs = new Map<string, SupplierHotelRef>();
    const add = (ref: SupplierHotelRef) =>
      refs.set(hotelKeyOf(ref.supplierId, ref.hotelExternalId), ref);
    for (const offer of offers) {
      add({ supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId });
    }
    const own = refOfKey(key);
    if (own !== undefined) {
      add(own);
      const paired = await this.db
        .select({ supplierId: hotelMatches.supplierId, externalId: hotelMatches.externalId })
        .from(hotelMatches)
        .where(
          and(
            eq(hotelMatches.twinSupplierId, own.supplierId),
            eq(hotelMatches.twinExternalId, own.hotelExternalId),
          ),
        );
      for (const row of paired)
        add({ supplierId: row.supplierId, hotelExternalId: row.externalId });
    }
    return { search, name: offers[0]!.hotelName, at: [...refs.values()] };
  }

  /**
   * The stored description and photos of the hotels of the offers, by their key: of the hotel of the
   * key (the twin at Kompas with its page), else of an offer's own hotel.
   */
  async #info(offers: readonly StoredOffer[]): Promise<Map<string, StoredHotelInfo>> {
    const info = new Map<string, StoredHotelInfo>();
    if (offers.length === 0) return info;
    const wanted = new Map<string, string[]>();
    const keys = new Map<string, SupplierHotelRef>();
    for (const offer of offers) {
      const key = offerHotelKey(offer);
      const refs = wanted.get(key) ?? [];
      for (const ref of [key, hotelKeyOf(offer.supplierId, offer.hotelExternalId)]) {
        if (!refs.includes(ref)) refs.push(ref);
        const parsed = refOfKey(ref);
        if (parsed !== undefined) keys.set(ref, parsed);
      }
      wanted.set(key, refs);
    }
    const all = [...keys.values()];
    const rows: {
      supplierId: string;
      externalId: string;
      description: string | null;
      photos: { url: string }[];
    }[] = [];
    // A few hundred hotels at most: in batches, by the unique index of the table.
    for (let start = 0; start < all.length; start += 500) {
      const batch = all.slice(start, start + 500);
      rows.push(
        ...(await this.db
          .select({
            supplierId: supplierHotelDetails.supplierId,
            externalId: supplierHotelDetails.externalId,
            description: supplierHotelDetails.description,
            photos: supplierHotelDetails.photos,
          })
          .from(supplierHotelDetails)
          .where(
            and(
              eq(supplierHotelDetails.status, 'found'),
              inArray(
                supplierHotelDetails.externalId,
                batch.map((ref) => ref.hotelExternalId),
              ),
              or(
                ...[...new Set(batch.map((ref) => ref.supplierId))].map((id) =>
                  eq(supplierHotelDetails.supplierId, id),
                ),
              ),
            ),
          )),
      );
    }
    const byRef = new Map(rows.map((row) => [hotelKeyOf(row.supplierId, row.externalId), row]));
    for (const [key, refs] of wanted) {
      const rowsOf = refs.flatMap((ref) => byRef.get(ref) ?? []);
      const described = rowsOf.find((row) => shortDescription(row.description) !== null);
      const pictured = rowsOf.find((row) => row.photos.some((photo) => isHttps(photo.url)));
      if (described === undefined && pictured === undefined) continue;
      info.set(key, {
        description: shortDescription(described?.description),
        photos: (pictured?.photos ?? []).map((photo) => photo.url).filter(isHttps),
      });
    }
    return info;
  }

  /** The agency's marks of the hotels (priority_hotels); none read — none. */
  async #agency(search: Search, any: boolean): Promise<Map<string, PriorityHit>> {
    if (!any) return new Map();
    try {
      // Every name of each hotel, its Latin name of the catalog too (as the AI's list reads them).
      return await this.priority.marksFor(
        search.query.country,
        await this.store.hotelNames(search.id),
      );
    } catch {
      return new Map();
    }
  }
}

const PhotoUrl = z.url({ protocol: /^https$/ });
/** An address of a photo the contract reads as well (the page parses the answer with it). */
export const isHttps = (url: string): boolean => PhotoUrl.safeParse(url).success;
