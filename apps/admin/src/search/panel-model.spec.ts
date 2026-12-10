import type {
  PanelCharges,
  PanelHotel,
  PanelOffer,
  SearchPanelResponse,
  SearchSupplierStatus,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  byResort,
  byRoom,
  CARD_CHARGES_MAX,
  chargesToAsk,
  fitsFilters,
  hasUnreadPages,
  hotelCards,
  NO_FILTERS,
  partyHiddenCount,
  shownPrice,
  supplierSummary,
  variantKey,
  withHotelOffers,
} from './panel-model.js';

/*
 * What the «Поиск туров» page makes of a search (stage 10, part 45): one card of a hotel of two
 * suppliers, the summary of the suppliers, the filters without a new search, the total with a
 * required extra.
 */

const id = (n: number) => `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`;

const offer = (n: number, fields: Partial<PanelOffer> = {}): PanelOffer => ({
  id: id(n),
  supplier: 'kompas',
  hotel: 'Ttc Lotus',
  resort: 'Фукуок',
  stars: 4,
  category: '4*',
  room: 'Superior',
  meal: 'BB',
  checkIn: '2027-01-19',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 2000,
  currency: 'USD',
  priceKgs: 175_000,
  kgsRate: 87.5,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
  hotelKey: 'k:lotus',
  flightKind: 'charter',
  program: 'VN: Фукуок из Бишкека (BLOCK)',
  flight: null,
  mealClass: 'breakfast',
  charges: null,
  placement: null,
  childBed: null,
  ...fields,
});

const hotel = (key: string, fields: Partial<PanelHotel> = {}): PanelHotel => ({
  key,
  name: key,
  stars: 4,
  category: '4*',
  resort: 'Фукуок',
  rating: null,
  reviews: null,
  photos: [],
  description: null,
  agency: null,
  beachLine: null,
  ...fields,
});

const status = (
  supplier: string,
  fields: Partial<SearchSupplierStatus> = {},
): SearchSupplierStatus => ({
  supplier,
  name: supplier === 'kompas' ? 'Kompas' : 'Crystal Bay',
  outcome: 'ok',
  requests: 2,
  offers: 0,
  narrowed: false,
  error: null,
  busy: false,
  skipReason: null,
  ...fields,
});

/** Ttc Lotus at both suppliers, Kompas cheaper; Sea Star at Crystal Bay only, room only. */
const PANEL: SearchPanelResponse = {
  searchId: id(99),
  query: {
    departure: 'Бишкек',
    country: 'Вьетнам',
    resorts: [],
    checkIn: { from: '2027-01-19', to: '2027-01-19' },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  },
  partial: false,
  searchedAt: '2026-12-01T05:00:00.000Z',
  suppliers: [status('kompas'), status('crystalbay')],
  hotels: [
    hotel('k:lotus', { name: 'Ttc Lotus', rating: 8.4 }),
    hotel('c:star', { name: 'Sea Star', stars: 3, resort: 'Дуонг Донг' }),
  ],
  offers: [
    offer(1, { price: 1909, priceKgs: 167_038 }),
    offer(2, { supplier: 'crystalbay', price: 2100, priceKgs: 183_750, room: 'Deluxe' }),
    offer(3, { price: 2200, priceKgs: 192_500, flightKind: 'regular' }),
    offer(4, {
      supplier: 'crystalbay',
      hotel: 'Sea Star',
      hotelKey: 'c:star',
      stars: 3,
      resort: 'Дуонг Донг',
      price: 1500,
      priceKgs: 131_250,
      meal: 'RO',
      mealClass: 'room_only',
    }),
  ],
  truncated: false,
};

