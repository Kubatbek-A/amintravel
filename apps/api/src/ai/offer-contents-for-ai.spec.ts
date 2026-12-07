import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PackageItem, PaidExtra } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { toOfferContents } from '../search/offer-contents.js';
import { readExtras, readFlights, readPackage } from '../suppliers/samo/samo-offer-contents.js';
import {
  departureTimesForAi,
  draftFlightNote,
  flightOptionsForAi,
  flightsForAi,
  flightsTold,
  hotelDatesForAi,
  withDraftFlights,
  DRAFT_PRICED_FLIGHT_NOTE,
  includesOfItems,
  PAID_EXTRAS_FOR_AI,
  packageItemsForAi,
  paidExtrasForAi,
} from './offer-contents-for-ai.js';

/** The live answers of 2026-11-17 (`apps/api/test/fixtures/samo/details`). */
const DIR = path.resolve(import.meta.dirname, '../../test/fixtures/samo/details');
const answer = (tour: string, action: string, currency = ''): unknown =>
  (
    JSON.parse(readFileSync(path.join(DIR, `${tour}.${action}${currency}.json`), 'utf8')) as Record<
      string,
      unknown
    >
  )[action];
/** No text of an answer shows our credentials. */
const NOT_SECRET = (): boolean => false;
/** A live tour as the card and the AI get it: in dollars, at 87.5 som. */
const contentsOf = (tour: string) =>
  toOfferContents(
    {
      items: readPackage(answer(tour, 'SearchTour_PACKET'), NOT_SECRET),
      ...readFlights(answer(tour, 'FreightMonitor_FREIGHTSBYPACKET')),
      extras: readExtras(answer(tour, 'SearchTour_ADDITIONAL_SERVICES', '.usd'), NOT_SECRET),
      failed: 0,
    },
    { currency: 'USD', fxRate: 87.5 },
  );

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

