import type { PackageItem } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { airlineNamedIn } from './airlines.js';
import { commonIncludes, includedPoints, includesLine, includesWords } from './list-includes.js';
import { airlineOf } from './offer-list.js';

const line = (kind: PackageItem['kind'], name: string): PackageItem => ({
  kind,
  name,
  dateFrom: null,
  dateTo: null,
  url: null,
  stopped: false,
});

/** Kompas, «TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS» (25.11). */
const KOMPAS = [
  line('flight', 'Алматы -> Пхукет, ECONOM'),
  line('transfer', 'Трансфер: Th: Group: A/P Phuket - Hotel Phuket.'),
  line('hotel', 'Ramada By Wyndham Phuket Deevana'),
  line('insurance', 'Таиланд, Thailand Халык - OCT'),
  line('excursion', 'Экскурсии: TH: Discovery Tour'),
  line('fee', 'Туркод'),
  line('transfer', 'Трансфер: Th: Group: Hotel Phuket - A/P Phuket.'),
  line('flight', 'Пхукет -> Алматы, ECONOM'),
];
/** Crystal Bay, «Almaty Phuket Regular» (25.11): the flight there, the hotel, the flight back. */
const CRYSTAL_BAY = [
  line('flight', 'GDS TUDA -> GDS OBRATNO'),
  line('hotel', 'Ramada By Wyndham Phuket Deevana'),
  line('flight', 'GDS OBRATNO -> GDS TUDA'),
];

describe('what a tour includes, in a customer’s words (stage 10, part 32a)', () => {
  it('names the kinds of the lines of the package in one order, the tour code left out', () => {
    expect(includesWords(KOMPAS)).toEqual([
      'перелёт',
      'групповой трансфер',
      'страховка',
      'экскурсия',
      'проживание',
    ]);
    expect(includesWords(CRYSTAL_BAY)).toEqual(['перелёт', 'проживание']);
    expect(includesWords([line('transfer', 'Трансфер: TR: Ind: a/p AYT - hotel')])).toEqual([
      'индивидуальный трансфер',
    ]);
    expect(includesWords([line('transfer', 'Трансфер аэропорт - отель')])).toEqual(['трансфер']);
  });

  it('says nothing when the supplier said nothing or only its service lines', () => {
    expect(includesWords(null)).toBeNull();
    expect(includesWords(undefined)).toBeNull();
    expect(includesWords([])).toBeNull();
    expect(includesWords([line('fee', 'Туркод'), line('service', 'Виза: Египет')])).toBeNull();
  });

  it('writes a line of a variant and the points of the block of the whole list (stage 10, part 39)', () => {
    const say = (word: string) => (word === 'перелёт' ? 'авиаперелёт' : word);
    expect(includesLine(['перелёт', 'проживание'])).toBe('✅ входит: перелёт, проживание');
    // The order of the managers' sample: the flight with its airline, the stay, the transfer, the
    // insurance, the excursion; a word of a service of the package later — after them.
    expect(
      includedPoints(
        ['перелёт', 'групповой трансфер', 'страховка', 'экскурсия', 'проживание', 'ужин'],
        'Air Astana, эконом',
        say,
      ),
    ).toEqual([
      '✈️ авиаперелёт Air Astana, эконом',
      '🏨 проживание',
      '🚗 групповой трансфер',
      '➕ страховка',
      '🗺️ экскурсия',
      '➕ ужин',
    ]);
    expect(includedPoints(['перелёт', 'проживание'], '', say)).toEqual([
      '✈️ авиаперелёт',
      '🏨 проживание',
    ]);
    // No flight in the package, the airline known: its line first, as the head had it.
    expect(includedPoints(['проживание', 'трансфер'], 'Air Astana', say)).toEqual([
      '✈️ Air Astana',
      '🏨 проживание',
      '🚗 трансфер',
    ]);
  });

  it('finds the words every variant has, the same; none when one has none or they differ', () => {
    const one = ['перелёт', 'проживание'];
    expect(commonIncludes(['a', 'b'], { a: one, b: [...one] })).toEqual(one);
    expect(commonIncludes(['a', 'b'], { a: one })).toBeUndefined();
    expect(commonIncludes(['a', 'b'], { a: one, b: ['перелёт'] })).toBeUndefined();
    expect(commonIncludes(['a'], undefined)).toBeUndefined();
    expect(commonIncludes([], {})).toBeUndefined();
  });
});

