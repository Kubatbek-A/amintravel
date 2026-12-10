import type { FlightLeg } from '@amin/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import {
  canonicalAirline,
  flightAirline,
  flightsAirline,
  forgetAirlines,
  knownAirline,
  rememberAirlines,
} from './airlines.js';
import { airlineOf } from './offer-list.js';

/*
 * The airlines of the tours (stage 10, part 24: the agency's task 8 of 23.11 — «AE: Шарджа из
 * Бишкека (Air Arabia)» had no airline in the list).
 */

const leg = (airline: string | null): FlightLeg => ({
  date: '2027-01-17',
  number: 'G9 313',
  airline,
  aircraft: null,
  departure: { town: null, airport: null, code: null, terminal: null, time: '04:10' },
  arrival: { town: null, airport: null, code: 'SHJ', terminal: null, time: '07:35' },
  arrivalDayShift: 0,
  seats: 'yes',
  baggageKg: null,
  handBaggageKg: null,
});

describe('the airlines of the tours (stage 10, part 24)', () => {
  afterEach(() => forgetAirlines());

  it('takes a name in brackets without a tag for an airline only when it is a known one', () => {
    expect(airlineOf('AE: Шарджа из Бишкека (Air Arabia)')).toBe('Air Arabia');
    expect(airlineOf('AE: Шарджа из Бишкека (AIR ARABIA) - раннее заселение')).toBe('Air Arabia');
    expect(airlineOf('TR: Анталья из Бишкека (Pegasus)')).toBe('Pegasus Airlines');
    expect(airlineOf('TR: Анталья (Кемер)')).toBeUndefined();
    expect(airlineOf('HN: Санья из Бишкека (раннее заселение)')).toBeUndefined();
    expect(airlineOf('VN: Фукуок из Бишкека (BLOCK)')).toBeUndefined();
    // The tagged ones, as before.
    expect(airlineOf('AE: Дубай из Бишкека (GDS: Flydubai)')).toBe('Flydubai');
    expect(knownAirline('FLY ARYSTAN')).toBe('FlyArystan');
  });

  it('takes a name the flights of a supplier gave, remembered, and forgets it', () => {
    // Stage 10, part 34c: Sunday Airlines is a known one now — a name of the flights only here.
    const tour = 'XX: Город из Бишкека (Almaty Avia)';
    expect(airlineOf(tour)).toBeUndefined();

    rememberAirlines({ there: [leg('ALMATY AVIA JSC')], back: null });

    expect(airlineOf(tour)).toBe('Almaty Avia');
    expect(knownAirline('Alm')).toBeUndefined();
    forgetAirlines();
    expect(airlineOf(tour)).toBeUndefined();
  });

  it('names the flights of SCAT as the customer reads them: Sunday Airlines (stage 10, part 34c)', () => {
    expect(flightAirline('SUNDAY AIRLINES LLC')).toBe('Sunday Airlines');
    expect(flightAirline('SUNDAY AIRLINES')).toBe('Sunday Airlines');
    expect(airlineOf('XX: Город из Алматы (Sunday Airlines)')).toBe('Sunday Airlines');
  });

  it('names the airline of the flights there as the customer reads it — one, else none', () => {
    expect(flightAirline('AIR ARABIA PJSC SHARJAH')).toBe('Air Arabia');
    expect(flightAirline('AIR ARABIA ABU DHABI')).toBe('Air Arabia Abu Dhabi');
    expect(flightAirline('EVAL AIR')).toBe('Eval Air');
    expect(flightAirline(null)).toBeUndefined();
    expect(flightsAirline({ there: [leg('AIR ARABIA PJSC SHARJAH')] })).toBe('Air Arabia');
    expect(
      flightsAirline({ there: null, thereOptions: [leg('Air Arabia'), leg('AIR ARABIA PJSC')] }),
    ).toBe('Air Arabia');
    expect(flightsAirline({ there: [leg('Air Arabia'), leg('Flydubai')] })).toBeUndefined();
    expect(flightsAirline({ there: [leg(null)] })).toBeUndefined();
    expect(flightsAirline({ there: null })).toBeUndefined();
  });

  it('takes no place in brackets for an airline — a short known name, a word of a remembered one', () => {
    rememberAirlines({ there: [leg('ALMATY AVIA'), leg('HAINAN AIRLINES')], back: null });

    expect(airlineOf('HN: Санья из Бишкека (Hainan)')).toBeUndefined();
    expect(airlineOf('TH: Пхукет из Алматы (Bangkok)')).toBeUndefined();
    expect(airlineOf('VN: Нячанг из Бишкека (Vietnam)')).toBeUndefined();
    expect(airlineOf('KZ: Тур из Бишкека (Almaty)')).toBeUndefined();
    expect(airlineOf('HN: Санья из Бишкека (Hainan Airlines)')).toBe('Hainan Airlines');
  });
});

describe('one spelling of an airline in a dialogue (stage 10, part 93)', () => {
  it('names FlyDubai, flydubai, FLYDUBAI and FZ alike, as KNOWN_AIRLINES does', () => {
    for (const said of ['FlyDubai', 'flydubai', 'FLYDUBAI', 'Fly Dubai', 'FZ', 'fz']) {
      expect([said, canonicalAirline(said)]).toEqual([said, 'Flydubai']);
    }
    expect(canonicalAirline('Jeju Air')).toBe('Jeju Air');
    expect(airlineOf('AE: Дубай из Бишкека (BLOCK: FlyDubai)')).toBe('Flydubai');
    expect(airlineOf('AE: Дубай из Бишкека (BLOCK: FLYDUBAI)')).toBe('Flydubai');
    expect(airlineOf('AE: Дубай из Бишкека а/к flydubai GDS')).toBe('Flydubai');
    expect(airlineOf('AE: Дубай из Бишкека (FZ)')).toBeUndefined();
    expect(flightAirline('FZ')).toBe('Flydubai');
    expect(flightAirline('FLYDUBAI')).toBe('Flydubai');
  });
});