describe('what an offer is made of, as the model reads it (stage 9, part 5)', () => {
  it('names the lines of the package in words: the flight, the transfer, the stay, the insurance by its name, the excursion, the tour code', () => {
    expect(packageItemsForAi(contentsOf('kompas.block-almaty-phuket').items!)).toEqual([
      'авиаперелёт туда и обратно, эконом-класс',
      'групповой трансфер аэропорт - отель - аэропорт',
      'проживание',
      'медицинская страховка: Thailand Халык - OCT',
      'экскурсия (входит в тур): Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)',
      'туркод — гарантийный взнос туроператора',
    ]);
    expect(packageItemsForAi(contentsOf('crystalbay.almaty-phuquoc').items!)).toEqual([
      'авиаперелёт туда и обратно, эконом-класс',
      'групповой трансфер аэропорт - отель - аэропорт',
      'проживание — стоп-продажа, уточнит менеджер',
      'медицинская страховка: Стандартная Медицинская',
      'медицинская страховка: Добровольное страхование на случай болезни МСТ ULTRA',
      'туркод — гарантийный взнос туроператора',
    ]);
  });

  it('keeps the words that say what a service of an unknown kind is', () => {
    expect(
      packageItemsForAi([
        {
          kind: 'service',
          name: 'Виза: Египет',
          dateFrom: null,
          dateTo: null,
          url: null,
          stopped: false,
        },
      ]),
    ).toEqual(['Виза: Египет']);
  });

  it('never gives the model a stand-in of a scheduled flight, on any live sample', () => {
    for (const tour of TOURS) {
      const contents = contentsOf(tour);
      const read = JSON.stringify([
        packageItemsForAi(contents.items ?? []),
        flightsForAi(contents.there),
        flightsForAi(contents.back),
      ]);

      expect(read, tour).not.toMatch(/GDS|TUDA|OBRATNO|Регулярн/iu);
    }
    expect(packageItemsForAi(contentsOf('kompas.gds-bishkek-antalya').items!)).toContain(
      'трансфер аэропорт - отель - аэропорт',
    );
  });

  it('tells the flights there and back on short lines: the airports, the terminal, the next day, the baggage, never the seats of the monitor', () => {
    const block = contentsOf('kompas.block-almaty-phuket');
    expect(flightsForAi(block.there)).toEqual([
      {
        date: '2026-12-21',
        flight: 'VSV 5229',
        airline: 'Sunday Airlines',
        aircraft: null,
        departs: '02:00, Алматы, аэропорт ALA, терминал T2',
        arrives: '11:00, Пхукет, аэропорт HKT',
        duration: '7 ч',
        baggage: 'багаж 23 кг, ручная кладь 5 кг',
      },
    ]);
    // The star of the supplier stays in the data of the manager, the model and the customer do not get it.
    expect(contentsOf('kompas.regular-bishkek-sharjah').back?.[0]?.number).toBe('G9312*');
    expect(flightsForAi(contentsOf('kompas.regular-bishkek-sharjah').back)?.[0]).toMatchObject({
      flight: 'G9312',
      airline: 'Air Arabia Pjsc Sharjah',
      arrives: '03:25 следующего дня, Бишкек, аэропорт Манас (FRU)',
    });
    expect(flightsForAi(contentsOf('crystalbay.almaty-phuquoc').there)?.[0]).toMatchObject({
      departs: '01:00, Алматы, аэропорт Almaty International Airport (ALA)',
    });
    // The monitor says no seats on a scheduled flight the price sells (GDS Almaty — Bangkok).
    expect(flightsForAi(contentsOf('kompas.gds-almaty-bangkok').back)?.[0]).not.toHaveProperty(
      'seats',
    );
    expect(flightsForAi(contentsOf('kompas.gds-almaty-bangkok').there)).toBeNull();
    expect(flightsForAi(contentsOf('kompas.gds-almaty-bangkok').back)?.[0]).toMatchObject({
      flight: 'KC932',
      baggage: 'багаж 20 кг',
    });
  });

  it('tells the aircraft and how long each flight is, by the zones of its airports (stage 10, part 51)', () => {
    const sharjah = contentsOf('kompas.regular-bishkek-sharjah');
    expect(flightsForAi(sharjah.there)?.[0]).toMatchObject({
      aircraft: 'Airbus-320',
      duration: '4 ч 40 мин',
    });
    expect(flightsForAi(sharjah.back)?.[0]).toMatchObject({
      aircraft: 'Airbus-320',
      duration: '4 ч',
    });
    expect(flightsForAi(contentsOf('kompas.block-almaty-phuket').back)?.[0]).toMatchObject({
      duration: '7 ч 40 мин',
    });
    // A name of the supplier in letters of both cases stays as it is.
    expect(flightsForAi(contentsOf('crystalbay.almaty-phuquoc').there)?.[0]?.aircraft).toBe(
      'Boeing 737-900 Max 9',
    );
  });

  it('tells a change between the flights of a way, never between the flights of a day to choose from (stage 10, part 51)', () => {
    const point = (code: string, time: string) => ({
      town: null,
      airport: null,
      code,
      terminal: null,
      time,
    });
    const first = {
      date: '2026-12-14',
      number: 'FZ 1690',
      airline: null,
      aircraft: null,
      departure: point('BSZ', '05:55'),
      arrival: point('DXB', '08:55'),
      arrivalDayShift: 0,
      seats: 'unknown' as const,
      baggageKg: null,
      handBaggageKg: null,
    };
    const second = {
      ...first,
      number: 'FZ 1559',
      departure: point('DXB', '10:40'),
      arrival: point('MLE', '15:50'),
    };

    const way = flightsForAi([first, second]);
    // BSZ, the code the supplier gives Manas, is told to the client as Manas with its IATA code.
    expect(way?.[0]?.departs).toBe('05:55, аэропорт Манас (FRU)');
    expect(way?.[0]).toMatchObject({
      flight: 'FZ 1690',
      duration: '5 ч',
      connection: 'пересадка: аэропорт DXB, ожидание 1 ч 45 мин',
    });
    expect(way?.[1]).toMatchObject({ flight: 'FZ 1559', duration: '4 ч 10 мин' });
    expect(way?.[1]).not.toHaveProperty('connection');
    expect(flightOptionsForAi([first, second])?.some((one) => 'connection' in one)).toBe(false);
    expect(flightOptionsForAi(null)).toBeNull();
  });

  it('takes a way the monitor told nothing of from the draft, and says so (stage 10, part 51)', () => {
    const sharjah = contentsOf('kompas.regular-bishkek-sharjah');
    const draft = { there: sharjah.back, back: sharjah.there };
    const nothing = { there: null, back: null };

    expect(flightsTold(sharjah)).toBe(true);
    expect(flightsTold({ ...sharjah, there: null })).toBe(false);
    expect(flightsTold({ ...sharjah, there: null, thereOptions: sharjah.there! })).toBe(true);

    expect(withDraftFlights(sharjah, draft)).toEqual({
      flights: { there: sharjah.there, back: sharjah.back },
      note: null,
    });
    expect(withDraftFlights(nothing, undefined)).toEqual({ flights: nothing, note: null });
    const both = withDraftFlights(nothing, draft);
    expect(both.flights).toEqual(draft);
    expect(both.note).toBe(draftFlightNote(true, true));
    const there = withDraftFlights({ there: null, back: sharjah.back }, draft);
    expect(there.flights).toEqual({ there: sharjah.back, back: sharjah.back });
    expect(there.note).toMatch(/^Рейс туда — регулярного расписания на сейчас/u);
    // The flights a regular flight was priced with (stage 10, part 60): named with the price.
    expect(withDraftFlights(nothing, draft, true).note).toBe(DRAFT_PRICED_FLIGHT_NOTE);
    expect(withDraftFlights(sharjah, draft, true).note).toBeNull();

    expect(draftFlightNote(true, true)).toBe(
      'Рейсы туда и обратно — регулярного расписания на сейчас, по данным бронирования туроператора: назови номер и время, а окончательно рейс подтвердит менеджер; багаж такого рейса не указан — его уточнит менеджер.',
    );
    expect(draftFlightNote(false, true)).toMatch(/^Рейс обратно — /u);
  });

  it('takes the time of the flight there, else the times of the tour', () => {
    const block = contentsOf('kompas.block-almaty-phuket');

    expect(departureTimesForAi(block.there, ['01:40'])).toEqual(['02:00']);
    expect(departureTimesForAi(null, ['01:40', '22:30'])).toEqual(['01:40', '22:30']);
    expect(departureTimesForAi(null, undefined)).toBeNull();
    expect(departureTimesForAi([], [])).toBeNull();
  });

  it('tells the days in the hotel only when they are not the days of the flights', () => {
    const hotel = (dateFrom: string, dateTo: string): PackageItem => ({
      kind: 'hotel',
      name: 'Hotel',
      dateFrom,
      dateTo,
      url: null,
      stopped: false,
    });

    expect(
      hotelDatesForAi('2026-12-20', { checkOut: '2026-12-27' }, [
        hotel('2026-12-21', '2026-12-27'),
      ]),
    ).toEqual({ hotel_check_in: '2026-12-21', hotel_check_out: null });
    expect(
      hotelDatesForAi('2026-12-20', { checkOut: '2026-12-27', hotelCheckIn: '2026-12-21' }, null),
    ).toEqual({ hotel_check_in: '2026-12-21', hotel_check_out: null });
    expect(
      hotelDatesForAi('2026-12-20', { checkOut: '2026-12-27' }, [
        hotel('2026-12-20', '2026-12-26'),
      ]),
    ).toEqual({ hotel_check_in: null, hotel_check_out: '2026-12-26' });
    expect(hotelDatesForAi('2026-12-20', {}, [hotel('2026-12-20', '2026-12-26')])).toEqual({
      hotel_check_in: null,
      hotel_check_out: null,
    });
    // A package of two hotels: the days of the first one are not the stay.
    expect(
      hotelDatesForAi('2026-12-20', { checkOut: '2026-12-27' }, [
        hotel('2026-12-21', '2026-12-23'),
        hotel('2026-12-23', '2026-12-27'),
      ]),
    ).toEqual({ hotel_check_in: null, hotel_check_out: null });
  });

  it('writes out the price of an extra as the price of the tour, the required ones first', () => {
    expect(paidExtrasForAi(contentsOf('kompas.block-almaty-phuket').extras)?.[0]).toEqual({
      name: 'VIP-услуги в аэропорту Алматы МЕЖДУНАРОДНЫЕ рейсы - ВЫЛЕТ',
      group: 'VIP-услуга',
      price: '421 USD',
      price_kgs: '≈ 36 838 сом',
      required: false,
    });
    const extra = (name: string, required: boolean): PaidExtra => ({
      group: 'Другое',
      name,
      title: name,
      price: 1_234.5,
      currency: 'EUR',
      priceKgs: null,
      required,
      dateFrom: null,
      dateTo: null,
      url: null,
    });
    const many = Array.from({ length: 20 }, (_, index) =>
      extra(`TR: Extra ${index}`, index === 15),
    );
    const read = paidExtrasForAi(many)!;
    expect(read).toHaveLength(PAID_EXTRAS_FOR_AI);
    expect(read[0]).toEqual({
      name: 'Extra 15',
      group: 'Другое',
      price: '1 235 EUR',
      price_kgs: null,
      required: true,
    });
    expect(paidExtrasForAi(null)).toBeNull();
    expect(paidExtrasForAi([])).toBeNull();
  });

  it('says what the tour includes with the meal, without the meal for a package without the hotel', () => {
    const items = contentsOf('kompas.gds-bishkek-antalya').items!;

    expect(includesOfItems(items, 'ROOM ONLY')).toBe(
      'авиаперелёт туда и обратно, эконом-класс, трансфер аэропорт - отель - аэропорт, проживание, медицинская страховка: Turkey (15000 EUR) Сакбол, питание Room Only',
    );
    expect(
      includesOfItems(
        items.filter((item) => item.kind === 'flight'),
        'AI',
      ),
    ).toBe('авиаперелёт туда и обратно, эконом-класс');
  });
});
