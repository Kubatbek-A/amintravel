import type { FlightLeg } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  arrivalCity,
  arrivalElsewhere,
  arrivalWords,
  OWN_AIRPORT_CITIES,
  tourCity,
} from './arrival.js';

/** A flight there landing at `code` in `town`. */
const landing = (code: string | null, town: string | null): FlightLeg => ({
  date: '2026-12-18',
  number: 'G9 561',
  airline: 'Air Arabia',
  aircraft: null,
  departure: { town: 'Бишкек', airport: null, code: 'FRU', terminal: null, time: '04:10' },
  arrival: { town, airport: null, code, terminal: null, time: '06:55' },
  arrivalDayShift: 0,
  seats: 'yes',
  baggageKg: null,
  handBaggageKg: null,
});
const city = (name: string) => OWN_AIRPORT_CITIES.find((one) => one.names.includes(name)) ?? null;

describe('the city of a tour of SAMO by its name (stage 10, part 17)', () => {
  it('reads «<code>: <city> из <city>», with no code too', () => {
    expect(tourCity('AE: Шарджа из Бишкека (Air Arabia)')).toBe('Шарджа');
    expect(tourCity('AE: Шарджа из Бишкека (GDS: Air Arabia)')).toBe('Шарджа');
    expect(tourCity('Санья из Алматы (BLOCK: Air Astana)')).toBe('Санья');
    expect(tourCity('AE: Рас-эль-Хайма из Алматы (GDS: Flydubai)')).toBe('Рас-эль-Хайма');
    expect(tourCity('Экскурсионный тур')).toBeUndefined();
    expect(tourCity(undefined)).toBeUndefined();
  });
});

describe('the city a tour lands in (stage 10, part 17)', () => {
  it('takes the code of the airport of the last flight there first, then its town', () => {
    expect(arrivalCity([landing('SHJ', null)], undefined)).toBe(city('Шарджа'));
    expect(arrivalCity([landing(null, 'Sharjah')], undefined)).toBe(city('Шарджа'));
    // A change of planes: the last flight there.
    expect(arrivalCity([landing('DXB', 'Дубай'), landing('AUH', null)], undefined)).toBe(
      city('Абу-Даби'),
    );
    // The flights win over the name of the tour.
    expect(arrivalCity([landing('AUH', 'Абу-Даби')], 'AE: Шарджа из Бишкека (Air Arabia)')).toBe(
      city('Абу-Даби'),
    );
  });

  it('takes the name of the tour without flights, or with a flight of neither code nor town', () => {
    expect(arrivalCity(undefined, 'AE: Шарджа из Бишкека (Air Arabia)')).toBe(city('Шарджа'));
    expect(arrivalCity(null, 'AE: Дубай из Бишкека (BLOCK: Flydubai)')).toBe(city('Дубай'));
    expect(arrivalCity([landing(null, null)], 'AE: Шарджа из Бишкека (Air Arabia)')).toBe(
      city('Шарджа'),
    );
  });

  it('knows no city out of the list: an airport of a resort nearby is not one', () => {
    expect(arrivalCity([landing('AYT', 'Анталья')], undefined)).toBeUndefined();
    expect(
      arrivalCity(undefined, 'TR: Анталья из Бишкека (GDS: Pegasus Airlines)'),
    ).toBeUndefined();
    expect(arrivalCity(undefined, 'HN: Санья из Алматы (BLOCK: Air Astana)')).toBeUndefined();
    expect(arrivalCity(undefined, undefined)).toBeUndefined();
  });
});

describe('a tour that lands away from the city of its hotel (stage 10, part 17)', () => {
  const sharjah = city('Шарджа')!;
  const dubai = city('Дубай')!;

  it('is one between two different cities of the list, the hotel by its resort, else by the place of the list', () => {
    expect(arrivalElsewhere(['Abu Dhabi', 'Абу-Даби'], sharjah)).toBe(sharjah);
    expect(arrivalElsewhere(['Абу Даби', null], sharjah)).toBe(sharjah);
    expect(arrivalElsewhere(['Deira', 'Дубай'], sharjah)).toBe(sharjah);
    expect(arrivalElsewhere(['Ras Al Khaimah', 'ОАЭ'], dubai)).toBe(dubai);
    expect(arrivalWords(sharjah)).toBe('прилёт в Шарджу — трансфер уточнит менеджер');
    expect(arrivalWords(dubai)).toBe('прилёт в Дубай — трансфер уточнит менеджер');
  });

  it('is none in the same city, a city out of the list, or one not known', () => {
    expect(arrivalElsewhere(['Sharjah', 'Шарджа'], sharjah)).toBeUndefined();
    expect(arrivalElsewhere(['Deira', 'Дубай'], dubai)).toBeUndefined();
    expect(arrivalElsewhere(['Jumeirah', 'Дубай'], dubai)).toBeUndefined();
    expect(arrivalElsewhere(['Аджман', 'ОАЭ'], sharjah)).toBeUndefined();
    expect(arrivalElsewhere(['Кемер', 'Кемер'], undefined)).toBeUndefined();
    expect(arrivalElsewhere(['Abu Dhabi', 'Абу-Даби'], undefined)).toBeUndefined();
    expect(arrivalElsewhere([null, undefined], sharjah)).toBeUndefined();
  });
});
