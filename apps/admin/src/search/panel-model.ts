import {
  MEAL_CLASSES,
  type MealClass,
  type OfferAvailability,
  type PanelCharges,
  type PanelHotel,
  type PanelOffer,
  type SearchPanelResponse,
  type SearchSupplierStatus,
} from '@amin/contracts';

/*
 * What the «Поиск туров» page makes of a search (stage 10, part 45 — the owner, 2026-12-01: «как
 * поиск на tourvisor.ru»): the hotels as cards, each with the variants of every supplier from the
 * cheapest; the summary of the suppliers; the filters and the order of the results, all without a
 * new search. Pure functions: the page keeps the state, these read it.
 */

/** The order of the cards. */
export const PANEL_SORTS = ['price', 'rating', 'stars'] as const;
export type PanelSort = (typeof PANEL_SORTS)[number];

/** The price shown: in the supplier's currency, or in som by the rate of the settings. */
export const PANEL_CURRENCIES = ['supplier', 'KGS'] as const;
export type PanelCurrency = (typeof PANEL_CURRENCIES)[number];

/** The filters of the results, applied without a new search. */
export interface PanelFilters {
  /** The suppliers unticked in the summary: their variants are not shown. */
  hiddenSuppliers: readonly string[];
  /** The meal of this class and above; null — any. */
  mealFrom: MealClass | null;
  /** The stars of the hotel; empty — any. */
  stars: readonly number[];
  /** No variant «под запрос» or without places, in the hotel or on a flight. */
  placesOnly: boolean;
  /** Charters (blocks of seats) only. */
  charterOnly: boolean;
  /** No variant the party does not sleep in (stage 10, part 92): on by default. */
  partyOnly: boolean;
  /** The agency's hotels only (its list, «Приоритетные отели»). */
  agencyOnly: boolean;
  /** The rating of the guests from this, out of 10; null — any. */
  ratingFrom: number | null;
}

export const NO_FILTERS: PanelFilters = {
  hiddenSuppliers: [],
  mealFrom: null,
  stars: [],
  placesOnly: false,
  charterOnly: false,
  partyOnly: true,
  agencyOnly: false,
  ratingFrom: null,
};

/** The charges of the offers asked by the page, by the offer's id (they win over the stored ones). */
export type ChargesById = ReadonlyMap<string, PanelCharges>;

/**
 * The price of a variant as shown: the tour and its required extras (stage 10, part 41) when they
 * are known — `extra` their sum in the currency of the tour, `otherCurrency` those that are not added;
 * `kgs` — the same in som by the rate of the search, null without one; `status` — what the
 * suppliers said of the extras (null — not asked yet).
 */
export interface ShownPrice {
  amount: number;
  currency: string;
  kgs: number | null;
  extra: number | null;
  otherCurrency: PanelCharges['otherCurrency'];
  required: PanelCharges['required'];
  status: PanelCharges['status'] | null;
}

/** The charges of an offer: those the page asked, else those stored with it. */
export function chargesOf(offer: PanelOffer, asked: ChargesById): PanelCharges | null {
  return asked.get(offer.id) ?? offer.charges;
}

const toCents = (value: number): number => Math.round(value * 100) / 100;

/** The price of a variant with its required extras, when known (see ShownPrice). */
export function shownPrice(offer: PanelOffer, asked: ChargesById = new Map()): ShownPrice {
  const charges = chargesOf(offer, asked);
  // Charges of another currency than the offer's (never, but a stored one of an older form): ignored.
  const own = charges !== null && charges.currency === offer.currency.toUpperCase();
  const amount = own ? charges.total : offer.price;
  const extra = own && charges.total > offer.price ? toCents(charges.total - offer.price) : null;
  return {
    amount,
    currency: offer.currency,
    kgs: offer.kgsRate === null ? null : Math.round(amount * offer.kgsRate),
    extra,
    otherCurrency: own ? charges.otherCurrency : [],
    required: own ? charges.required : [],
    status: charges?.status ?? null,
  };
}

/** Compares two prices: in som when both have one, else as they are (cheapest first). */
export function comparePrices(one: ShownPrice, other: ShownPrice): number {
  if (one.kgs !== null && other.kgs !== null) return one.kgs - other.kgs;
  if (one.kgs !== null) return -1;
  if (other.kgs !== null) return 1;
  return one.amount - other.amount;
}

