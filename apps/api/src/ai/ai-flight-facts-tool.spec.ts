import {
  type FlightLeg,
  type OfferContentsResponse,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { OfferFinalPrice } from '../search/final-price.js';
import type { OfferFlights } from '../search/offer-contents.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * What get_offer_details tells of a flight (stage 10, part 51 — the owner of 01.12.2026: «нужно
 * всегда корректно отвечать по доп вопросам как еда в самолете, вес, время»): the aircraft, how long
 * it flies, and the flights of a scheduled flight read off the draft when the monitor tells none.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

/** A tour of Kompas as the conversation was shown it, under №1. */
const offerOf = (tour: string, checkIn: string, checkOut: string): ShownOffer => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '33820',
  hotelName: 'Al Seef Hotel',
  resortExternalId: '9',
  resortName: 'Дубай',
  stars: 4,
  category: '4*',
  room: 'STANDARD',
  meal: 'BB',
  checkIn,
  nights: 6,
  adults: 2,
  childrenAges: [],
  price: 1415.4,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelKey: null,
  raw: { checkOut, tour },
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
});
const GDS_OFFER = offerOf('AE: Дубай из Бишкека (GDS: Flydubai)', '2026-12-14', '2026-12-20');
const BLOCK_OFFER = offerOf('AE: Шарджа из Бишкека (Air Arabia)', '2026-12-14', '2026-12-20');

const point = (code: string, time: string, town: string | null = null) => ({
  town,
  airport: null,
  code,
  terminal: null,
  time,
});
/** A flight as the contents give it; of the booking — no airline, aircraft or baggage. */
const leg = (fields: Partial<FlightLeg> & Pick<FlightLeg, 'date' | 'number'>): FlightLeg => ({
  airline: null,
  aircraft: null,
  departure: point('BSZ', '05:55'),
  arrival: point('DXB', '08:55'),
  arrivalDayShift: 0,
  seats: 'unknown',
  baggageKg: null,
  handBaggageKg: null,
  ...fields,
});
/** FZ 1690 and FZ 1689 of the probe of 01.12.2026: what the booking found for the draft. */
const DRAFT: OfferFlights = {
  there: [leg({ date: '2026-12-14', number: 'FZ 1690' })],
  back: [
    leg({
      date: '2026-12-20',
      number: 'FZ 1689',
      departure: point('DXB', '22:25'),
      arrival: point('BSZ', '04:55'),
      arrivalDayShift: 1,
    }),
  ],
};
/** What the monitor tells of the GDS tour: nothing (its «Регулярный» stand-in is dropped). */
const GDS_CONTENTS: OfferContentsResponse = {
  status: 'found',
  items: null,
  there: null,
  back: null,
  extras: [],
};
/** G9313 and G9312 of the block tour, as the monitor tells them. */
const BLOCK_THERE = leg({
  date: '2026-12-14',
  number: 'G9313*',
  airline: 'AIR ARABIA PJSC SHARJAH',
  aircraft: 'AIRBUS-320',
  departure: point('BSZ', '04:15', 'Бишкек'),
  arrival: point('SHJ', '06:55', 'Sharjah'),
  seats: 'yes',
  baggageKg: 20,
  handBaggageKg: 10,
});
const BLOCK_BACK = leg({
  ...BLOCK_THERE,
  date: '2026-12-20',
  number: 'G9312*',
  departure: point('SHJ', '21:25', 'Sharjah'),
  arrival: point('BSZ', '03:25', 'Бишкек'),
  arrivalDayShift: 1,
});
const BLOCK_CONTENTS: OfferContentsResponse = {
  ...GDS_CONTENTS,
  there: [BLOCK_THERE],
  back: [BLOCK_BACK],
};

