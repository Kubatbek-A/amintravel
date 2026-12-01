import { describe, expect, it } from 'vitest';
import {
  hotelNameHas,
  hotelNameWords,
  hotelQuerySpellings,
  hotelQueryWords,
  latinSpellings,
  normalizeName,
} from './hotel-names.js';

/** Whether a hotel of these names has every word of the request, as the list of the form reads it. */
const has = (names: string[], request: string) =>
  hotelNameHas(names.map(hotelNameWords), hotelQuerySpellings(request));

describe('the names of hotels', () => {
  it('compares names without case, extra spaces and «ё»', () => {
    expect(normalizeName('  Алёна   Resort ')).toBe('алена resort');
  });

  it('reads the words that tell the hotel: no empty words, no stars', () => {
    expect(hotelNameWords('Rixos Premium Belek Hotel 5*')).toEqual(['rixos', 'premium', 'belek']);
    expect(hotelQueryWords('отель Риксос 5 *')).toEqual(['риксос']);
  });

  it('spells a Cyrillic word in Latin letters, and leaves a Latin one as it is', () => {
    expect(latinSpellings('виндхам')).toContain('wyndham');
    expect(latinSpellings('риксос')).toContain('rixos');
    expect(latinSpellings('lotus')).toEqual(['lotus']);
    expect(hotelQuerySpellings('Лотус')).toEqual([['лотус', 'lotus']]);
  });

  it('finds a hotel by the beginnings of its words, Latin or Cyrillic, in any of its names', () => {
    expect(has(['Wyndham Garden Phu Quoc'], 'виндхам')).toBe(true);
    expect(has(['TTC Lotus'], 'lot')).toBe(true);
    expect(has(['TTC Lotus'], 'LOTUS ttc')).toBe(true);
    expect(has(['TTC Lotus'], 'otus')).toBe(false);
    expect(has(['Sea Star', 'Морская звезда'], 'морская')).toBe(true);
  });

  it('wants every word in one name, and takes a request without words as every hotel', () => {
    expect(has(['Sea Star', 'Lotus'], 'sea lotus')).toBe(false);
    expect(has(['Sea Star'], 'отель 5*')).toBe(true);
    expect(has([], '')).toBe(true);
  });
});