/** Whether the meal class is `from` or above; a meal of no class is kept (nothing says it is below). */
export function mealAtLeast(meal: MealClass | null, from: MealClass | null): boolean {
  if (from === null || meal === null) return true;
  return MEAL_CLASSES.indexOf(meal) >= MEAL_CLASSES.indexOf(from);
}

const BOOKABLE: ReadonlySet<OfferAvailability> = new Set(['yes', 'few', 'unknown']);

/** Places in the hotel and on both flights: none «под запрос» or «нет мест». */
export function hasPlaces(offer: PanelOffer): boolean {
  return (
    BOOKABLE.has(offer.hotelAvailability) &&
    BOOKABLE.has(offer.flightThere) &&
    BOOKABLE.has(offer.flightBack)
  );
}

/**
 * Whether the party sleeps in a variant (stage 10, part 92): all but those the server marks «не
 * подходит»; «размещение не указано» stays, marked.
 */
export const fitsParty = (offer: PanelOffer): boolean => offer.partyFit?.fit !== 'not';

/** How many variants the filter «Только подходящие составу» hides (stage 10, part 92). */
export function partyHiddenCount(offers: readonly PanelOffer[], filters: PanelFilters): number {
  return filters.partyOnly ? offers.filter((offer) => !fitsParty(offer)).length : 0;
}

/** Whether a variant passes the filters (its hotel's by `hotel`). */
export function fitsFilters(
  offer: PanelOffer,
  hotel: PanelHotel | undefined,
  filters: PanelFilters,
) {
  if (filters.hiddenSuppliers.includes(offer.supplier)) return false;
  if (!mealAtLeast(offer.mealClass, filters.mealFrom)) return false;
  if (filters.placesOnly && !hasPlaces(offer)) return false;
  if (filters.charterOnly && offer.flightKind !== 'charter') return false;
  if (filters.partyOnly && !fitsParty(offer)) return false;
  const stars = hotel?.stars ?? offer.stars;
  if (filters.stars.length > 0 && (stars === null || !filters.stars.includes(stars))) return false;
  if (filters.agencyOnly && (hotel?.agency ?? null) === null) return false;
  if (filters.ratingFrom !== null && (hotel?.rating ?? null) === null) return false;
  if (filters.ratingFrom !== null && hotel!.rating! < filters.ratingFrom) return false;
  return true;
}

/** A hotel's card: the hotel, its variants that pass the filters from the cheapest, its best. */
export interface HotelCard {
  hotel: PanelHotel;
  variants: PanelOffer[];
  best: PanelOffer;
  bestPrice: ShownPrice;
  /** The suppliers of its variants, in the order of their cheapest. */
  suppliers: string[];
}

/** A hotel of an offer whose key no hotel of the answer has (never, but the page shows it all the same). */
function hotelOfOffer(offer: PanelOffer): PanelHotel {
  return {
    key: offer.hotelKey,
    name: offer.hotel,
    stars: offer.stars,
    category: offer.category,
    resort: offer.resort,
    rating: null,
    reviews: null,
    photos: [],
    description: null,
    agency: null,
    beachLine: null,
  };
}

/**
 * The cards of a search: one a hotel (one hotel of two suppliers is one key, so one card), with its
 * variants that pass the filters, from the cheapest (the suppliers mixed); a hotel with none — no
 * card. By price — the best variant's; by rating or stars — the highest first, then by price.
 */
export function hotelCards(
  panel: Pick<SearchPanelResponse, 'hotels' | 'offers'>,
  filters: PanelFilters,
  sort: PanelSort,
  asked: ChargesById = new Map(),
): HotelCard[] {
  const hotels = new Map(panel.hotels.map((hotel) => [hotel.key, hotel]));
  const groups = new Map<string, PanelOffer[]>();
  for (const offer of panel.offers) {
    const hotel = hotels.get(offer.hotelKey);
    if (!fitsFilters(offer, hotel, filters)) continue;
    const variants = groups.get(offer.hotelKey) ?? [];
    variants.push(offer);
    groups.set(offer.hotelKey, variants);
  }
  const cards = [...groups].map(([key, offers]): HotelCard => {
    const priced = offers
      .map((offer, at) => ({ offer, at, price: shownPrice(offer, asked) }))
      // Stable: the search's own order among equal prices.
      .sort((one, other) => comparePrices(one.price, other.price) || one.at - other.at);
    const variants = priced.map((one) => one.offer);
    return {
      hotel: hotels.get(key) ?? hotelOfOffer(variants[0]!),
      variants,
      best: variants[0]!,
      bestPrice: priced[0]!.price,
      suppliers: [...new Set(variants.map((offer) => offer.supplier))],
    };
  });
  const byPrice = (one: HotelCard, other: HotelCard) =>
    comparePrices(one.bestPrice, other.bestPrice);
  const highest = (value: number | null) => value ?? -1;
  return cards.sort((one, other) => {
    if (sort === 'rating') {
      return highest(other.hotel.rating) - highest(one.hotel.rating) || byPrice(one, other);
    }
    if (sort === 'stars') {
      return highest(other.hotel.stars) - highest(one.hotel.stars) || byPrice(one, other);
    }
    return byPrice(one, other);
  });
}

