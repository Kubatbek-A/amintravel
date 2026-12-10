import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SupplierError } from '../supplier-error.js';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
import { readPrices } from './samo-adapter.js';
import {
  availabilityOf,
  findRechecked,
  flightAvailabilityOf,
  flightClassOf,
  hotelAvailabilityOf,
  PricesAnswerSchema,
  PricesPageSchema,
  rawText,
  recheckParams,
  SAMO_ALL_VARIANTS_GROUPING,
  SAMO_HOTEL_DATES_GROUPING,
  SAMO_DATES_GROUPING,
  SAMO_SEARCH_GROUPING,
  SAMO_TOUR_GROUPING,
  type SamoOfferRequest,
  type SamoPriceContext,
  searchParams,
} from './samo-prices.js';

/** The derived answers of the fake SAMO server (`apps/api/test/fixtures/samo`, see its README). */
const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo');
const fixtureText = readFileSync(path.join(FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8');
const fixture = JSON.parse(fixtureText) as { SearchTour_PRICES: { prices: object[] } };
/** The one price of the documentation's example, as the fixture carries it. */
const PRICE = fixture.SearchTour_PRICES.prices[0] as Record<string, unknown>;
/** The live answer of Kompas: page 1 of a search, three prices of a hundred (`kompas/`). */
const live = JSON.parse(
  readFileSync(path.join(FIXTURES_DIR, 'kompas', 'SearchTour_PRICES.json'), 'utf8'),
) as { SearchTour_PRICES: { prices: Record<string, unknown>[] } };
const LIVE_PRICE = live.SearchTour_PRICES.prices[0]!;

const CONTEXT: SamoPriceContext = {
  departureId: '2',
  countryId: '6',
  adults: 1,
  childrenAges: [],
  currencyId: '1',
};

const QUERY: SupplierSearchQuery = {
  departureId: '2',
  countryId: '6',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
};

const offersOf = (prices: unknown[], context = CONTEXT) => readPrices(prices, context).items;
const one = (fields: Record<string, unknown> = {}): SupplierOffer =>
  offersOf([{ ...PRICE, ...fields }])[0]!;

describe('a SAMO price as an offer', () => {
  it('reads the example of the documentation', () => {
    const answer = PricesAnswerSchema.parse(fixture.SearchTour_PRICES);

    expect(readPrices(answer, CONTEXT)).toEqual({
      items: [
        {
          externalId:
            '0x0100167AA20000000200000006A2D3000000000003000000000000000D00004093000000040000000500000073000000000000000000000001',
          hotelExternalId: '16531',
          hotelName: 'Adora Golf Resort',
          resortExternalId: '5',
          resortName: 'Antalya',
          category: '*****',
          room: 'STD ROOM',
          meal: 'UAI',
          checkIn: '2014-02-15',
          nights: 13,
          price: 601,
          currency: 'USD',
          // `YYFR`: a quarter of the stay on request.
          hotelAvailability: 'request',
          flightThere: 'yes',
          flightBack: 'yes',
          // `<momentConfirm></momentConfirm>`: an empty flag is "no".
          instantConfirmation: false,
          stopSale: false,
          request: {
            departureId: '2',
            countryId: '6',
            hotelId: '16531',
            checkIn: '2014-02-15',
            nights: 13,
            adults: 1,
            childrenAges: [],
            currencyId: '1',
            roomKey: '4',
            mealKey: '115',
            placementKey: '5',
            tourKey: '3',
            programTypeKey: '1',
          },
          details: {
            tour: 'Antalya for online',
            programType: 'Стандарт',
            placement: 'SNGL',
            checkOut: '2014-02-28',
            hotelAvailability: 'YYFR',
            // `<bron>1</bron>`: kept, not acted on.
            bookable: true,
            // `"freightExternal": "N"` (stage 10, part 31).
            regularFlight: false,
            // `hotelUrl` of the example is `http://192.168.0.38/…`: not a link that is kept.
            hotelAttributes: ['Рекомендуем', 'Семейный', 'Молодежный', 'Активный'],
            roomNote: 'Прекрасный двухместный номер',
            receivingParty: 'Travel Profi',
            // `listTime` of the example (stage 9, part 3).
            departureTimes: ['18:00', '22:30'],
            // The check-in a day after the flight, and the id of the currency (stage 9, part 5).
            hotelCheckIn: '2014-02-16',
            currencyId: '2',
            // The stop flags and the instant confirmation as they came (stage 10, part 83).
            supplierFlags: 'stopSale="" stopSpog="" momentConfirm=""',
          },
          // What the price said of its sale, as it came (stage 10, part 83).
          rowFacts: {
            stopSale: '""',
            stopSpog: '""',
            hotelAvailability: '"YYFR"',
            momentConfirm: '""',
            bron: '"1"',
            spo: '""',
            packetType: '"0"',
            external: '"0"',
            color: '"white"',
            best: '"0"',
            'freights.econom.in': '"Y"',
            'freights.econom.out': '"Y"',
          },
        },
      ],
      skipped: 0,
      problems: [],
    });
  });

  it('reads a live price of Kompas', () => {
    const context: SamoPriceContext = {
      departureId: '912',
      countryId: '23',
      adults: 2,
      childrenAges: [],
      currencyId: '2',
    };

    const listing = readPrices(PricesAnswerSchema.parse(live.SearchTour_PRICES), context);

    expect(listing).toMatchObject({ skipped: 0, problems: [] });
    expect(listing.items).toHaveLength(3);
    // The id is 270 characters, all of it kept.
    expect(listing.items[0]!.externalId).toHaveLength(270);
    expect(listing.items[0]).toEqual({
      externalId: LIVE_PRICE['id'],
      hotelExternalId: '33820',
      hotelName: 'Red Castle Hotel*',
      resortExternalId: '121',
      resortName: 'Sharjah',
      category: '4*',
      room: 'DELUXE SUITE',
      meal: 'ROOM ONLY',
      checkIn: '2026-10-16',
      nights: 7,
      price: 1524.2,
      currency: 'USD',
      // `RRRR`: every quarter on request.
      hotelAvailability: 'request',
      flightThere: 'yes',
      flightBack: 'yes',
      // `"momentConfirm": ""`.
      instantConfirmation: false,
      stopSale: false,
      request: {
        departureId: '912',
        countryId: '23',
        hotelId: '33820',
        checkIn: '2026-10-16',
        nights: 7,
        adults: 2,
        childrenAges: [],
        currencyId: '2',
        roomKey: '83',
        mealKey: '8',
        placementKey: '4962',
        tourKey: '1288',
        programTypeKey: '1',
      },
      details: {
        tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
        programType: 'Стандарт',
        placement: '2ADL',
        checkOut: '2026-10-23',
        hotelAvailability: 'RRRR',
        specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
        // `"bron": true`.
        bookable: true,
        // `"freightExternal": "Y"`: the tour «(GDS: Flydubai)» (stage 10, part 31).
        regularFlight: true,
        hotelNights: 7,
        hotelUrl:
          'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
        hotelAttributes: ['Family', '2-я береговая линия'],
        // `"spoEarlyBooking": 0`, empty notes and `"externalCancelDate": null` are not kept.
        specialOfferUntil: '2027-03-31',
        receivingParty: 'TOUROPERATOR KOMPAS TOO',
        currencyId: '2',
        // The meal group of the price (stage 10, part 4).
        mealGroup: 'ROOM ONLY',
        // The stop flags and the instant confirmation as they came (stage 10, part 83).
        supplierFlags: 'stopSale="" stopSpog="" momentConfirm=""',
      },
      rowFacts: {
        stopSale: '""',
        stopSpog: '""',
        hotelAvailability: '"RRRR"',
        momentConfirm: '""',
        bron: 'true',
        spo: '"DXB_BSZ_578-FZ-G+ GDS"',
        packetType: '0',
        external: '0',
        color: '"white"',
        best: '0',
        'freights.econom.in': '"Y"',
        'freights.econom.out': '"Y"',
      },
    });
  });

  // Stage 10, part 83 (the owner, 2026-12-10: the green rows of Kompas not in «Поиск туров»).
  describe('what a row said, for the report of the rows of a search (stage 10, part 83)', () => {
    it('keeps the values the sale is decided by as they came, and the flags in the details', () => {
      const offer = one({ momentConfirm: '1', external: 0, externalInfo: { 7: { external: 1 } } });

      expect(offer.rowFacts).toMatchObject({
        stopSale: '""',
        stopSpog: '""',
        momentConfirm: '"1"',
        external: '0',
        externalInfo: '{"7":{"external":1}}',
      });
      expect(offer.details).toMatchObject({
        supplierFlags: 'stopSale="" stopSpog="" momentConfirm="1"',
      });
      expect(offer).not.toHaveProperty('stopBy');
      // A flag the price does not have is not said.
      const without = offersOf([
        Object.fromEntries(Object.entries(PRICE).filter(([name]) => name !== 'stopSpog')),
      ])[0]!;
      expect(without.rowFacts).not.toHaveProperty('stopSpog');
      expect(without.details).toMatchObject({ supplierFlags: 'stopSale="" momentConfirm=""' });
    });

    it('cuts a long value', () => {
      const facts = one({ externalInfo: 'x'.repeat(500) }).rowFacts!;
      expect(facts['externalInfo']).toHaveLength(200);
      expect(facts['externalInfo']!.endsWith('…')).toBe(true);
    });

    it('tells which flag stopped a price: stopSale, stopSpog, or one of an unexpected form', () => {
      expect(one({ stopSale: '1' })).toMatchObject({ stopSale: true, stopBy: 'stop_sale' });
      expect(one({ stopSpog: '1' })).toMatchObject({ stopSale: true, stopBy: 'stop_spog' });
      expect(one({ stopSale: true, stopSpog: 1 })).toMatchObject({ stopBy: 'stop_sale' });
      const odd = one({ stopSpog: 'Y' });
      expect(odd).toMatchObject({ stopSale: true, stopBy: 'stop_flag' });
      expect(odd.rowFacts).toMatchObject({ stopSale: '""', stopSpog: '"Y"' });
      // A proper stopSpog with an odd stopSale: the special offer is stopped.
      expect(one({ stopSale: 'Y', stopSpog: '1' })).toMatchObject({ stopBy: 'stop_spog' });
      expect(one({ stopSale: '0', stopSpog: '' })).not.toHaveProperty('stopBy');
    });

    it('keeps a row left out: the first field it failed on, what of it could be read, its flags', () => {
      const listing = readPrices(
        [PRICE, { ...PRICE, hotel: '  ', hotelAvailability: 'NNNN' }],
        CONTEXT,
      );

      expect(listing).toMatchObject({ skipped: 1, problems: ['[1].hotel'] });
      expect(listing.items).toHaveLength(1);
      expect(listing.unread).toEqual([
        {
          field: 'hotel',
          text: {
            category: '*****',
            resort: 'Antalya',
            room: 'STD ROOM',
            meal: 'UAI',
            checkIn: '20140215',
            nights: '13',
            price: '601',
            currency: 'USD',
            tour: 'Antalya for online',
          },
          facts: expect.objectContaining({ hotelAvailability: '"NNNN"', stopSpog: '""' }) as object,
        },
      ]);
      // A row that is not an object: the row itself.
      expect(readPrices([PRICE, 'row'], CONTEXT).unread).toEqual([
        { field: '', text: {}, facts: {} },
      ]);
      // Nothing left out: no list of them.
      expect(readPrices([PRICE], CONTEXT)).not.toHaveProperty('unread');
    });

    it('says an answer has dynamic tours when its searchKey is not empty', () => {
      expect(PricesPageSchema.parse({ prices: [], searchKey: 'CAT_1$42#dynamic_7' })).toEqual({
        prices: [],
        dynamic: true,
      });
      expect(PricesPageSchema.parse({ prices: [], searchKey: 42 })).toMatchObject({
        dynamic: true,
      });
      // Kompas: `""` always (reference, section 7, questions 7 and 16).
      expect(PricesPageSchema.parse(live.SearchTour_PRICES)).not.toHaveProperty('dynamic');
      expect(PricesPageSchema.parse({ prices: [], searchKey: '  ' })).toEqual({ prices: [] });
      expect(PricesPageSchema.parse({ prices: [], searchKey: { key: 1 } })).toEqual({
        prices: [],
      });
    });
  });

  it('keeps the meal group of the price: the class of its meal, whatever the hotel calls it (stage 10, part 4)', () => {
    expect(one({ meal: 'GLORIA AI', mealGroup: 'AI' }).details).toMatchObject({
      mealGroup: 'AI',
    });
    expect(one({ mealGroup: ' ' }).details).not.toHaveProperty('mealGroup');
    expect(one().details).not.toHaveProperty('mealGroup');
    // Crystal Bay gives it in every price too (its live price of Phu Quoc).
    const crystal = JSON.parse(
      readFileSync(
        path.join(FIXTURES_DIR, 'details', 'crystalbay.bishkek-phuquoc.price.json'),
        'utf8',
      ),
    ) as { price: Record<string, unknown> };
    expect(one(crystal.price).details).toMatchObject({ mealGroup: 'BB' });
  });

  it('keeps the notes, the special offer, the cancellation and the flights when the supplier gives them', () => {
    const offer = one({
      hnights: '6',
      tourUrl: 'https://kompastour.com/tours/1288',
      roomNote: '  Вид на море  ',
      mealNote: 'Завтрак шведский стол',
      spoNote: 'Только для новых бронирований',
      note: 'Трансфер включён',
      spoEarlyBooking: 1,
      spoDateEnd: '20270331',
      externalCancelDate: '20261101',
      externalCancelPenalty: '150.5',
      externalCancelPenaltyCurr: 'USD',
      flightData: 'FZ 1660 FRU-DXB 05:40',
    });

    expect(offer.details).toMatchObject({
      hotelNights: 6,
      tourUrl: 'https://kompastour.com/tours/1288',
      roomNote: 'Вид на море',
      mealNote: 'Завтрак шведский стол',
      specialOfferNote: 'Только для новых бронирований',
      note: 'Трансфер включён',
      earlyBooking: true,
      specialOfferUntil: '2027-03-31',
      cancelBefore: '2026-11-01',
      cancelPenalty: 150.5,
      cancelPenaltyCurrency: 'USD',
      flight: 'FZ 1660 FRU-DXB 05:40',
    });
  });

  it('keeps the times of the flights there and the kind of the package (stage 9, part 3)', () => {
    const whole = one({ listTime: '01:40, 22:30', packetType: '0' }).details;
    expect(whole).toMatchObject({ departureTimes: ['01:40', '22:30'] });
    // The whole package, as every live price: nothing to say.
    expect(whole).not.toHaveProperty('packetType');
    expect(one({ listTime: '1:40;05:05 ', packetType: 2 }).details).toMatchObject({
      departureTimes: ['01:40', '05:05'],
      packetType: 2,
    });
    // Garbled or absent: nothing kept, and the price is still read.
    for (const garbled of [
      { listTime: '' },
      { listTime: 'утром' },
      { listTime: '25:99' },
      { listTime: ['01:40'] },
      { packetType: 'full' },
      { packetType: 7 },
    ]) {
      const details = one({ listTime: '', ...garbled }).details;
      expect(details).not.toHaveProperty('departureTimes');
      expect(details).not.toHaveProperty('packetType');
    }
    const many = one({ listTime: '01:00, 02:00, 03:00, 04:00, 05:00, 06:00' }).details;
    expect(many['departureTimes']).toEqual(['01:00', '02:00', '03:00', '04:00']);
  });

  it('keeps whether the flight is a scheduled one, when the supplier says Y or N (stage 10, part 31)', () => {
    expect(one({ freightExternal: 'Y' }).details).toMatchObject({ regularFlight: true });
    expect(one({ freightExternal: ' n ' }).details).toMatchObject({ regularFlight: false });
    for (const unsaid of ['', 'X', 1, null, undefined]) {
      expect(one({ freightExternal: unsaid }).details).not.toHaveProperty('regularFlight');
    }
  });

  it('keeps a link to the supplier only when it is https, and nothing of a field of another form', () => {
    for (const url of [
      'javascript:alert(1)',
      'http://192.168.0.38/tour/hotels',
      'ftp://kompastour.com/a',
      'kompastour.com/hotel',
      `https://kompastour.com/${'a'.repeat(500)}`,
      42,
    ]) {
      expect(one({ hotelUrl: url, tourUrl: url }).details).not.toHaveProperty('hotelUrl');
      expect(one({ hotelUrl: url, tourUrl: url }).details).not.toHaveProperty('tourUrl');
    }
    const offer = one({
      hnights: 'seven',
      attributes: 'Family',
      spoEarlyBooking: 'maybe',
      spoDateEnd: '2027-03-31',
      externalCancelDate: '01.11.2026',
      externalCancelPenalty: 'free',
      flightData: { in: 'FZ 1660' },
      partnerIncoming: '',
    });
    for (const key of [
      'hotelNights',
      'hotelAttributes',
      'earlyBooking',
      'specialOfferUntil',
      'cancelBefore',
      'cancelPenalty',
      'flight',
      'receivingParty',
    ]) {
      expect(offer.details).not.toHaveProperty(key);
    }
  });

  it('keeps each feature of a hotel once, by its name, at most twenty, and cuts a long note', () => {
    const features = [
      { id: 1, name: ' Family ' },
      { id: 2, name: 'Family' },
      { id: 3, name: '' },
      { id: 4 },
      'Wi-Fi',
      ...Array.from({ length: 30 }, (_, index) => ({ id: 10 + index, name: `Feature ${index}` })),
    ];

    const offer = one({ attributes: features, note: 'н'.repeat(1_500) });

    const kept = offer.details['hotelAttributes'] as string[];
    expect(kept).toHaveLength(20);
    expect(kept.slice(0, 2)).toEqual(['Family', 'Feature 0']);
    expect(offer.details['note']).toBe('н'.repeat(1_000));
  });

  it('keeps an id of up to 1 000 characters', () => {
    const id = `0x${'A'.repeat(998)}`;

    expect(one({ id }).externalId).toBe(id);
  });

  it('reads numbers and flags in every form SAMO sends them', () => {
    expect(
      one({ nights: 7, price: 2753.72, hotelKey: 16531, momentConfirm: true, stopSale: false }),
    ).toMatchObject({
      nights: 7,
      price: 2753.72,
      hotelExternalId: '16531',
      instantConfirmation: true,
    });
    expect(one({ momentConfirm: '1', stopSale: '1' })).toMatchObject({
      instantConfirmation: true,
      stopSale: true,
    });
    expect(one({ stopSpog: 1 }).stopSale).toBe(true);
  });

  it('reads a stop flag of an unexpected form as stopped, and an absent one as not', () => {
    expect(one({ stopSale: 'maybe' }).stopSale).toBe(true);
    expect(one({ stopSpog: '2' }).stopSale).toBe(true);
    expect(one({ stopSale: null, stopSpog: undefined }).stopSale).toBe(false);
  });

  it('leaves out what it keeps but does not need when it is missing or malformed', () => {
    const offer = one({
      star: '',
      room: null,
      roomKey: 'four',
      momentConfirm: 'maybe',
      checkOut: '2014-02',
      freights: 'none',
      hotelAvailability: undefined,
    });

    expect(offer.category).toBeUndefined();
    expect(offer.room).toBe('');
    expect(offer.request).not.toHaveProperty('roomKey');
    expect(offer).not.toHaveProperty('instantConfirmation');
    expect(offer.details).not.toHaveProperty('checkOut');
    expect(offer).toMatchObject({
      flightThere: 'unknown',
      flightBack: 'unknown',
      hotelAvailability: 'unknown',
    });
  });

  it.each([
    ['an object with its prices', { prices: [PRICE] }, 1],
    ['a plain list of prices', [PRICE], 1],
    ['an object with an empty list', { prices: [] }, 0],
    ['an object whose list is an empty element', { prices: '' }, 0],
    ['an object without prices', { part: true }, 0],
  ])('takes the answer as %s', (_form, value, count) => {
    expect(PricesAnswerSchema.parse(value)).toHaveLength(count);
  });

  it.each([
    [
      'an object with its pager',
      { prices: [PRICE], pager: { current: 1, total: 6 } },
      { current: 1, total: 6 },
    ],
    [
      'the pager of an error',
      { prices: [], pager: { current: '1', total: '0' } },
      { current: 1, total: 0 },
    ],
    ['an absurd page count', { prices: [PRICE], pager: { current: 1, total: 1e12 } }, undefined],
    ['a malformed pager', { prices: [PRICE], pager: { current: 'one' } }, undefined],
    ['an object without a pager', { prices: [PRICE] }, undefined],
    ['a plain list of prices', [PRICE], undefined],
  ])('reads the pages of %s', (_form, value, pages) => {
    expect(PricesPageSchema.parse(value).pages).toEqual(pages);
  });

  it('refuses an answer that is neither a list nor an object with a list', () => {
    expect(PricesAnswerSchema.safeParse({ prices: { price: PRICE } }).success).toBe(false);
    expect(PricesAnswerSchema.safeParse('no prices').success).toBe(false);
  });

  it('leaves out a price without a field an offer needs, saying where, and keeps the rest', () => {
    const prices: Record<string, unknown>[] = Array.from({ length: 150 }, (_, index) => ({
      ...PRICE,
      id: `0x${index}`,
    }));
    prices[3] = { ...PRICE, hotelKey: '' };

    const listing = readPrices(prices, CONTEXT);

    expect(listing.items).toHaveLength(149);
    expect(listing).toMatchObject({ skipped: 1, problems: ['[3].hotelKey'] });
  });

  it.each([
    ['without an id', { id: '' }, '[0].id'],
    ['without a price', { price: '' }, '[0].price'],
    ['with a negative price', { price: '-1' }, '[0].price'],
    ['without a currency', { currency: '' }, '[0].currency'],
    ['with a date out of the calendar', { checkIn: '20140231' }, '[0].checkIn'],
    ['without nights', { nights: '0' }, '[0].nights'],
    ['with a price over what an offer can hold', { price: '10000000000' }, '[0].price'],
    ['with more nights than a year', { nights: '367' }, '[0].nights'],
    ['with an id over 1 000 characters', { id: `0x${'A'.repeat(999)}` }, '[0].id'],
  ])('fails with unknown when every price is %s', (_case, fields, where) => {
    let error: unknown;
    try {
      readPrices(
        [
          { ...PRICE, ...fields },
          { ...PRICE, ...fields },
        ],
        CONTEXT,
      );
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(SupplierError);
    expect(error).toMatchObject({ code: 'unknown', action: 'SearchTour_PRICES' });
    expect((error as SupplierError).detail).toContain(`SearchTour_PRICES${where}`);
  });
});

describe('places', () => {
  it.each([
    ['Y', 'yes'],
    ['F', 'few'],
    ['R', 'request'],
    ['N', 'no'],
    ['y', 'yes'],
    ['', 'unknown'],
    ['4', 'unknown'],
    [undefined, 'unknown'],
  ])('reads the code %j as %s', (code, availability) => {
    expect(availabilityOf(code)).toBe(availability);
  });

  it.each([
    ['YYYY', 'yes'],
    ['YYFY', 'few'],
    ['YFRY', 'request'],
    // Stage 10, part 47: a part of the stay on request is the whole on request, not «few».
    ['YYYR', 'request'],
    ['YYYN', 'no'],
    ['YX?N', 'no'],
    ['YYXY', 'unknown'],
    ['   R', 'request'],
    ['Y  F', 'few'],
    ['    ', 'unknown'],
    ['', 'unknown'],
    [undefined, 'unknown'],
  ])('reads the hotel quarters %j as %s', (codes, availability) => {
    expect(hotelAvailabilityOf(codes)).toBe(availability);
  });

  it('reads the flights of the economy class, there and back', () => {
    const freights = { econom: { in: 'F', out: 'N' }, busines: { in: 'Y', out: 'Y' } };

    expect(flightAvailabilityOf(freights, 'in')).toBe('few');
    expect(flightAvailabilityOf(freights, 'out')).toBe('no');
    expect(flightAvailabilityOf({ busines: { in: 'Y' } }, 'in')).toBe('unknown');
    expect(flightAvailabilityOf(undefined, 'in')).toBe('unknown');
  });

  it('keeps the class of the economy flight when the supplier names it (stage 6, part 5g)', () => {
    expect(flightClassOf({ econom: { in: 'Y', out: 'Y', class: 'ECONOM' } })).toBe('ECONOM');
    // The live answers of Kompas: empty — not said.
    expect(flightClassOf({ econom: { in: 'Y', out: 'Y', class: '' } })).toBeUndefined();
    expect(flightClassOf(undefined)).toBeUndefined();
    expect(
      one({ freights: { econom: { in: 'Y', out: 'Y', class: 'ECONOM' } } }).details,
    ).toMatchObject({ flightClass: 'ECONOM' });
  });
});

describe('the parameters of a price request', () => {
  it('asks for the cheapest price of each hotel, cheapest first, with every flag set', () => {
    expect(searchParams(QUERY, 1, '2')).toEqual({
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261101',
      CHECKIN_END: '20261107',
      NIGHTS_FROM: 7,
      NIGHTS_TILL: 10,
      ADULT: 2,
      CHILD: 0,
      CURRENCY: '2',
      FREIGHT: 1,
      FILTER: 1,
      MOMENT_CONFIRM: 0,
      WITHOUT_PROMO: 0,
      CHILD_IN_BED: 0,
      COMFORTABLE_SEATS: 0,
      DYN_SEPARATE: 0,
      PARTITION_PRICE: 32,
      SORT: 'ASC',
      PRICEPAGE: 1,
    });
  });

  it('adds the ages of children and the filters a query has', () => {
    const params = searchParams(
      {
        ...QUERY,
        childrenAges: [3, 12],
        resortIds: ['5', '4302'],
        mealIds: ['126'],
        starGroupIds: ['4', '484'],
      },
      2,
      '2',
    );

    expect(params).toMatchObject({
      CHILD: 2,
      AGES: '3,12',
      TOWNS: '5,4302',
      MEALS: '126',
      STARS: '4,484',
      PRICEPAGE: 2,
    });
  });

  it('asks for the hotels of a query, the cheapest price of each date of each (stage 9, part 1)', () => {
    const params = searchParams({ ...QUERY, hotelIds: ['123', '456'] }, 1, '2');

    expect(params).toMatchObject({ HOTELS: '123,456', PARTITION_PRICE: 160 });
    expect(SAMO_HOTEL_DATES_GROUPING).toBe(128 + 32);
    expect(searchParams(QUERY, 1, '2')).not.toHaveProperty('HOTELS');
    expect(searchParams({ ...QUERY, hotelIds: [] }, 1, '2')).toMatchObject({
      PARTITION_PRICE: SAMO_SEARCH_GROUPING,
    });
    expect(searchParams({ ...QUERY, hotelIds: [] }, 1, '2')).not.toHaveProperty('HOTELS');
  });

  it('asks for the tours whose flight is full too only when asked so (stage 10, part 9)', () => {
    expect(searchParams(QUERY, 1, '2')).toMatchObject({ FREIGHT: 1, FILTER: 1 });
    expect(searchParams({ ...QUERY, withoutSeats: true }, 1, '2')).toMatchObject({
      FREIGHT: 0,
      FILTER: 1,
    });
    expect(searchParams({ ...QUERY, withoutSeats: false }, 1, '2')).toMatchObject({ FREIGHT: 1 });
  });

  it('asks for the cheapest price of each date when asked so (stage 10, part 9)', () => {
    expect(SAMO_DATES_GROUPING).toBe(128);
    expect(searchParams({ ...QUERY, byDate: true }, 1, '2')).toMatchObject({
      PARTITION_PRICE: 128,
    });
    expect(searchParams({ ...QUERY, byDate: false }, 1, '2')).toMatchObject({
      PARTITION_PRICE: SAMO_SEARCH_GROUPING,
    });
  });

  it('asks for the hotels of a query, the cheapest price of each, when asked so (stage 10, part 2)', () => {
    const params = searchParams(
      { ...QUERY, hotelIds: ['123', '456'], cheapestOfHotel: true },
      1,
      '2',
    );

    expect(params).toMatchObject({ HOTELS: '123,456', PARTITION_PRICE: SAMO_SEARCH_GROUPING });
    expect(SAMO_SEARCH_GROUPING).toBe(32);
  });

  it('asks the tours of the flight asked, or a row a hotel and tour (stage 10, part 34b)', () => {
    expect(SAMO_TOUR_GROUPING).toBe(8);
    expect(searchParams({ ...QUERY, tourIds: ['11', '13'] }, 1, '2')).toMatchObject({
      TOURS: '11,13',
      PARTITION_PRICE: 32,
    });
    expect(searchParams({ ...QUERY, tourIds: [] }, 1, '2')).not.toHaveProperty('TOURS');
    expect(searchParams(QUERY, 1, '2')).not.toHaveProperty('TOURS');
    expect(searchParams({ ...QUERY, byTour: true }, 1, '2')).toMatchObject({ PARTITION_PRICE: 40 });
    expect(searchParams({ ...QUERY, byTour: true, byDate: true }, 1, '2')).toMatchObject({
      PARTITION_PRICE: 136,
    });
    expect(
      searchParams({ ...QUERY, hotelIds: ['123'], cheapestOfHotel: true, byTour: true }, 1, '2'),
    ).toMatchObject({ HOTELS: '123', PARTITION_PRICE: 40 });
  });

  it('asks every variant of each date of the hotels named of the page (stage 10, part 84)', () => {
    expect(SAMO_ALL_VARIANTS_GROUPING).toBe(128 + 63);
    expect(
      searchParams({ ...QUERY, hotelIds: ['16531'], allVariants: true }, 2, '2'),
    ).toMatchObject({ HOTELS: '16531', PARTITION_PRICE: 191, PRICEPAGE: 2 });
    // The tour is one of its groups already: nothing is added for it.
    expect(
      searchParams({ ...QUERY, hotelIds: ['16531'], allVariants: true, byTour: true }, 1, '2'),
    ).toMatchObject({ PARTITION_PRICE: 191 });
    // Never of a whole country: without hotels, the cheapest of each hotel as ever.
    expect(searchParams({ ...QUERY, allVariants: true }, 1, '2')).toMatchObject({
      PARTITION_PRICE: SAMO_SEARCH_GROUPING,
    });
  });

  it('rechecks an offer on its own date, nights, hotel and party, grouped by its variants', () => {
    const request: SamoOfferRequest = {
      departureId: '2',
      countryId: '6',
      hotelId: '16531',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      currencyId: '1',
    };

    expect(recheckParams(request)).toEqual({
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261103',
      CHECKIN_END: '20261103',
      NIGHTS_FROM: 7,
      NIGHTS_TILL: 7,
      ADULT: 2,
      CHILD: 1,
      AGES: '5',
      CURRENCY: '1',
      HOTELS: '16531',
      FREIGHT: 1,
      FILTER: 1,
      MOMENT_CONFIRM: 0,
      WITHOUT_PROMO: 0,
      CHILD_IN_BED: 0,
      COMFORTABLE_SEATS: 0,
      DYN_SEPARATE: 0,
      PARTITION_PRICE: 63,
      SORT: 'ASC',
      PRICEPAGE: 1,
    });
  });
});

describe('the offer of a recheck', () => {
  const original = one();
  const request = original.request as SamoOfferRequest;

  it('is the price with the same id', () => {
    const offers = [one({ id: '0xother', price: '500' }), one({ price: '650' })];

    expect(findRechecked(offers, original.externalId, request)?.price).toBe(650);
  });

  it('is the cheapest price with the same keys when the id is not there', () => {
    const offers = [
      one({ id: '0xa', price: '700' }),
      one({ id: '0xb', price: '640' }),
      one({ id: '0xc', price: '500', mealKey: '116' }),
      one({ id: '0xd', price: '400', checkIn: '20140216' }),
    ];

    expect(findRechecked(offers, original.externalId, request)?.externalId).toBe('0xb');
  });

  it('does not take a key the original lacks for any value', () => {
    const withoutRoom = one({ roomKey: 'four' });
    const offers = [
      one({ id: '0xa', price: '500' }),
      one({ id: '0xb', price: '700', roomKey: '' }),
    ];

    expect(
      findRechecked(offers, withoutRoom.externalId, withoutRoom.request as SamoOfferRequest)
        ?.externalId,
    ).toBe('0xb');
  });

  it('is nothing when no price has the same keys', () => {
    const offers = [one({ id: '0xa', roomKey: '9' }), one({ id: '0xb', nights: '12' })];

    expect(findRechecked(offers, original.externalId, request)).toBeUndefined();
  });
});

/**
 * Stage 2 plan, section 7: reading a large answer must not block the process for long — at most a
 * few tens of milliseconds per page. 2 000 prices of the documentation's example (about 5 MB) are
 * parsed from text, checked and turned into offers; the best of three runs counts (the first one
 * warms the code up).
 */
describe('a large answer', () => {
  it('is read within a few tens of milliseconds', () => {
    const PRICES = 2_000;
    const text = JSON.stringify({
      SearchTour_PRICES: {
        prices: Array.from({ length: PRICES }, (_, index) => ({
          ...PRICE,
          id: `0x${index.toString(16)}`,
          hotelKey: String(16_000 + index),
          price: String(500 + index),
        })),
      },
    });
    const runs: { parseMs: number; readMs: number }[] = [];
    let offers = 0;
    for (let run = 0; run < 3; run += 1) {
      const started = performance.now();
      const body = JSON.parse(text) as { SearchTour_PRICES: unknown };
      const parsed = performance.now();
      offers = readPrices(PricesAnswerSchema.parse(body.SearchTour_PRICES), CONTEXT).items.length;
      runs.push({ parseMs: parsed - started, readMs: performance.now() - parsed });
    }
    const best = runs.reduce((fastest, run) =>
      fastest.parseMs + fastest.readMs <= run.parseMs + run.readMs ? fastest : run,
    );

    expect(offers).toBe(PRICES);
    // The bound leaves room for a slow CI machine; the numbers are printed for the record.
    expect(best.parseMs + best.readMs).toBeLessThan(250);
    console.info(
      `SearchTour_PRICES, ${PRICES} prices, ${Math.round(text.length / 1024)} KiB: JSON.parse ${best.parseMs.toFixed(1)} ms, schema and offers ${best.readMs.toFixed(1)} ms`,
    );
  });
});

describe('the text of a value kept for the report of the rows', () => {
  it('has no half an emoji after the cut', () => {
    const text = rawText(`x${'😀'.repeat(150)}`);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(text)).toBe(false);
    expect(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text)).toBe(false);
  });
});