describe('the airline a tour names (stage 10, part 32a: the names of the task, all live)', () => {
  it('reads it after «а/к», without the kind of the flight and a note in brackets', () => {
    expect(
      airlineOf('TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS'),
    ).toBe('Air Astana');
    expect(
      airlineOf(
        'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      ),
    ).toBe('Sunday Airlines');
    expect(
      airlineOf('TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block'),
    ).toBe('Air Astana');
    expect(
      airlineOf(
        'TH: Курорты Андаманского моря из Алматы (Пхукет) а/к Air Astana Charter (my seat, business class)',
      ),
    ).toBe('Air Astana');
    expect(
      airlineOf(
        'TH: Курорты Сиамского залива, Бангкок из Алматы (прилет в Бангкок) а/к Air Astana GDS +1',
      ),
    ).toBe('Air Astana');
  });

  it('leaves out a note after a dash or a comma, and a kind of a flight alone', () => {
    expect(airlineOf('TH: Пхукет а/к Air Astana - раннее заселение')).toBe('Air Astana');
    expect(airlineOf('TH: а/к Air Astana GDS, Fix')).toBe('Air Astana');
    expect(airlineOf('TH: Пхукет а/к GDS')).toBeUndefined();
  });

  it('keeps the forms of before and names none where the tour names none', () => {
    expect(airlineOf('AE: Шарджа из Бишкека (Air Arabia)')).toBe('Air Arabia');
    expect(airlineOf('AE: Дубай из Бишкека (GDS: Flydubai)')).toBe('Flydubai');
    expect(airlineOf('Almaty Phuket Regular')).toBeUndefined();
    expect(airlineOf('VN: Фукуок из Бишкека (BLOCK)')).toBeUndefined();
  });
});

describe('the airline the model names for a variant (stage 10, part 32a)', () => {
  it('is taken when the tour or its flights name it, in any spelling', () => {
    const tour = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS';
    expect(airlineNamedIn('Air Astana', [tour])).toBe('Air Astana');
    expect(airlineNamedIn('air astana', [tour])).toBe('Air Astana');
    expect(airlineNamedIn('Air Astana', ['UZ: Ташкент из Алматы (Soft Block: AirAstana)'])).toBe(
      'Air Astana',
    );
    expect(airlineNamedIn('SCAT', ['HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение'])).toBe(
      'SCAT',
    );
    expect(airlineNamedIn('Air Astana', ['Almaty Phuket Regular', 'AIR ASTANA'])).toBe(
      'Air Astana',
    );
  });

  it('is not taken when it is not a known airline: a service word, a resort, a city, a note', () => {
    const tour =
      'TH: Курорты Андаманского моря из Алматы (Пхукет) а/к Air Astana Charter (my seat, business class)';
    for (const word of ['Charter', 'Air', 'Пхукет', 'Алматы', 'business class', 'my seat']) {
      expect(airlineNamedIn(word, [tour])).toBeUndefined();
    }
    for (const word of ['Regular', 'Phuket', 'Almaty']) {
      expect(airlineNamedIn(word, ['Almaty Phuket Regular'])).toBeUndefined();
    }
  });

  it('leaves an unknown airline of the tour to the code: the list shows it all the same', () => {
    // Stage 10, part 34c: Sunday Airlines is a known one now.
    const tour = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Almaty Avia block';
    expect(airlineNamedIn('Almaty Avia', [tour])).toBeUndefined();
    expect(airlineOf(tour)).toBe('Almaty Avia');
  });

  it('is not taken when nothing of the variant names it, or it is too short to tell', () => {
    expect(airlineNamedIn('Air Astana', ['Almaty Phuket Regular'])).toBeUndefined();
    expect(airlineNamedIn('Flydubai', ['AE: Шарджа из Бишкека (Air Arabia)'])).toBeUndefined();
    expect(airlineNamedIn('KC', ['KC 563'])).toBeUndefined();
    expect(airlineNamedIn('  ', ['Air Astana'])).toBeUndefined();
    expect(airlineNamedIn('Air Astana', [null, undefined])).toBeUndefined();
  });
});