describe('the hotels as cards (stage 10, part 45)', () => {
  it('makes one card of a hotel of two suppliers, with the variants of both, «от» the best', () => {
    const cards = hotelCards(PANEL, NO_FILTERS, 'price');

    expect(cards.map((card) => card.hotel.name)).toEqual(['Sea Star', 'Ttc Lotus']);
    const lotus = cards[1]!;
    expect(lotus.variants.map((one) => [one.supplier, one.price])).toEqual([
      ['kompas', 1909],
      ['crystalbay', 2100],
      ['kompas', 2200],
    ]);
    expect(lotus.bestPrice).toMatchObject({ amount: 1909, kgs: 167_038 });
    expect(lotus.suppliers).toEqual(['kompas', 'crystalbay']);
  });

  it('drops the variants of a supplier unticked, and a card left with none', () => {
    const cards = hotelCards(PANEL, { ...NO_FILTERS, hiddenSuppliers: ['crystalbay'] }, 'price');

    expect(cards.map((card) => card.hotel.name)).toEqual(['Ttc Lotus']);
    expect(cards[0]!.variants.map((one) => one.supplier)).toEqual(['kompas', 'kompas']);
  });

  it('lets no room only through «BB и лучше»', () => {
    const cards = hotelCards(PANEL, { ...NO_FILTERS, mealFrom: 'breakfast' }, 'price');

    expect(cards.flatMap((card) => card.variants.map((one) => one.meal))).not.toContain('RO');
    expect(cards.map((card) => card.hotel.name)).toEqual(['Ttc Lotus']);
  });

  it('filters charters, places, stars, the agency’s hotels and the rating without a new search', () => {
    const names = (filters: Partial<typeof NO_FILTERS>) =>
      hotelCards(PANEL, { ...NO_FILTERS, ...filters }, 'price').flatMap((card) =>
        card.variants.map((one) => one.id),
      );
    expect(names({ charterOnly: true })).not.toContain(id(3));
    expect(
      hotelCards(
        {
          ...PANEL,
          offers: [offer(1, { flightThere: 'request' }), offer(2, { hotelAvailability: 'no' })],
        },
        { ...NO_FILTERS, placesOnly: true },
        'price',
      ),
    ).toEqual([]);
    expect(names({ stars: [3] })).toEqual([id(4)]);
    expect(names({ ratingFrom: 8 })).toEqual([id(1), id(2), id(3)]);
    expect(names({ ratingFrom: 9 })).toEqual([]);
    expect(names({ agencyOnly: true })).toEqual([]);
  });

  it('puts the best rated or the most stars first, by price among equals', () => {
    expect(hotelCards(PANEL, NO_FILTERS, 'rating').map((card) => card.hotel.name)).toEqual([
      'Ttc Lotus',
      'Sea Star',
    ]);
    expect(hotelCards(PANEL, NO_FILTERS, 'stars').map((card) => card.hotel.name)).toEqual([
      'Ttc Lotus',
      'Sea Star',
    ]);
  });

  it('groups the cards by resort and the variants of a hotel by room', () => {
    const cards = hotelCards(PANEL, NO_FILTERS, 'price');

    expect(byResort(cards).map((group) => [group.resort, group.cards.length])).toEqual([
      ['Дуонг Донг', 1],
      ['Фукуок', 1],
    ]);
    expect(byRoom(cards[1]!.variants).map((group) => [group.room, group.variants.length])).toEqual([
      ['Superior', 2],
      ['Deluxe', 1],
    ]);
  });
});

