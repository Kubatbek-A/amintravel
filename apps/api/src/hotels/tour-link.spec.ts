import { describe, expect, it } from 'vitest';
import { kompasPageSlugs, kompasTourUrl } from './tour-link.js';

describe('the link to a tour at Kompas (stage 6, part 5c)', () => {
  it('reads the slugs of the page of a hotel', () => {
    expect(
      kompasPageSlugs(
        'https://kompastour.com/kg/rus/country/vietnam/fukuok/the_palmy_phuquoc_resort_spa/',
      ),
    ).toEqual({
      countrySlug: 'vietnam',
      resortSlug: 'fukuok',
      hotelSlug: 'the_palmy_phuquoc_resort_spa',
    });
    expect(kompasPageSlugs('https://kompastour.com/kg/rus/country/vietnam/')).toBeUndefined();
    expect(kompasPageSlugs('nope')).toBeUndefined();
  });

  it('builds the link in the form the site uses, from the ids of the offer', () => {
    const url = kompasTourUrl({
      site: 'https://kompastour.com',
      countrySlug: 'vietnam',
      hotelSlug: 'phu_quoc_center_hotel',
      departureId: '912',
      countryId: '32',
      hotelId: '52482',
      currencyId: '11',
      tourId: '0x1a2b',
      checkIn: '2026-12-01',
      nights: 7,
      adults: 2,
      childrenAges: [4],
      departureName: 'Бишкек',
    });

    expect(url).toBe(
      'https://kompastour.com/kg/rus/tours/vietnam/phu_quoc_center_hotel/?tours_from_id=912&tours_to_id=32&night_from=7&night_to=7&person_str=2+%D0%B2%D0%B7%D1%80.%2B1+%D1%80%D0%B5%D0%B1.&ages=4&tours_date_from=01.12.2026&tours_date_to=01.12.2026&stars=&agent_id=0&hotel%5B0%5D=52482&currency=11&price_from=&price_to=&tour_id=0x1a2b&town_from_name=%D0%91%D0%B8%D1%88%D0%BA%D0%B5%D0%BA',
    );
    const params = new URL(url).searchParams;
    expect(params.get('person_str')).toBe('2 взр.+1 реб.');
    expect(params.get('hotel[0]')).toBe('52482');
  });

  it('leaves out the currency and the tour when they are not known (a hotel of the other supplier)', () => {
    const url = kompasTourUrl({
      site: 'https://kompastour.com',
      countrySlug: 'china',
      hotelSlug: 'sunny_bay_resort',
      departureId: '912',
      countryId: '6',
      hotelId: '9001',
      checkIn: '2026-12-01',
      nights: 10,
      adults: 3,
      childrenAges: [],
      departureName: 'Бишкек',
    });
    const params = new URL(url).searchParams;

    expect(url.startsWith('https://kompastour.com/kg/rus/tours/china/sunny_bay_resort/?')).toBe(
      true,
    );
    expect(params.get('person_str')).toBe('3 взр.');
    expect(params.get('ages')).toBe('');
    expect(params.has('currency')).toBe(false);
    expect(params.has('tour_id')).toBe(false);
    expect(params.get('night_to')).toBe('10');
  });
});
