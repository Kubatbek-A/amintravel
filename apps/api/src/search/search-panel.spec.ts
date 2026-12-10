import { SEARCH_PANEL_DESCRIPTION_MAX } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { CHARGES_RAW_KEY, type OfferCharges } from './offer-charges.js';
import {
  isHttps,
  offerHotelKey,
  panelChargesOf,
  panelChildBedOf,
  panelHotelsOf,
  panelOfferOf,
  refOfKey,
  shortDescription,
} from './search-panel.js';
import type { StoredOffer } from './search-store.js';

/*
 * The offers of a search as the «Поиск туров» page shows them (stage 10, part 45): one hotel of two
 * suppliers is one card, the flight and the required extras of each variant.
 */

const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';

const offer = (n: number, fields: Partial<StoredOffer> = {}): StoredOffer => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d00',
  rank: n,
  supplierId: KOMPAS,
  supplierCode: 'kompas',
  externalOfferId: `0x${n}`,
  request: {},
  hotelExternalId: '1002',
  hotelName: 'Kompas Four',
  resortExternalId: '50',
  resortName: 'Анталья',
  stars: 4,
  category: '****',
  room: 'Standard',
  meal: 'AI',
  checkIn: '2027-01-19',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1000,
  currency: 'USD',
  priceKgs: 87_500,
  fxRate: 87.5,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  hotelKey: `${KOMPAS}:1002`,
  createdAt: new Date('2026-12-01T05:00:00Z'),
  ...fields,
});

const CHARGES: OfferCharges = {
  status: 'found',
  complete: true,
  tour: 1000,
  currency: 'USD',
  total: 1200,
  required: [
    {
      name: 'NEW YEAR GALA DINNER',
      date: '2026-12-31',
      amount: 200,
      currency: 'USD',
      rooms: [200],
      dinner: true,
    },
  ],
  otherCurrency: [],
  optional: [
    { name: 'VIP', date: null, amount: 409, currency: 'USD', rooms: [409], dinner: false },
  ],
  dinner: 'required',
};

const NOTHING = { ratings: new Map(), info: new Map(), agency: new Map() };

describe('the hotels of a search as cards (stage 10, part 45)', () => {
  it('makes one card of a hotel of two suppliers, named as the hotel of its key', () => {
    // Crystal Bay sells Kompas Four cheaper, as «Crystal Four»: its twin at Kompas is the key.
    const offers = [
      offer(1, {
        supplierId: CRYSTAL,
        supplierCode: 'crystalbay',
        hotelExternalId: '2001',
        hotelName: 'Crystal Four',
        price: 900,
      }),
      offer(2),
      offer(3, { hotelExternalId: '1001', hotelName: 'Kompas Five', hotelKey: `${KOMPAS}:1001` }),
    ];

    const hotels = panelHotelsOf(offers, NOTHING);

    expect(hotels.map((hotel) => [hotel.key, hotel.name])).toEqual([
      [`${KOMPAS}:1002`, 'Kompas Four'],
      [`${KOMPAS}:1001`, 'Kompas Five'],
    ]);
    expect(offers.map(offerHotelKey)).toEqual([
      `${KOMPAS}:1002`,
      `${KOMPAS}:1002`,
      `${KOMPAS}:1001`,
    ]);
  });

  it('sends an address of a photo only that the contract reads, as the page reads it', () => {
    expect(isHttps('https://img.example/1.jpg')).toBe(true);
    expect(isHttps('https://%%/x')).toBe(false);
    expect(isHttps('http://img.example/1.jpg')).toBe(false);
    expect(isHttps('javascript:alert(1)')).toBe(false);
  });

  it('keeps an offer stored without a key its own hotel', () => {
    expect(offerHotelKey(offer(1, { hotelKey: null, hotelExternalId: '77' }))).toBe(`${KOMPAS}:77`);
  });

  it('gives a card only what is stored of the hotel: nothing in place of the rest', () => {
    const key = `${KOMPAS}:1002`;
    const [known] = panelHotelsOf([offer(1)], {
      ratings: new Map([[key, { score: 8.6, reviews: 412 }]]),
      info: new Map([[key, { description: 'У моря.', photos: ['https://img.example/1.jpg'] }]]),
      agency: new Map([[key, { mark: 'first', adultsOnlyFrom: null, beachLine: 1, note: '' }]]),
    });
    const [unknown] = panelHotelsOf([offer(1)], NOTHING);

    expect(known).toMatchObject({
      rating: 8.6,
      reviews: 412,
      photos: ['https://img.example/1.jpg'],
      description: 'У моря.',
      agency: { mark: 'first', note: null },
      beachLine: 1,
    });
    expect(unknown).toMatchObject({
      rating: null,
      reviews: null,
      photos: [],
      description: null,
      agency: null,
      beachLine: null,
    });
  });
});