describe('the total with the required extras (stage 10, part 41 on the page)', () => {
  const dinner: PanelCharges = {
    status: 'found',
    complete: true,
    total: 2109,
    currency: 'USD',
    required: [{ name: 'GALA DINNER', date: '2026-12-31', amount: 200, currency: 'USD' }],
    otherCurrency: [],
  };

  it('shows the tour and its required extra as one price, the extra told apart', () => {
    expect(shownPrice(offer(1, { price: 1909, charges: dinner }))).toEqual({
      amount: 2109,
      currency: 'USD',
      kgs: Math.round(2109 * 87.5),
      extra: 200,
      otherCurrency: [],
      required: dinner.required,
      status: 'found',
    });
    expect(shownPrice(offer(1, { price: 1909 }))).toMatchObject({
      amount: 1909,
      extra: null,
      status: null,
    });
  });

  it('takes the extras the page asked over none stored, and orders the variants by the total', () => {
    const asked = new Map([[id(1), dinner]]);
    // 1909 + 200 = 2109: dearer than Crystal Bay's 2100 now.
    const lotus = hotelCards(PANEL, NO_FILTERS, 'price', asked).find(
      (card) => card.hotel.key === 'k:lotus',
    )!;

    expect(lotus.variants.map((one) => one.id)).toEqual([id(2), id(1), id(3)]);
    expect(lotus.bestPrice.amount).toBe(2100);
  });

  it('asks the extras of the best of each card and of the cards opened, once', () => {
    const cards = hotelCards(PANEL, NO_FILTERS, 'price');

    expect(chargesToAsk(cards, new Set(), new Set(), 20)).toEqual([id(4), id(1)]);
    expect(chargesToAsk(cards, new Set(['k:lotus']), new Set([id(2)]), 20)).toEqual([
      id(1),
      id(3),
      id(4),
    ]);
    expect(chargesToAsk(cards, new Set(), new Set(), 1)).toEqual([id(4)]);
  });

  it('asks the extras of the cheapest 20 variants of a card opened, not all of 30 (part 84)', () => {
    const many = {
      ...PANEL,
      offers: Array.from({ length: 30 }, (_, at) => offer(at + 1, { price: 1000 + at * 10 })),
    };
    const cards = hotelCards(many, NO_FILTERS, 'price');

    const wanted = chargesToAsk(cards, new Set(['k:lotus']), new Set(), 100);

    expect(wanted).toHaveLength(CARD_CHARGES_MAX);
    expect(wanted).toEqual(Array.from({ length: 20 }, (_, at) => id(at + 1)));
    // The offers a manager opened or marked are asked whatever their place.
    expect(chargesToAsk(cards, new Set(), new Set(), 100, [many.offers[25]!]).slice(0, 1)).toEqual([
      id(26),
    ]);
  });
});

describe('the summary of the suppliers (stage 10, part 45)', () => {
  it('gives each supplier its best price and offers; «туров нет» and «не ответил» apart', () => {
    const summary = supplierSummary(
      {
        ...PANEL,
        suppliers: [
          status('kompas', { outcome: 'partial', error: 'timeout' }),
          status('crystalbay', { outcome: 'failed', error: 'unavailable' }),
          status('voyager', { name: 'Voyager', outcome: 'not_searched', skipReason: 'no_route' }),
        ],
        offers: PANEL.offers.filter((one) => one.supplier === 'kompas'),
      },
      NO_FILTERS,
    );

    expect(
      summary.map((one) => [one.status.supplier, one.column, one.offers, one.partial]),
    ).toEqual([
      ['kompas', 'found', 2, true],
      ['crystalbay', 'failed', 0, false],
      ['voyager', 'none', 0, false],
    ]);
    expect(summary[0]!.best?.price.amount).toBe(1909);
  });

  it('tells a supplier that answered not in full with nothing, or was stopped by the cap, «не ответил»', () => {
    const summary = supplierSummary(
      {
        ...PANEL,
        suppliers: [
          status('kompas', { outcome: 'partial', error: 'timeout' }),
          status('crystalbay', { outcome: 'not_searched', skipReason: 'request_cap' }),
          status('voyager', { name: 'Voyager', outcome: 'not_searched', skipReason: 'meals' }),
        ],
        offers: [],
      },
      NO_FILTERS,
    );

    expect(summary.map((one) => [one.status.supplier, one.column])).toEqual([
      ['kompas', 'failed'],
      ['crystalbay', 'failed'],
      ['voyager', 'none'],
    ]);
  });

  it('counts a supplier unticked all the same: its tick is in the summary', () => {
    const summary = supplierSummary(PANEL, { ...NO_FILTERS, hiddenSuppliers: ['crystalbay'] });

    expect(summary.map((one) => [one.status.supplier, one.offers])).toEqual([
      ['kompas', 2],
      ['crystalbay', 2],
    ]);
  });

  it('tells a supplier that answered with nothing «туров нет»', () => {
    const [kompas] = supplierSummary({ ...PANEL, offers: [] }, NO_FILTERS);

    expect(kompas).toMatchObject({ column: 'none', offers: 0, best: null });
  });
});