/** The cards by resort, the resorts in the order of their first card. */
export function byResort(cards: readonly HotelCard[]): { resort: string; cards: HotelCard[] }[] {
  const groups = new Map<string, HotelCard[]>();
  for (const card of cards) {
    const list = groups.get(card.hotel.resort) ?? [];
    list.push(card);
    groups.set(card.hotel.resort, list);
  }
  return [...groups].map(([resort, list]) => ({ resort, cards: list }));
}

/** The variants of a hotel by room («Группировать по номерам»), the rooms by their cheapest. */
export function byRoom(
  variants: readonly PanelOffer[],
): { room: string; variants: PanelOffer[] }[] {
  const groups = new Map<string, PanelOffer[]>();
  for (const offer of variants) {
    const key = offer.room.trim().toLowerCase();
    const list = groups.get(key) ?? [];
    list.push(offer);
    groups.set(key, list);
  }
  return [...groups.values()].map((list) => ({ room: list[0]!.room, variants: list }));
}

/** How a supplier took part, for the summary: its column, its best price and its offers shown. */
export interface SupplierSummary {
  status: SearchSupplierStatus;
  /**
   * `found` — offers in the results (`partial` — it did not answer in full); `none` — «туров нет»:
   * it answered with nothing, or was not asked (no such country from the city, no such resorts or
   * meals); `failed` — «не ответил».
   */
  column: 'found' | 'none' | 'failed';
  partial: boolean;
  offers: number;
  best: { offer: PanelOffer; price: ShownPrice } | null;
}

/**
 * The summary of the suppliers of a search: each with its column, the number of its offers in the
 * results and its cheapest (the filters but its own tick applied: the summary is where the ticks
 * are); a supplier still asked meanwhile (`answered` — those that have, of a search that runs) —
 * none of it yet.
 */
export function supplierSummary(
  panel: Pick<SearchPanelResponse, 'suppliers' | 'hotels' | 'offers'>,
  filters: PanelFilters,
  asked: ChargesById = new Map(),
): SupplierSummary[] {
  const hotels = new Map(panel.hotels.map((hotel) => [hotel.key, hotel]));
  const shown = { ...filters, hiddenSuppliers: [] };
  return panel.suppliers.map((status) => {
    const own = panel.offers.filter(
      (offer) =>
        offer.supplier === status.supplier && fitsFilters(offer, hotels.get(offer.hotelKey), shown),
    );
    let best: SupplierSummary['best'] = null;
    for (const offer of own) {
      const price = shownPrice(offer, asked);
      if (best === null || comparePrices(price, best.price) < 0) best = { offer, price };
    }
    // Not answered in full with nothing, or stopped by the cap of requests: not «ничего не нашёл».
    const column: SupplierSummary['column'] =
      status.outcome === 'failed' ||
      (own.length === 0 && (status.outcome === 'partial' || status.skipReason === 'request_cap'))
        ? 'failed'
        : own.length > 0
          ? 'found'
          : 'none';
    return {
      status,
      column,
      partial: status.outcome === 'partial',
      offers: own.length,
      best,
    };
  });
}

/** Whether some offer has a som price: the switch of the currency is shown then. */
export const hasSomPrices = (offers: readonly PanelOffer[]): boolean =>
  offers.some((offer) => offer.kgsRate !== null);

/** Whether some hotel has a rating of the guests: the filter and the order by it are shown then. */
export const hasRatings = (hotels: readonly PanelHotel[]): boolean =>
  hotels.some((hotel) => hotel.rating !== null);

