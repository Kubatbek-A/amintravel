import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  flightTimeOf,
  packageKindOf,
  readExtras,
  readFlights,
  readPackage,
} from './samo-offer-contents.js';
import {
  departureTimesOf,
  PriceSchema,
  type SamoPriceContext,
  toSupplierOffer,
} from './samo-prices.js';

/** The live answers of 2026-11-17 (`apps/api/test/fixtures/samo/details`, see its README). */
const DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo/details');
const read = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(DIR, file), 'utf8')) as Record<string, unknown>;
/** No text of an answer shows our credentials. */
const NOT_SECRET = (): boolean => false;
/** The value under the name of the method, as the transport gives it to the adapter. */
const answer = (tour: string, action: string, currency = ''): unknown =>
  read(`${tour}.${action}${currency}.json`)[action];
/** The price row of a tour, as `SearchTour_PRICES` gave it. */
const price = (tour: string): Record<string, unknown> =>
  read(`${tour}.price.json`)['price'] as Record<string, unknown>;

const TOURS = [
  'crystalbay.almaty-phuquoc',
  'crystalbay.bishkek-phuquoc',
  'kompas.block-almaty-phuket',
  'kompas.block-bishkek-sharm',
  'kompas.block-bishkek-sharm-child',
  'kompas.gds-almaty-bangkok',
  'kompas.gds-bishkek-antalya',
  'kompas.gds-bishkek-istanbul',
  'kompas.regular-bishkek-sharjah',
] as const;

describe('the package of a live price (SearchTour_PACKET, stage 9, part 5)', () => {
  it('reads every live sample: a flight there and back, the hotel, an insurance, a transfer', () => {
    for (const tour of TOURS) {
      const items = readPackage(answer(tour, 'SearchTour_PACKET'), NOT_SECRET);

      expect(items, tour).not.toBeNull();
      const kinds = items!.map((item) => item.kind);
      expect(
        kinds.filter((kind) => kind === 'flight'),
        tour,
      ).toHaveLength(2);
      expect(kinds, tour).toContain('hotel');
      expect(kinds, tour).toContain('insurance');
      expect(kinds, tour).toContain('transfer');
    }
  });

  it('tells the kind of each line, its days, its page and a stop of the supplier', () => {
    const block = readPackage(
      answer('kompas.block-almaty-phuket', 'SearchTour_PACKET'),
      NOT_SECRET,
    )!;

    expect(block.map((item) => item.kind)).toEqual([
      'flight',
      'transfer',
      'hotel',
      'insurance',
      'excursion',
      'fee',
      'transfer',
      'flight',
    ]);
    expect(block[2]).toEqual({
      kind: 'hotel',
      name: 'BAAN SS KARON 3*, STANDARD ROOM/DBL, RO',
      dateFrom: '2026-12-21',
      dateTo: '2026-12-28',
      stopped: false,
    });
    expect(block[4]).toMatchObject({
      kind: 'excursion',
      url: 'https://kompastour.com/kz/rus/excurs/thailand/otkroj_phuket/',
    });
    expect(block[4]!.name).toMatch(/^Экскурсии: TH: Group Exc Discovery Tour Phuket/u);
    const crystal = readPackage(
      answer('crystalbay.almaty-phuquoc', 'SearchTour_PACKET'),
      NOT_SECRET,
    )!;
    expect(crystal.map((item) => [item.kind, item.stopped])).toEqual([
      ['flight', false],
      ['hotel', true],
      ['insurance', false],
      ['insurance', false],
      ['fee', false],
      ['transfer', false],
      ['flight', false],
    ]);
  });

  it('reads a line it can and leaves out the rest; an answer of another form is nothing said', () => {
    expect(
      readPackage(
        [
          { type: 'hotel', name: '' },
          'a line',
          { type: 'freight', name: ' Бишкек -> Анталия ', dateBeg: '2026', url: 'http://a.b/c' },
        ],
        NOT_SECRET,
      ),
    ).toEqual([{ kind: 'flight', name: 'Бишкек -> Анталия', stopped: false }]);
    for (const value of [[], '', null, { error: 50000 }, 7]) {
      expect(readPackage(value, NOT_SECRET)).toBeNull();
    }
  });

  it('keeps no page that shows our credentials, in the package or in the extras', () => {
    const reveals = (text: string): boolean => text.includes('SECRET');
    const links = ['https://a.b/c?oauth_token=abc', 'https://a.b/c?x=SECRET', 'https://a.b/ok'];
    const items = readPackage(
      links.map((url) => ({ type: 'hotel', name: 'Hotel', url })),
      reveals,
    );
    const extras = readExtras(
      [
        {
          name: 'Group',
          services: links.map((url) => ({ name: 'Ind', price: 5, currency: 'USD', url })),
        },
      ],
      reveals,
    );

    expect(items?.map((item) => item.url)).toEqual([undefined, undefined, 'https://a.b/ok']);
    expect(extras?.map((extra) => extra.url)).toEqual([undefined, undefined, 'https://a.b/ok']);
  });

  it('tells a service by its words', () => {
    expect(packageKindOf('service', 'Трансфер: TR: Group. a/p IST - hotel - a/p IST')).toBe(
      'transfer',
    );
    expect(packageKindOf('service', 'Экскурсии: TH: TK Group Exc City Tour Pattaya')).toBe(
      'excursion',
    );
    expect(packageKindOf('service', 'Гарантированный Взнос (Туркод): ТУРКОД')).toBe('fee');
    expect(packageKindOf('service', 'Tourcode: TOUR CODE KZ')).toBe('fee');
    expect(packageKindOf('service', 'Виза: Египет')).toBe('service');
    expect(packageKindOf('insure', 'Вьетнам, SAKBOL')).toBe('insurance');
    expect(packageKindOf('anything', 'Трансфер')).toBe('transfer');
  });
});