describe('every variant of one hotel under its card (stage 10, parts 45 and 84)', () => {
  it('adds the variants loaded to those of the search, the same tour of the search kept once', () => {
    const more = {
      hotels: [hotel('k:lotus', { name: 'Ttc Lotus', rating: 9.1 })],
      offers: [
        // The search's own offer again, and its variant under another id (any letter case).
        offer(1, { price: 1909, priceKgs: 167_038 }),
        offer(7, { price: 1950, room: ' SUPERIOR ', meal: 'bb' }),
        offer(8, { price: 2350, room: 'Family Suite' }),
        offer(9, { price: 1800, hotelKey: 'other' }),
      ],
    };

    const merged = withHotelOffers(PANEL, 'k:lotus', more);

    expect(merged.offers.map((one) => one.id)).toEqual([id(1), id(2), id(3), id(4), id(8)]);
    expect(merged.hotels.find((one) => one.key === 'k:lotus')?.rating).toBe(9.1);
    expect(withHotelOffers(PANEL, 'k:lotus', { hotels: [], offers: [] })).toBe(PANEL);
  });

  it('keeps the loaded variants that look alike: two tours of one name are two offers', () => {
    const more = {
      hotels: [hotel('k:lotus')],
      offers: [
        offer(7, { price: 2100, room: 'Villa', program: 'Same tour' }),
        offer(8, { price: 2200, room: 'Villa', program: 'Same tour' }),
      ],
    };

    const merged = withHotelOffers(PANEL, 'k:lotus', more);

    expect(merged.offers.map((one) => one.id)).toEqual([
      ...PANEL.offers.map((o) => o.id),
      id(7),
      id(8),
    ]);
  });

  it('tells a variant by its supplier, flight, room, meal, placement, date, nights and party', () => {
    const base = offer(1);

    expect(variantKey(offer(2, { room: 'superior ', meal: ' bb' }))).toBe(variantKey(base));
    for (const other of [
      offer(2, { supplier: 'crystalbay' }),
      offer(2, { program: 'VN: Фукуок из Бишкека (GDS)' }),
      offer(2, { room: 'Deluxe' }),
      offer(2, { meal: 'HB' }),
      offer(2, { placement: '2ADL+EXB' }),
      offer(2, { checkIn: '2027-01-20' }),
      offer(2, { nights: 8 }),
      offer(2, { childrenAges: [5] }),
    ]) {
      expect(variantKey(other)).not.toBe(variantKey(base));
    }
  });

  it('tells a supplier that left pages of the hotels named unread', () => {
    expect(hasUnreadPages(PANEL.suppliers)).toBe(false);
    expect(hasUnreadPages([status('kompas', { pagesUnread: 0 })])).toBe(false);
    expect(hasUnreadPages([status('kompas'), status('crystalbay', { pagesUnread: 2 })])).toBe(true);
  });
});

describe('the variants the party sleeps in (stage 10, part 92)', () => {
  const fit = (value: 'fits' | 'not' | 'unknown') =>
    offer(1, { partyFit: { fit: value, reason: 'дети без отдельной кровати' } });

  it('hides those the party does not sleep in by default, keeps those not known', () => {
    expect(NO_FILTERS.partyOnly).toBe(true);
    expect(fitsFilters(fit('fits'), undefined, NO_FILTERS)).toBe(true);
    expect(fitsFilters(fit('unknown'), undefined, NO_FILTERS)).toBe(true);
    expect(fitsFilters(fit('not'), undefined, NO_FILTERS)).toBe(false);
    // A server before part 92 marks none: all shown.
    expect(fitsFilters(offer(2), undefined, NO_FILTERS)).toBe(true);
  });

  it('counts the variants the filter hides, none with it off', () => {
    expect(partyHiddenCount([fit('not'), fit('fits'), fit('unknown')], NO_FILTERS)).toBe(1);
    expect(partyHiddenCount([fit('not')], { ...NO_FILTERS, partyOnly: false })).toBe(0);
  });

  it('shows them all with the filter off', () => {
    expect(fitsFilters(fit('not'), undefined, { ...NO_FILTERS, partyOnly: false })).toBe(true);
  });
});
