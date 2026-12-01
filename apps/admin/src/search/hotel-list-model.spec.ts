import type { PanelHotelListItem } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { filterHotels, hotelLine, indexHotels } from './hotel-list-model.js';

const AT = [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01', hotelExternalId: '1' }];
const hotel = (name: string, fields: Partial<PanelHotelListItem> = {}): PanelHotelListItem => ({
  key: `k:${name}`,
  name,
  stars: '4*',
  resort: 'Фукуок',
  aliases: [],
  agency: null,
  at: AT,
  ...fields,
});

const LIST = indexHotels([
  hotel('Wyndham Grand Phu Quoc', { agency: 'first' }),
  hotel('TTC Lotus'),
  hotel('Sea Star', { aliases: ['Морская звезда'] }),
]);
const names = (text: string) => filterHotels(LIST, text).map((one) => one.name);

describe('the list of hotels of the form', () => {
  it('keeps every hotel in its order for a request without words', () => {
    const all = ['Wyndham Grand Phu Quoc', 'TTC Lotus', 'Sea Star'];

    expect(names('')).toEqual(all);
    expect(names('  отель 5* ')).toEqual(all);
  });

  it('narrows by the beginnings of the words of a name, without regard to case', () => {
    expect(names('lot')).toEqual(['TTC Lotus']);
    expect(names('PHU gra')).toEqual(['Wyndham Grand Phu Quoc']);
    expect(names('otus')).toEqual([]);
  });

  it('reads a Cyrillic word in Latin letters too, and finds another name of a hotel', () => {
    expect(names('виндхам')).toEqual(['Wyndham Grand Phu Quoc']);
    expect(names('лотус')).toEqual(['TTC Lotus']);
    expect(names('морская')).toEqual(['Sea Star']);
  });

  it('writes a hotel as its name, stars and resort, those known', () => {
    expect(hotelLine({ name: 'TTC Lotus', stars: '4*', resort: 'Фукуок' })).toBe(
      'TTC Lotus, 4*, Фукуок',
    );
    expect(hotelLine({ name: 'Sea Star', stars: null, resort: '' })).toBe('Sea Star');
  });
});