describe('an offer as the page shows it (stage 10, part 45)', () => {
  it('tells a charter from a scheduled flight by the name of the tour, else by the supplier’s mark', () => {
    const of = (raw: Record<string, unknown>) => panelOfferOf(offer(1, { raw }), undefined);

    expect(of({ tour: 'VN: Фукуок из Бишкека (BLOCK)' })).toMatchObject({
      flightKind: 'charter',
      program: 'VN: Фукуок из Бишкека (BLOCK)',
    });
    expect(of({ tour: 'TR: Анталия (GDS)' }).flightKind).toBe('regular');
    expect(of({ regularFlight: true }).flightKind).toBe('regular');
    expect(of({}).flightKind).toBe('charter');
    expect(of({}).program).toBeNull();
  });

  it('classes the meal by the supplier’s group first', () => {
    expect(panelOfferOf(offer(1, { meal: 'RO' }), undefined).mealClass).toBe('room_only');
    expect(
      panelOfferOf(offer(1, { meal: 'Standard', raw: { mealGroup: 'BB' } }), undefined).mealClass,
    ).toBe('breakfast');
  });

  it('carries the total with the required extras known, not the optional ones', () => {
    const shown = panelOfferOf(offer(1, { raw: { [CHARGES_RAW_KEY]: CHARGES } }), undefined);

    expect(shown.charges).toEqual({
      status: 'found',
      complete: true,
      total: 1200,
      currency: 'USD',
      required: [
        { name: 'NEW YEAR GALA DINNER', date: '2026-12-31', amount: 200, currency: 'USD' },
      ],
      otherCurrency: [],
    });
    expect(panelOfferOf(offer(1), undefined).charges).toBeNull();
    expect(panelChargesOf(CHARGES)).toEqual(shown.charges);
  });
});

describe('the helpers of the page (stage 10, part 45)', () => {
  it('reads a supplier’s hotel of a key', () => {
    expect(refOfKey(`${KOMPAS}:10:2`)).toEqual({ supplierId: KOMPAS, hotelExternalId: '10:2' });
    expect(refOfKey('nothing')).toBeUndefined();
    expect(refOfKey(`${KOMPAS}:`)).toBeUndefined();
  });

  it('cuts a description at a word, whitespace made plain', () => {
    expect(shortDescription(null)).toBeNull();
    expect(shortDescription('  \n ')).toBeNull();
    expect(shortDescription('Отель\n\nу моря.')).toBe('Отель у моря.');
    const long = 'слово '.repeat(200);
    const cut = shortDescription(long)!;
    expect(cut.length).toBeLessThanOrEqual(SEARCH_PANEL_DESCRIPTION_MAX + 1);
    expect(cut).toMatch(/слово…$/u);
  });
});

