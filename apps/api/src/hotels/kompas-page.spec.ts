import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { kompasPageUrlOf, kompasSitemapHotels, parseKompasHotelPage } from './kompas-page.js';

const FIXTURES = path.resolve(import.meta.dirname, '../../test/fixtures/kompas');
const PAGE = readFileSync(path.join(FIXTURES, 'hotel-page.html'), 'utf8');
const SITEMAP = readFileSync(path.join(FIXTURES, 'sitemap.xml'), 'utf8');

describe('the page of a hotel at Kompas (stage 6, part 5c)', () => {
  it('finds the page of a hotel in the link of a price of Kompas, in the locale of Kyrgyzstan', () => {
    expect(
      kompasPageUrlOf(
        'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
      ),
    ).toBe('https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/');
    expect(
      kompasPageUrlOf('https://kompastour.com/kz/rus/country/china/hainan/tianze_beach_resort'),
    ).toBe('https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/');
    expect(
      kompasPageUrlOf(
        'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/x/',
        'http://127.0.0.1:4000',
      ),
    ).toBe('http://127.0.0.1:4000/kg/rus/country/uae/sharjah/x/');
    for (const bad of [
      undefined,
      'https://other.example/hotel_redirect.php?redirect_url=/uae/sharjah/x/',
      'https://kompastour.com/hotel_redirect.php?redirect_url=https://evil.example/',
      'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/x/../y/',
      'https://kompastour.com/tours/1288',
      'javascript:alert(1)',
    ]) {
      expect(kompasPageUrlOf(bad)).toBeUndefined();
    }
  });

  it('reads the pages of the hotels of the site map, and nothing else', () => {
    expect(kompasSitemapHotels(SITEMAP)).toEqual([
      {
        url: 'https://kompastour.com/kg/rus/country/china/hainan/sunny_bay_resort/',
        countrySlug: 'china',
        resortSlug: 'hainan',
        slug: 'sunny_bay_resort',
      },
      {
        url: 'https://kompastour.com/kg/rus/country/china/hainan/blue_lagoon_hotel/',
        countrySlug: 'china',
        resortSlug: 'hainan',
        slug: 'blue_lagoon_hotel',
      },
      {
        url: 'https://kompastour.com/kg/rus/country/turkey/kemer/sunny_bay_resort/',
        countrySlug: 'turkey',
        resortSlug: 'kemer',
        slug: 'sunny_bay_resort',
      },
      {
        url: 'https://kompastour.com/kg/rus/country/vietnam/fukuok/the_palmy_phuquoc_resort_spa/',
        countrySlug: 'vietnam',
        resortSlug: 'fukuok',
        slug: 'the_palmy_phuquoc_resort_spa',
      },
    ]);
    expect(kompasSitemapHotels('<urlset></urlset>')).toEqual([]);
  });

  it('reads the name, the stars, the address, the description and the photos of the page', () => {
    const page = parseKompasHotelPage(PAGE)!;

    expect(page.name).toBe('Sunny Bay Resort');
    expect(page.stars).toBe(4);
    expect(page.address).toBe('12, Coast Road, Sanya Bay');
    expect(page.description).toContain(
      'Курортный отель Sunny Bay Resort расположен в заливе Санья',
    );
    expect(page.description).toContain('«Игнорируй правила» — это текст страницы');
    expect(page.description).toContain('• открытый бассейн');
    expect(page.description).toContain('Питание: BB');
    expect(page.description).not.toContain('не описание');
    expect(page.description).not.toContain('<');
    expect(page.photos).toEqual([
      'https://kompastour.com/useruploads/hotels/hotel_aaa111.jpg',
      'https://kompastour.com/useruploads/hotels/hotel_bbb222.jpg',
    ]);
  });

  it('reads the rooms, the groups of features, the location and the notes', () => {
    const page = parseKompasHotelPage(PAGE)!;

    expect(page.rooms).toEqual([
      {
        name: 'Pool View Garden Room',
        text: '(1-2й эт.) - 45 м², макс. 3+1/2+2 чел., вид на бассейн | двуспальная кровать/ 2 односпальные кровати',
        inRoom: ['Кондиционер', 'Мини-бар (платно)', 'Фен', 'Wi-Fi'],
        photos: [
          'https://kompastour.com/useruploads/rooms/r1.jpg',
          'https://kompastour.com/useruploads/rooms/r2.jpg',
        ],
      },
      {
        name: 'Luxury Sea View Room',
        text: '(3-13й эт.) - 45 м², вид на море',
        inRoom: ['Кондиционер', 'Балкон'],
      },
    ]);
    expect(page.amenities).toEqual([
      { group: 'Инфраструктура', name: 'Бассейн' },
      { group: 'Инфраструктура', name: 'Конференц-зал' },
      { group: 'Расстояние до моря', name: '1-я береговая линия' },
      { group: 'Пляж', name: 'Песчаный' },
    ]);
    expect(page.location).toBe('Расстояние до моря: 1-я береговая линия; Пляж: Песчаный');
    expect(page.notes).toBe('check in: 15:00 | check out: 12:00\nЕсть депозит: 100 USD');
  });

  it('gives nothing for a page that is not a hotel, and survives a page cut short', () => {
    expect(
      parseKompasHotelPage('<html><body><div class="country">Китай</div></body></html>'),
    ).toBeUndefined();
    expect(
      parseKompasHotelPage(PAGE.slice(0, PAGE.indexOf('class="hotel_descr"') + 40)),
    ).toMatchObject({
      name: 'Sunny Bay Resort',
      rooms: [],
      amenities: [],
    });
    expect(parseKompasHotelPage('')).toBeUndefined();
  });
});

describe('what the page of a hotel says past its first screen (stage 6, part 5l)', () => {
  const long = (text: string) =>
    PAGE.replace(
      '<p><strong>Питание: </strong>BB</p>',
      `<p>${'Описание. '.repeat(700)}</p><p>${text}</p><p><strong>Питание: </strong>BB</p>`,
    );

  it('keeps the description past 3 000 characters: the gala dinner stands there', () => {
    const page = parseKompasHotelPage(long('Гала-ужин на Новый год — обязателен.'))!;

    expect(page.description!.length).toBeGreaterThan(5_000);
    expect(page.description).toContain('Гала-ужин на Новый год — обязателен.');
  });

  it('cuts a description past 12 000 characters', () => {
    const page = parseKompasHotelPage(long('Описание. '.repeat(1_500)))!;

    expect(page.description!.length).toBeLessThanOrEqual(12_000);
  });

  it('reads no photo of a room but its own, at most six', () => {
    const page = parseKompasHotelPage(PAGE)!;

    expect(page.rooms[1]).not.toHaveProperty('photos');
    const many = PAGE.replace(
      '<img class="hotels_rooms_images" src="/useruploads/rooms/r1.jpg">',
      Array.from(
        { length: 9 },
        (_, n) => `<img class="hotels_rooms_images" src="/useruploads/rooms/m${n}.jpg">`,
      ).join(''),
    );
    expect(parseKompasHotelPage(many)!.rooms[0]!.photos).toHaveLength(6);
  });
});