/** The stars of the hotels of a search, from the most (the filter of the stars). */
export const starsOf = (hotels: readonly PanelHotel[]): number[] =>
  [...new Set(hotels.flatMap((hotel) => (hotel.stars === null ? [] : [hotel.stars])))].sort(
    (one, other) => other - one,
  );

/** The variants of an opened card whose extras the page asks (stage 10, part 84): its cheapest. */
export const CARD_CHARGES_MAX = 20;

/**
 * The offers whose required extras the page asks (stage 10, part 41): `also` — those the manager
 * opened or marked «в подборку» (part 84) —, the cheapest CARD_CHARGES_MAX variants of the cards
 * opened (a card lists them from the cheapest) and the best variant of each card shown, not asked
 * yet and not stored, `max` at most, in that order.
 */
export function chargesToAsk(
  cards: readonly HotelCard[],
  opened: ReadonlySet<string>,
  asked: ReadonlySet<string>,
  max: number,
  also: readonly PanelOffer[] = [],
): string[] {
  const wanted: string[] = [];
  const add = (offer: PanelOffer) => {
    if (wanted.length >= max || asked.has(offer.id) || offer.charges !== null) return;
    if (!wanted.includes(offer.id)) wanted.push(offer.id);
  };
  also.forEach(add);
  for (const card of cards) {
    if (opened.has(card.hotel.key)) card.variants.slice(0, CARD_CHARGES_MAX).forEach(add);
  }
  for (const card of cards) add(card.best);
  return wanted;
}

/**
 * A variant of a hotel as the page tells it from another (stage 10, part 84): its supplier, the
 * program of its tour (else its flight), room, meal, placement, date, nights and party, the words
 * without their case — a variant loaded under a card that is so one of the search's is the same.
 */
export function variantKey(offer: PanelOffer): string {
  const word = (text: string | null) => (text ?? '').trim().toLowerCase();
  return [
    offer.supplier,
    word(offer.program ?? offer.flight),
    word(offer.room),
    word(offer.meal),
    word(offer.placement),
    offer.checkIn,
    String(offer.nights),
    String(offer.adults),
    offer.childrenAges.join(','),
  ].join('|');
}

/**
 * The variants of one hotel loaded under its card (stage 10, part 45: «Найти больше туров»; part
 * 84: at its first opening) put into the search's: those of the search stay, a loaded one that is
 * one of them (by its id or variantKey) is left out — a variant of the search may be marked «в
 * подборку» —, the others are added; the hotel's card by the newer. The card orders them by price.
 */
export function withHotelOffers(
  panel: SearchPanelResponse,
  key: string,
  more: Pick<SearchPanelResponse, 'hotels' | 'offers'>,
): SearchPanelResponse {
  const offers = more.offers.filter((offer) => offer.hotelKey === key);
  if (offers.length === 0) return panel;
  const hotel = more.hotels.find((one) => one.key === key);
  const own = panel.offers.filter((offer) => offer.hotelKey === key);
  const ids = new Set(own.map((offer) => offer.id));
  const variants = new Set(own.map(variantKey));
  const added: PanelOffer[] = [];
  for (const offer of offers) {
    const variant = variantKey(offer);
    // Compared with the search's own variants only: two loaded ones that look alike (two tours of
    // one name, two programs) are both kept (stage 10, part 84, review).
    if (ids.has(offer.id) || variants.has(variant)) continue;
    ids.add(offer.id);
    added.push(offer);
  }
  return {
    ...panel,
    hotels: panel.hotels.map((one) => (one.key === key && hotel !== undefined ? hotel : one)),
    offers: [...panel.offers, ...added],
  };
}

/** The loads of every variant of a hotel at a time (stage 10, part 84): the others wait. */
export const HOTEL_LOADS_AT_ONCE = 2;

/**
 * The load of every variant of a hotel under its card (stage 10, part 84): `loading` — asked, or
 * waiting for its turn; `done` (`cut` — a supplier left pages of it unread); `failed` — its text.
 */
export interface HotelLoad {
  status: 'loading' | 'done' | 'failed';
  failed: string | null;
  cut: boolean;
}

/** Whether a supplier of a search left pages of the hotels named unread (stage 10, part 84). */
export const hasUnreadPages = (statuses: readonly SearchSupplierStatus[]): boolean =>
  statuses.some((status) => (status.pagesUnread ?? 0) > 0);