describe('the placement and the beds of the children of a variant (stage 10, part 73)', () => {
  const family = (placement: string | undefined, childrenAges: number[]) =>
    panelOfferOf(
      offer(1, { childrenAges, raw: placement === undefined ? {} : { placement } }),
      undefined,
    );

  it('carries the placement as the supplier sent it', () => {
    expect(family('2+2(4-11,99)one exb', [5, 8]).placement).toBe('2+2(4-11,99)one exb');
    expect(family('  DBL ', []).placement).toBe('DBL');
    expect(family('', []).placement).toBeNull();
    expect(family(undefined, []).placement).toBeNull();
  });

  it('tells how the children sleep as the bot reads the placement', () => {
    expect(family('3+1(2-8,99)no exb', [5, 8]).childBed).toEqual({ bed: 'shared', children: 1 });
    expect(family('2+2(2-11,99)E-BED(2-11,99)NO E-BED', [5, 8]).childBed).toEqual({
      bed: 'shared',
      children: 1,
    });
    expect(family('2+2(2-5,99)(6-11,99) No EXB', [7, 9]).childBed).toEqual({
      bed: 'shared',
      children: 2,
    });
    expect(family('2+1(2-11,99)E-BED', [5]).childBed).toEqual({ bed: 'own', children: 1 });
    // Stage 10, part 75: two extra beds of the room for two children; none — both share.
    expect(family('2+2(4-11,99)two exb', [5, 8]).childBed).toEqual({ bed: 'own', children: 2 });
    expect(family('2+2(2-11,99) No EXB', [5, 8]).childBed).toEqual({
      bed: 'shared',
      children: 2,
    });
  });

  it('says nothing when the placement does not tell or no child needs a bed', () => {
    expect(family('2+2(2-11,99)(2-11,99)', [5, 8]).childBed).toBeNull();
    // Stage 10, part 75: the sample of the owner — one extra bed of the room for two children; how
    // the second sleeps the placement does not tell (part 73 read it «у детей свои места»).
    expect(family('2+2(4-11,99)one exb', [5, 8]).childBed).toBeNull();
    expect(family(undefined, [5]).childBed).toBeNull();
    expect(family('DBL', []).childBed).toBeNull();
    expect(family('2+1(0-1,99)', [1]).childBed).toBeNull();
  });

  it('reads the age of a bed of its own of the settings', () => {
    const party = { adults: 2, childrenAges: [5] };

    expect(panelChildBedOf('2+1(2-11,99)NO E-BED', party)).toEqual({ bed: 'shared', children: 1 });
    expect(panelChildBedOf('2+1(2-11,99)NO E-BED', party, 6)).toBeNull();
    expect(
      panelOfferOf(
        offer(1, { childrenAges: [5], raw: { placement: '2+1(2-11,99)NO E-BED' } }),
        undefined,
        6,
      ).childBed,
    ).toBeNull();
  });
});

describe('whether the party of a variant sleeps in it (stage 10, part 92)', () => {
  const fit = (placement: string | undefined, childrenAges: number[], room = 'Standard') =>
    panelOfferOf(
      offer(1, { room, childrenAges, raw: placement === undefined ? {} : { placement } }),
      undefined,
    ).partyFit;

  it('marks as the bot takes it: one child at most without a place of its own', () => {
    expect(fit('2+2(2-11,99)E-BED(2-11,99)NO E-BED', [5, 8])).toEqual({
      fit: 'fits',
      reason: 'один ребёнок спит с родителями, у остальных свои места',
    });
    expect(fit('2+2(2-11,99) No EXB', [5, 8])?.fit).toBe('not');
    expect(fit('2+1(2-11,99)NO E-BED', [5])?.fit).toBe('fits');
    expect(fit('DBL', [])?.fit).toBe('fits');
  });

  it('says the supplier does not tell; a family room holds the party', () => {
    expect(fit(undefined, [5, 8])).toEqual({
      fit: 'unknown',
      reason: 'размещение детей не указано',
    });
    expect(fit(undefined, [5, 8], 'Family Room')?.fit).toBe('fits');
  });
});