describe('the flights of a live price (FreightMonitor_FREIGHTSBYPACKET, stage 9, part 5)', () => {
  it('reads both flights of a block tour: number, airline, times, airports, terminal, baggage, seats', () => {
    const flights = readFlights(
      answer('kompas.block-almaty-phuket', 'FreightMonitor_FREIGHTSBYPACKET'),
    );

    expect(flights).toEqual({
      there: [
        {
          date: '2026-12-21',
          number: 'VSV 5229',
          airline: 'Sunday Airlines',
          departure: { town: 'Алматы', code: 'ALA', terminal: 'T2', time: '02:00' },
          arrival: { town: 'Пхукет', code: 'HKT', time: '11:00' },
          arrivalDayShift: 0,
          seats: 'yes',
          baggageKg: 23,
          handBaggageKg: 5,
        },
      ],
      back: [
        {
          date: '2026-12-28',
          number: 'VSV 5230',
          airline: 'Sunday Airlines',
          departure: { town: 'Пхукет', code: 'HKT', time: '12:20' },
          arrival: { town: 'Алматы', code: 'ALA', terminal: 'T2', time: '18:00' },
          arrivalDayShift: 0,
          seats: 'yes',
          baggageKg: 23,
          handBaggageKg: 5,
        },
      ],
    });
  });

  it('keeps the name of the airport and the aircraft of Crystal Bay', () => {
    const flights = readFlights(
      answer('crystalbay.almaty-phuquoc', 'FreightMonitor_FREIGHTSBYPACKET'),
    );

    expect(flights.there?.[0]).toMatchObject({
      number: 'VSV 5318',
      airline: 'SCAT AIRLINES',
      aircraft: 'Boeing 737-900 Max 9',
      departure: {
        town: 'Алматы',
        airport: 'Almaty International Airport',
        code: 'ALA',
        time: '01:00',
      },
      arrival: { town: 'Фукуок', airport: 'Phu Quoc Airport', code: 'PQC', time: '10:10' },
    });
  });

  it('lands the next day, and says when the economy class has no seats', () => {
    const sharjah = readFlights(
      answer('kompas.regular-bishkek-sharjah', 'FreightMonitor_FREIGHTSBYPACKET'),
    );
    expect(sharjah.back?.[0]).toMatchObject({
      number: 'G9312*',
      airline: 'AIR ARABIA PJSC SHARJAH',
      arrival: { town: 'Бишкек', code: 'BSZ', time: '03:25' },
      arrivalDayShift: 1,
      baggageKg: 20,
      handBaggageKg: 10,
    });
    const sharm = readFlights(
      answer('kompas.block-bishkek-sharm', 'FreightMonitor_FREIGHTSBYPACKET'),
    );
    expect(sharm.there?.[0]).toMatchObject({ number: 'RSX5512', seats: 'no' });
    expect(sharm.back?.[0]).toMatchObject({ arrival: { time: '07:15' }, arrivalDayShift: 1 });
  });

  it('never makes a flight of the stand-ins of a scheduled flight, nor a town of GDS TUDA', () => {
    for (const tour of ['kompas.gds-bishkek-antalya', 'kompas.gds-bishkek-istanbul']) {
      expect(readFlights(answer(tour, 'FreightMonitor_FREIGHTSBYPACKET')), tour).toEqual({
        there: null,
        back: null,
      });
    }
    const bangkok = readFlights(
      answer('kompas.gds-almaty-bangkok', 'FreightMonitor_FREIGHTSBYPACKET'),
    );
    expect(bangkok.there).toBeNull();
    // The return is a real flight; a hand baggage of 0 is not said.
    expect(bangkok.back).toEqual([
      {
        date: '2026-12-27',
        number: 'KC932',
        airline: 'AIR ASTANA',
        departure: { town: 'Бангкок', code: 'BKK', time: '10:05' },
        arrival: { town: 'Алматы', code: 'ALA', time: '15:20' },
        arrivalDayShift: 0,
        seats: 'no',
        baggageKg: 20,
      },
    ]);
    const istanbul = {
      routes: [
        {
          info: { date: '20261222', sourceTown: 'GDS TUDA', targetTown: 'GDS OBRATNO' },
          freights: [
            {
              name: 'TK 345',
              departure: { port: 'FRU', time: '07:00' },
              arrival: { port: 'IST', time: '10:00' },
            },
          ],
        },
      ],
    };
    expect(JSON.stringify(readFlights(istanbul))).not.toContain('GDS');
  });

  it('tells no flight of a route one flight of which is a stand-in', () => {
    const bangkok = answer('kompas.gds-almaty-bangkok', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    const phuket = answer('kompas.block-almaty-phuket', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    const route = bangkok.routes[0]!;
    const mixed = {
      routes: [{ ...route, freights: [...route.freights, ...phuket.routes[0]!.freights] }],
    };

    // The connection alone would be told as the departure (its time, its airport).
    expect(readFlights(mixed)).toEqual({ there: null, back: null });
  });

  it('tells no flight of more than two routes, and one flight of a route that lists it twice', () => {
    const phuket = answer('kompas.block-almaty-phuket', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    const [there, back] = phuket.routes as [{ freights: unknown[] }, { freights: unknown[] }];

    // A flight inside a combined tour: which one is the way back is a guess.
    expect(readFlights({ routes: [there, there, back] })).toEqual({ there: null, back: null });
    // The same flight twice is one flight, not a choice (stage 9, part 5b).
    const twice = readFlights({
      routes: [{ ...there, freights: [...there.freights, ...there.freights] }, back],
    });
    expect(twice.there?.map((flight) => flight.number)).toEqual(['VSV 5229']);
    expect(twice).not.toHaveProperty('thereOptions');
  });

  it('reads the form of the documentation, and an empty or failed answer is nothing said', () => {
    const flight = {
      date: '20261221',
      name: 'KC 109.',
      transportCompany: 'Air Astana',
      departure: { port: 'ALA', time: '7:05' },
      arrival: { port: 'IST', time: '' },
    };
    expect(readFlights({ direct: [flight], back: [] })).toEqual({
      there: [
        {
          date: '2026-12-21',
          number: 'KC 109',
          airline: 'Air Astana',
          departure: { code: 'ALA', time: '07:05' },
          arrival: { code: 'IST' },
          arrivalDayShift: 0,
          seats: 'unknown',
        },
      ],
      back: null,
    });
    const errors = read('errors.json') as Record<string, Record<string, { text: string }>>;
    for (const [request, answers] of Object.entries(errors)) {
      const value = (part: string, action: string) =>
        (JSON.parse(answers[part]!.text) as Record<string, unknown>)[action];
      expect(readPackage(value('packet', 'SearchTour_PACKET'), NOT_SECRET), request).toBeNull();
      // `""` is «no extras» (stage 10, part 41): an id of no tour answers so too, but the code
      // never sends one; an error answer is not read.
      const extras = value('extras', 'SearchTour_ADDITIONAL_SERVICES');
      expect(readExtras(extras, NOT_SECRET), request).toEqual(extras === '' ? [] : null);
      expect(readFlights(value('freights', 'FreightMonitor_FREIGHTSBYPACKET')), request).toEqual({
        there: null,
        back: null,
      });
    }
  });

  it('reads the seats of the economy class on request as on request (stage 10, part 31)', () => {
    const flight = (status: string) => ({
      date: '20270126',
      name: 'KC 563',
      transportCompany: 'AIR ASTANA',
      departure: { port: 'ALA', time: '00:30' },
      arrival: { port: 'HKT', time: '09:30' },
      places: [
        { class: 'econom', status },
        { class: 'business', status: 'noplace' },
      ],
    });
    const seats = (status: string) =>
      readFlights({ direct: [flight(status)], back: [] }).there?.[0]?.seats;
    expect(seats('requestplace')).toBe('request');
    expect(seats('yesplace')).toBe('yes');
    expect(seats('noplace')).toBe('no');
    expect(seats('fewplace')).toBe('unknown');
  });

  it('reads the time of a flight and the days after the departure', () => {
    expect(flightTimeOf('02:00')).toEqual({ time: '02:00', dayShift: 0 });
    expect(flightTimeOf(' 3:25+1 ')).toEqual({ time: '03:25', dayShift: 1 });
    for (const value of ['', '25:00', '12:60', '1200', null, 12]) {
      expect(flightTimeOf(value)).toBeUndefined();
    }
  });
});

describe('the paid extras of a live price (SearchTour_ADDITIONAL_SERVICES, stage 9, part 5)', () => {
  it('reads the extras of every group, in the currency asked', () => {
    const usd = readExtras(
      answer('kompas.block-almaty-phuket', 'SearchTour_ADDITIONAL_SERVICES', '.usd'),
      NOT_SECRET,
    )!;

    expect(usd.map((extra) => [extra.group, extra.price, extra.currency])).toEqual([
      ['VIP-услуга', 421, 'USD'],
      ['VIP-услуга', 355, 'USD'],
      ['Трансфер', 52, 'USD'],
      ['Трансфер', 52, 'USD'],
      ['Другое', 126, 'USD'],
      ['Другое', 146, 'USD'],
    ]);
    expect(usd[0]).toEqual({
      group: 'VIP-услуга',
      name: 'KZ: VIP-услуги в аэропорту Алматы МЕЖДУНАРОДНЫЕ рейсы - ВЫЛЕТ',
      title: 'KZ: VIP-услуги в аэропорту Алматы МЕЖДУНАРОДНЫЕ рейсы - ВЫЛЕТ (Алматы—>Пхукет)',
      price: 421,
      currency: 'USD',
      required: false,
      dateFrom: '2026-12-21',
      dateTo: '2026-12-21',
      url: 'https://kompastour.com/kz/rus/important/kazakhstan/vip_uslugi_aeroport_almaty/',
    });
    // Without CURRENCY Kompas prices them in tenge.
    const own = readExtras(
      answer('kompas.block-almaty-phuket', 'SearchTour_ADDITIONAL_SERVICES'),
      NOT_SECRET,
    )!;
    expect(own[0]).toMatchObject({ price: 190_002, currency: 'KZT' });
  });

  it('prices an extra for the whole party', () => {
    const cairo = (tour: string) =>
      readExtras(answer(tour, 'SearchTour_ADDITIONAL_SERVICES', '.usd'), NOT_SECRET)!.find(
        (extra) => extra.name.includes('Каир на один день (автобус)'),
      )?.price;

    expect(cairo('kompas.block-bishkek-sharm')).toBe(352);
    expect(cairo('kompas.block-bishkek-sharm-child')).toBe(440);
  });

  it('says «none» for no extras ([] and ""), and leaves out an extra without a price (stage 10, part 41)', () => {
    for (const tour of [
      'crystalbay.almaty-phuquoc',
      'crystalbay.bishkek-phuquoc',
      'kompas.gds-bishkek-antalya',
      'kompas.regular-bishkek-sharjah',
    ]) {
      expect(
        readExtras(answer(tour, 'SearchTour_ADDITIONAL_SERVICES', '.usd'), NOT_SECRET),
        tour,
      ).toEqual([]);
    }
    // An answer of another form is not read: nothing is known.
    expect(readExtras({ error: 1 }, NOT_SECRET)).toBeNull();
    expect(readExtras(null, NOT_SECRET)).toBeNull();
    expect(
      readExtras(
        [
          {
            name: 'Трансфер',
            services: [
              { name: 'Ind', price: 'free', currency: 'USD' },
              { name: 'Free', price: '0', currency: 'USD' },
              { name: 'VIP', price: '40', currency: 'USD', Required: 1 },
            ],
          },
          { name: 'Пусто', services: '' },
        ],
        NOT_SECRET,
      ),
    ).toEqual([
      { group: 'Трансфер', name: 'VIP', title: 'VIP', price: 40, currency: 'USD', required: true },
    ]);
  });
});

describe('the required extras of the New Year (stage 10, part 41: the probe of 2026-12-01)', () => {
  const CHARGES = path.resolve(import.meta.dirname, '../../../test/fixtures/samo/charges');
  const sample = (file: string): unknown =>
    (JSON.parse(readFileSync(path.join(CHARGES, file), 'utf8')) as Record<string, unknown>)[
      file.includes('PACKET') ? 'SearchTour_PACKET' : 'SearchTour_ADDITIONAL_SERVICES'
    ];
  const extras = (file: string) =>
    readExtras(sample(`${file}.SearchTour_ADDITIONAL_SERVICES.json`), NOT_SECRET);

  it('reads the gala dinner of Kompas for the party of each room: 200 EUR and 150 EUR', () => {
    expect(extras('kompas.ny-belek-innvista')).toEqual([
      {
        group: 'Другое',
        name: 'TR: NEW YEAR GALA DINNER',
        title: 'TR: NEW YEAR GALA DINNER (INNVISTA HOTELS BELEK)',
        price: 200,
        currency: 'EUR',
        required: true,
        dateFrom: '2026-12-31',
        dateTo: '2026-12-31',
      },
    ]);
    expect(extras('kompas.ny-belek-innvista-child')?.map((one) => one.price)).toEqual([150]);
  });

  it('reads a second required extra and the optional ones apart', () => {
    expect(
      extras('kompas.china-buffet')?.map((one) => [one.name, one.price, one.required]),
    ).toEqual([
      ['CN: Питание: Buffet dinner (once per stay)', 135, true],
      ['CN: Ind: A/P Sanya - Hotel', 60, false],
    ]);
    expect(extras('kompas.ny-phuket-aochalong')?.map((one) => [one.price, one.required])).toEqual([
      [179, true],
      [409, false],
      [52, false],
      [52, false],
    ]);
  });

  it('reads an optional gala dinner as optional, and leaves out a line of the package (Packet 1)', () => {
    expect(extras('kompas.thai-optional-gala')?.map((one) => [one.name, one.required])).toEqual([
      ['TH: NEW YEAR GALA DINNER', false],
    ]);
  });

  it('says «none» for an empty list and an empty string', () => {
    expect(extras('kompas.ny-belek-bellis')).toEqual([]);
    expect(extras('kompas.ny-belek-spice')).toEqual([]);
  });

  it('reads the gala dinner of Crystal Bay as a line of the package', () => {
    const items = readPackage(sample('crystalbay.ny-phuquoc.SearchTour_PACKET.json'), NOT_SECRET);
    expect(items?.find((item) => item.name.startsWith('Gala Dinner'))).toEqual({
      kind: 'service',
      name: 'Gala Dinner: New Year Gala Dinner',
      stopped: false,
      dateFrom: '2026-12-31',
      dateTo: '2026-12-31',
    });
  });
});

describe('the days in the hotel and the currency of a live price (stage 9, part 5)', () => {
  const offerOf = (tour: string) => {
    const file = read(`${tour}.price.json`);
    const request = file['request'] as { townFrom: number; state: number; currency: number };
    const context: SamoPriceContext = {
      departureId: String(request.townFrom),
      countryId: String(request.state),
      adults: 2,
      childrenAges: [],
      currencyId: String(request.currency),
    };
    return toSupplierOffer(PriceSchema.parse(price(tour)), context);
  };

  it('keeps the day of the check-in when it is not the day of the flight, and the id of the currency', () => {
    expect(offerOf('kompas.gds-almaty-bangkok').details).toMatchObject({
      checkOut: '2026-12-27',
      hotelCheckIn: '2026-12-21',
      currencyId: '2',
    });
    expect(offerOf('kompas.gds-almaty-bangkok').details).not.toHaveProperty('hotelCheckOut');
    const block = offerOf('kompas.block-almaty-phuket').details;
    expect(block).toMatchObject({ departureTimes: ['02:00'], currencyId: '2' });
    expect(block).not.toHaveProperty('hotelCheckIn');
    // Turkey is priced in euros: its extras are asked in euros.
    expect(offerOf('kompas.gds-bishkek-antalya')).toMatchObject({
      currency: 'EUR',
      details: { currencyId: '3' },
    });
  });
});

describe('the flight of a price among the flights of a day (FREIGHTSBYPACKET, stage 9, part 5b)', () => {
  /** The flights of a live row of Kompas, the flight there chosen by the `listTime` of its price. */
  const flightsOf = (row: string) =>
    readFlights(
      answer(`kompas.${row}`, 'FreightMonitor_FREIGHTSBYPACKET'),
      departureTimesOf(price(`kompas.${row}`)['listTime'] as string),
    );
  const numbers = (flights: readonly { number: string }[] | null | undefined) =>
    flights?.map((flight) => flight.number) ?? null;

  it('takes the flight there whose time the price lists, and tells no options then', () => {
    const phuquoc = flightsOf('almaty-phuquoc.1');

    expect(phuquoc.there).toEqual([
      {
        date: '2026-12-22',
        number: 'VSV 5316',
        airline: 'Sunday Airlines',
        departure: { town: 'Алматы', code: 'ALA', terminal: 'T2', time: '00:05' },
        arrival: { town: 'Фукуок', code: 'PQC', time: '09:05' },
        arrivalDayShift: 0,
        seats: 'yes',
        baggageKg: 23,
        handBaggageKg: 5,
      },
    ]);
    expect(numbers(phuquoc.back)).toEqual(['VSV 5317']);
    expect(phuquoc).not.toHaveProperty('thereOptions');
    expect(phuquoc).not.toHaveProperty('backOptions');
  });

  it('gives the flights there as options when the price lists the times of both', () => {
    const phuquoc = flightsOf('almaty-phuquoc.6');
    expect(phuquoc.there).toBeNull();
    expect(numbers(phuquoc.thereOptions)).toEqual(['VSV 5316', 'VSV 5314']);
    expect(phuquoc.thereOptions?.[1]).toMatchObject({
      departure: { time: '23:20' },
      arrival: { time: '08:30' },
      arrivalDayShift: 1,
    });

    const sharm = flightsOf('almaty-sharm.1');
    expect(sharm.there).toBeNull();
    expect(
      sharm.thereOptions?.map((flight) => [flight.number, flight.airline, flight.departure.time]),
    ).toEqual([
      ['SM882', 'Air Cairo', '10:15'],
      ['VSV 5291', 'Sunday Airlines', '10:50'],
    ]);
    expect(numbers(sharm.back)).toEqual(['SM881']);
    expect(sharm).not.toHaveProperty('backOptions');
  });

  it('gives the flights back as options: the price tells no time of the way back', () => {
    const sharm = flightsOf('almaty-sharm.3');
    expect(sharm.back).toBeNull();
    expect(
      sharm.backOptions?.map((flight) => [
        flight.number,
        flight.departure.time,
        flight.arrival.time,
        flight.arrivalDayShift,
      ]),
    ).toEqual([
      ['SM881', '00:40', '09:15', 0],
      ['VSV 5292', '15:50', '00:50', 1],
    ]);

    const bishkek = flightsOf('bishkek-phuquoc.1');
    expect(numbers(bishkek.there)).toEqual(['KA777']);
    expect(bishkek.back).toBeNull();
    expect(numbers(bishkek.backOptions)).toEqual(['VSV 5259', 'KA778']);
  });

  it('gives all the flights of the day as options without the times of the price or when none is listed', () => {
    const value = answer('kompas.almaty-phuquoc.1', 'FreightMonitor_FREIGHTSBYPACKET');
    for (const times of [[], ['12:00']]) {
      const flights = readFlights(value, times);

      expect(flights.there, times.join()).toBeNull();
      expect(numbers(flights.thereOptions), times.join()).toEqual(['VSV 5316', 'VSV 5314']);
    }
    expect(numbers(readFlights(value).thereOptions)).toEqual(['VSV 5316', 'VSV 5314']);
  });

  it('gives as options only the flights at the times of the price when several of them are listed', () => {
    const sharm = answer('kompas.almaty-sharm.3', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: Record<string, unknown>[] }[];
    };
    const [there, back] = sharm.routes as [
      { freights: Record<string, unknown>[] },
      { freights: Record<string, unknown>[] },
    ];
    const [first] = there.freights as [Record<string, unknown>];
    // A third flight of the day at a time the price does not list.
    const third = {
      ...first,
      name: 'SM884',
      departure: { ...(first['departure'] as object), time: '18:00' },
    };
    const route = { routes: [{ ...there, freights: [...there.freights, third] }, back] };

    const listed = readFlights(route, ['10:15', '10:50']);
    expect(listed.there).toBeNull();
    expect(numbers(listed.thereOptions)).toEqual(['SM882', 'VSV 5291']);
    expect(numbers(readFlights(route, []).thereOptions)).toEqual(['SM882', 'VSV 5291', 'SM884']);
  });

  it('names no flight when the price lists a time no flight flies at, even if another time matches one', () => {
    const value = answer('kompas.almaty-sharm.1', 'FreightMonitor_FREIGHTSBYPACKET');

    const flights = readFlights(value, ['10:15', '12:00']);
    expect(flights.there).toBeNull();
    expect(numbers(flights.thereOptions)).toEqual(['SM882', 'VSV 5291']);
    // One time that matches one flight names it.
    expect(numbers(readFlights(value, ['10:15']).there)).toEqual(['SM882']);
  });

  it('keeps one flight of a route as it was: two rows of one hotel of Almaty — Phuket fly other flights', () => {
    expect(numbers(flightsOf('almaty-phuket.1').there)).toEqual(['VSV 5229']);
    const other = flightsOf('almaty-phuket.3');
    expect(numbers(other.there)).toEqual(['KC563']);
    expect(numbers(other.back)).toEqual(['KC564']);
    expect(other).not.toHaveProperty('thereOptions');
    // One flight needs no time of the price.
    const untimed = readFlights(
      answer('kompas.almaty-phuket.3', 'FreightMonitor_FREIGHTSBYPACKET'),
    );
    expect(numbers(untimed.there)).toEqual(['KC563']);
  });

  it('tells no options of a route with a stand-in, of a connection or of more than two routes', () => {
    const sharm = answer('kompas.almaty-sharm.3', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: Record<string, unknown>[] }[];
    };
    const [there, back] = sharm.routes as [
      { freights: Record<string, unknown>[] },
      { freights: Record<string, unknown>[] },
    ];
    const bangkok = answer('kompas.gds-almaty-bangkok', 'FreightMonitor_FREIGHTSBYPACKET') as {
      routes: { freights: unknown[] }[];
    };
    // `Регулярный` without a time: a stand-in of a scheduled flight.
    const standIn = bangkok.routes[0]!.freights[0];

    const withStandIn = readFlights(
      { routes: [{ ...there, freights: [...there.freights, standIn] }, back] },
      ['10:15'],
    );
    expect(withStandIn.there).toBeNull();
    expect(withStandIn).not.toHaveProperty('thereOptions');
    expect(JSON.stringify(withStandIn)).not.toMatch(/Регулярн|GDS/u);

    // A connection: the second flight goes on from where the first lands.
    const [first, second] = there.freights as [Record<string, unknown>, Record<string, unknown>];
    const onward = {
      ...second,
      departure: { ...(second['departure'] as object), port: 'SSH', portAlias: 'SSH' },
      arrival: { ...(second['arrival'] as object), port: 'HRG', portAlias: 'HRG' },
    };
    const connection = readFlights({ routes: [{ ...there, freights: [first, onward] }, back] });
    expect(connection.there).toBeNull();
    expect(connection).not.toHaveProperty('thereOptions');
    expect(numbers(connection.backOptions)).toEqual(['SM881', 'VSV 5292']);

    expect(readFlights({ routes: [there, there, back] }, ['10:15'])).toEqual({
      there: null,
      back: null,
    });
  });
});