/** The tools of the offer №1, its contents and the draft the final price read (`draft`). */
function toolsWith(
  offer: ShownOffer,
  contents: OfferContentsResponse,
  draft: OfferFlights | undefined,
) {
  const flightsAsked: (boolean | undefined)[] = [];
  const finalPrice: Pick<OfferFinalPrice, 'forOffer'> = {
    forOffer: (_offer, charges, options) => {
      flightsAsked.push(options?.flights);
      return Promise.resolve({
        total: charges.total,
        currency: charges.currency,
        source: 'sum',
        reason: 'gds',
        listTotal: charges.total,
        ...(draft === undefined || options?.flights !== true ? {} : { flights: draft }),
      });
    },
  };
  const tools = new AiTools(
    { search: unused },
    { options: unused },
    {
      number: unused,
      current: unused,
      find: (_conversation, label, list) =>
        Promise.resolve(label === '№1' && list === null ? offer : undefined),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { forOffer: () => Promise.resolve(contents) },
    undefined,
    finalPrice,
  );
  return { tools, flightsAsked };
}
const details = (tools: AiTools) =>
  tools.call('get_offer_details', '{"offer":"№1","list":null}', CONTEXT);

describe('the flights of get_offer_details (stage 10, part 51)', () => {
  it('marks the days lost by the flights of the draft as the schedule of now (review of part 51)', async () => {
    const late: OfferFlights = {
      ...DRAFT,
      there: [leg({ date: '2026-12-14', number: 'FZ 1690', arrival: point('DXB', '23:55') })],
    };
    const { tools } = toolsWith(GDS_OFFER, GDS_CONTENTS, late);

    const { output } = await details(tools);

    expect(output['lost_days']).toEqual(expect.stringMatching(/\(по расписанию на сейчас\)$/u));
  });

  it('tells the flights of a scheduled flight read off the draft, how long they are, and that the manager confirms them', async () => {
    const { tools, flightsAsked } = toolsWith(GDS_OFFER, GDS_CONTENTS, DRAFT);

    const { output } = await details(tools);

    expect(flightsAsked).toEqual([true]);
    expect(output).toMatchObject({
      departure_times: ['05:55'],
      flight_there: [
        {
          date: '2026-12-14',
          flight: 'FZ 1690',
          airline: null,
          aircraft: null,
          departs: '05:55, аэропорт Манас (FRU)',
          arrives: '08:55, аэропорт DXB',
          duration: '5 ч',
          baggage: null,
        },
      ],
      flight_back: [
        {
          flight: 'FZ 1689',
          departs: '22:25, аэропорт DXB',
          arrives: '04:55 следующего дня, аэропорт Манас (FRU)',
          duration: '4 ч 30 мин',
        },
      ],
      flight_there_options: null,
      flight_note:
        'Рейсы туда и обратно — регулярного расписания на сейчас, по данным бронирования туроператора: назови номер и время, а окончательно рейс подтвердит менеджер; багаж такого рейса не указан — его уточнит менеджер.',
      lost_days: null,
      // The airline of a scheduled flight — by the name of its tour, as before.
      airline: 'Flydubai',
    });
  });

  it('asks no flights of the draft when the monitor told both ways; gives the aircraft and the length of a block flight', async () => {
    const { tools, flightsAsked } = toolsWith(BLOCK_OFFER, BLOCK_CONTENTS, DRAFT);

    const { output } = await details(tools);

    expect(flightsAsked).toEqual([false]);
    expect(output).not.toHaveProperty('flight_note');
    expect(output).toMatchObject({
      flight_there: [{ flight: 'G9313', aircraft: 'Airbus-320', duration: '4 ч 40 мин' }],
      flight_back: [{ flight: 'G9312', duration: '4 ч' }],
    });
  });

  it('keeps the flight the monitor told and takes only the way it did not: the note says which', async () => {
    const { tools } = toolsWith(GDS_OFFER, { ...GDS_CONTENTS, back: [BLOCK_BACK] }, DRAFT);

    const { output } = await details(tools);

    expect(output).toMatchObject({
      flight_there: [{ flight: 'FZ 1690' }],
      flight_back: [{ flight: 'G9312', baggage: 'багаж 20 кг, ручная кладь 10 кг' }],
    });
    expect(output['flight_note']).toMatch(/^Рейс туда — регулярного расписания на сейчас/u);
  });

  it('tells no flight of a scheduled flight the draft found none of: the manager confirms it', async () => {
    const { tools, flightsAsked } = toolsWith(GDS_OFFER, GDS_CONTENTS, undefined);

    const { output } = await details(tools);

    expect(flightsAsked).toEqual([true]);
    expect(output).toMatchObject({ flight_there: null, flight_back: null, departure_times: null });
    expect(output).not.toHaveProperty('flight_note');
  });

  it('tells the model the aircraft, the length, the change and the note in the description', () => {
    const description = toolsWith(GDS_OFFER, GDS_CONTENTS, undefined).tools.definitions.find(
      (one) => one.name === 'get_offer_details',
    )!.description;

    for (const words of [
      'aircraft (самолёт)',
      'duration (сколько лететь; null — не известно, сам не считай)',
      'один рейс — прямой перелёт, несколько — с пересадкой (connection — где и сколько ждать)',
      'flight_note — рейсы регулярного расписания на сейчас из бронирования туроператора',
      'номер и время подтвердит менеджер, не угадывай',
    ]) {
      expect([words, description?.includes(words)]).toEqual([words, true]);
    }
  });
});
