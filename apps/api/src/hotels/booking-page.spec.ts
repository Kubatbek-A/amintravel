import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type BookingHotelPage, readBookingPage, roomNameWithoutTail } from './booking-page.js';
import {
  BOOKING_GALLERY_READ,
  BOOKING_PHOTO_LIMITS,
  kindOfBookingCaption,
  pickBookingGallery,
} from './booking-photo-kinds.js';

/** A page saved by the probe of 2026-12-08 (docs/discovery/12-booking-pages-probe.md), in Russian. */
function sample(name: string): BookingHotelPage {
  const file = new URL(
    `../../../../docs/discovery/booking-probe/samples/${name}.html.gz`,
    import.meta.url,
  );
  const page = readBookingPage(gunzipSync(readFileSync(file)).toString('utf8'));
  if (page.state !== 'hotel') throw new Error(`${name} is read as ${page.state}`);
  return page;
}

const PHOTO =
  /^https:\/\/cf\.bstatic\.com\/xdata\/images\/hotel\/max1024x768\/\d+\.jpg\?k=[a-f0-9]+/u;

describe('the page of a hotel at Booking.com (task 12)', () => {
  const dubai = sample('01-ae');
  const belek = sample('08-tr');
  const phuQuoc = sample('10-vn');

  it('reads the hotel, the language of the page, the score and the reviews', () => {
    expect(dubai).toMatchObject({
      language: 'ru',
      hotelId: 3613609,
      name: 'Stella Di Mare Dubai Marina Hotel',
      score: 8.5,
      reviews: 5841,
    });
    expect(belek).toMatchObject({ language: 'ru', name: 'Cullinan Belek', score: 9.3 });
    expect(phuQuoc.name).toBe('Mövenpick Villas & Residences Phu Quoc');
  });

  it('reads every type of room with its guests, beds, area, extra beds and photos', () => {
    expect(dubai.rooms).toHaveLength(7);
    expect(belek.rooms).toHaveLength(15);
    expect(phuQuoc.rooms).toHaveLength(13);
    const [king] = dubai.rooms;
    expect(king).toMatchObject({
      id: 361360901,
      name: 'Номер «Делюкс» с кроватью размера «king-size»',
      typeName: 'Двухместный с 1 кроватью',
      adults: 2,
      children: 2,
      guests: 3,
      area: 33,
      beds: [[{ kind: 'EXTRA_LARGE_DOUBLE_BED', count: 1 }]],
      extraBeds: 1,
      cots: 1,
    });
    expect(king!.fullName).toContain('(скидка 20% на еду и напитки');
    expect(king!.photos).toHaveLength(13);
    const family = dubai.rooms.find((room) => room.typeName === 'Семейный');
    expect(family).toMatchObject({
      name: 'Семейный номер «Делюкс»',
      adults: 4,
      children: 3,
      guests: 4,
      beds: [
        [
          { kind: 'SINGLE_BED', count: 2 },
          { kind: 'LARGE_DOUBLE_BED', count: 1 },
        ],
      ],
      extraBeds: 0,
    });
    // Two ways to set the beds; a sofa bed named among them.
    expect(belek.rooms[1]!.beds).toEqual([
      [
        { kind: 'EXTRA_LARGE_DOUBLE_BED', count: 1 },
        { kind: 'SOFA_BED', count: 2 },
      ],
      [
        { kind: 'SINGLE_BED', count: 2 },
        { kind: 'SOFA_BED', count: 2 },
      ],
    ]);
    // A suite whose beds the page gives by bedrooms only: no beds of the room itself.
    expect(belek.rooms.find((room) => room.id === 796672305)!.beds).toEqual([]);
    for (const page of [dubai, belek, phuQuoc]) {
      for (const room of page.rooms) {
        expect(room.photos.length, room.name).toBeGreaterThan(0);
        expect(room.adults, room.name).toBeGreaterThan(0);
        expect(room.name).not.toMatch(/\)$/u);
        for (const photo of room.photos) {
          expect(photo.url).toMatch(PHOTO);
          expect(photo.ofRoom).toBe(true);
        }
        expect(new Set(room.photos.map((photo) => photo.id)).size).toBe(room.photos.length);
      }
      expect(new Set(page.rooms.map((room) => room.id)).size).toBe(page.rooms.length);
    }
  });

  it('reads the gallery in the order of Booking, each photo once, with its caption', () => {
    expect(dubai.gallery).toHaveLength(93);
    expect(belek.gallery).toHaveLength(132);
    expect(phuQuoc.gallery).toHaveLength(275);
    expect(dubai.gallery[0]).toEqual({
      id: 172057803,
      url: expect.stringMatching(PHOTO) as string,
      caption: 'Общий вид на город Дубай или вид на город из отеля',
      ofRoom: false,
    });
    for (const page of [dubai, belek, phuQuoc]) {
      expect(new Set(page.gallery.map((photo) => photo.id)).size).toBe(page.gallery.length);
      expect(page.gallery.every((photo) => photo.caption !== null && PHOTO.test(photo.url))).toBe(
        true,
      );
    }
  });

  it('cuts the advertising tail of a name, and only a tail', () => {
    expect(
      roomNameWithoutTail('Deluxe King Room (20% discount on Food & Beverage) (Early Check-in)'),
    ).toBe('Deluxe King Room');
    expect(roomNameWithoutTail('Номер (2 взрослых) с видом на море')).toBe(
      'Номер (2 взрослых) с видом на море',
    );
    expect(roomNameWithoutTail('(скидка)')).toBe('(скидка)');
  });

  it('tells a check «не робот» from a page it does not know; reads neither as a hotel', () => {
    expect(
      readBookingPage(
        '<html><body><h1>Verify you are a human</h1><div id="captcha"></div></body></html>',
      ),
    ).toEqual({ state: 'check' });
    expect(readBookingPage('<html><body>Booking.com</body></html>')).toEqual({ state: 'unknown' });
    expect(
      readBookingPage(
        '<script data-capla-store-data="apollo" type="application/json">{"ROOT_QUERY":{"__typename":"Query"}}</script>',
      ),
    ).toEqual({ state: 'unknown' });
    expect(
      readBookingPage(
        '<script data-capla-store-data="apollo" type="application/json">{not json</script>',
      ),
    ).toEqual({ state: 'unknown' });
  });

  it('takes the address of a photo of Booking’s storage only', () => {
    const page = (uri: string) =>
      readBookingPage(
        `<html lang="ru"><script data-capla-store-data="apollo" type="application/json">${JSON.stringify(
          {
            'Property:{"id":1}': { __typename: 'Property', id: 1, name: 'H' },
            'RoomData:10': {
              __typename: 'RoomData',
              id: 10,
              translations: { name: 'Room' },
              roomPhotos: [{ __ref: 'RoomPhoto:5' }],
            },
            'RoomPhoto:5': { __typename: 'RoomPhoto', id: 5, photoUri: uri },
          },
        )}</script></html>`,
      );
    const good = page('/xdata/images/hotel/max1024x768/5.jpg?k=ab12&o=');
    expect(good.state === 'hotel' && good.rooms[0]!.photos).toEqual([
      {
        id: 5,
        url: 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/5.jpg?k=ab12&o=',
        caption: null,
        ofRoom: true,
      },
    ]);
    for (const uri of [
      'https://example.com/xdata/images/hotel/5.jpg',
      '//example.com/5.jpg',
      '/other/5.jpg',
    ]) {
      const bad = page(uri);
      expect(bad.state === 'hotel' && bad.rooms[0]!.photos).toEqual([]);
    }
  });
});

describe('the kinds of the photos of the gallery (task 12, items 13 and 14)', () => {
  it('reads the kind from the caption of Booking; a caption that tells nothing is unknown', () => {
    expect(kindOfBookingCaption('Бассейн в Cullinan Belek или поблизости')).toBe('pool');
    expect(kindOfBookingCaption('Пляж в отеле или поблизости')).toBe('beach');
    expect(kindOfBookingCaption('Здание отеля')).toBe('hotel');
    expect(kindOfBookingCaption('Ресторан / где поесть в Stella Di Mare')).toBe('food');
    expect(kindOfBookingCaption('Еда / где поесть недалеко от отеля')).toBe('food');
    expect(kindOfBookingCaption('Напитки в Stella Di Mare')).toBe('bar');
    expect(kindOfBookingCaption('Лаундж или бар в Stella Di Mare')).toBe('bar');
    expect(kindOfBookingCaption('Вечерняя программа для гостей Stella')).toBe('fun');
    expect(kindOfBookingCaption('Детский клуб в Cullinan Belek')).toBe('kids');
    expect(kindOfBookingCaption('Спа и/или другие оздоровительные услуги в отеле')).toBe('spa');
    expect(kindOfBookingCaption('Фитнес-центр и/или тренажеры в отеле')).toBe('spa');
    expect(kindOfBookingCaption('Сад в Stella Di Mare')).toBe('territory');
    expect(kindOfBookingCaption('Кровать или кровати в номере Stella')).toBe('room');
    expect(kindOfBookingCaption('Ванная комната в Stella')).toBe('room');
    expect(kindOfBookingCaption('Гости Stella Di Mare')).toBe('skip');
    expect(kindOfBookingCaption('Сертификат, награда, вывеска или другой документ')).toBe('skip');
    expect(kindOfBookingCaption('Фотография из галереи Stella Di Mare в Дубае')).toBe('unknown');
    expect(kindOfBookingCaption('Вид на реку недалеко от отеля')).toBe('unknown');
    expect(kindOfBookingCaption(null)).toBe('unknown');
  });

  it('keeps of a gallery only what the limits of the kinds let, never a photo of a room', () => {
    for (const name of ['01-ae', '08-tr', '10-vn']) {
      const page = sample(name);
      const { kept, unknown } = pickBookingGallery(page.gallery);
      expect(kept.length).toBeGreaterThan(4);
      expect(kept.length).toBeLessThanOrEqual(12);
      for (const kind of Object.keys(
        BOOKING_PHOTO_LIMITS,
      ) as (keyof typeof BOOKING_PHOTO_LIMITS)[]) {
        expect(kept.filter((one) => one.kind === kind).length).toBeLessThanOrEqual(
          BOOKING_PHOTO_LIMITS[kind],
        );
      }
      expect(kept.some((one) => one.photo.ofRoom)).toBe(false);
      expect(unknown.length).toBeLessThanOrEqual(BOOKING_GALLERY_READ);
      expect(unknown.every((photo) => kindOfBookingCaption(photo.caption) === 'unknown')).toBe(
        true,
      );
    }
    const dubai = pickBookingGallery(sample('01-ae').gallery).kept;
    expect(dubai.map((one) => one.kind)).toEqual([
      'hotel',
      'hotel',
      'pool',
      'territory',
      'food',
      'food',
      'bar',
      'fun',
      'spa',
    ]);
    // The one photo of the beach of the hotel of Phu Quoc is past the first thirty: a caption is read anyway.
    expect(pickBookingGallery(sample('10-vn').gallery).kept.map((one) => one.kind)).toContain(
      'beach',
    );
  });

  it('asks a model about no photo when every kind is full, and only about the first thirty', () => {
    const photo = (id: number, caption: string) => ({
      id,
      url: `https://cf.bstatic.com/xdata/images/hotel/max1024x768/${id}.jpg?k=a`,
      caption,
      ofRoom: false,
    });
    const captions = [
      'Здание отеля',
      'Здание отеля',
      'Пляж',
      'Пляж',
      'Бассейн',
      'Сад',
      'Ресторан / где поесть',
      'Еда / где поесть',
      'Напитки',
      'Казино',
      'Детский клуб',
      'Спа',
    ];
    const full = [
      photo(1, 'Фотография из галереи'),
      ...captions.map((one, at) => photo(at + 2, one)),
    ];
    expect(pickBookingGallery(full)).toMatchObject({ unknown: [] });
    expect(pickBookingGallery(full).kept).toHaveLength(12);
    const many = Array.from({ length: 40 }, (_, at) => photo(at + 1, 'Фотография из галереи'));
    expect(pickBookingGallery(many).unknown).toHaveLength(BOOKING_GALLERY_READ);
    expect(pickBookingGallery([{ ...photo(1, 'Бассейн'), ofRoom: true }]).kept).toEqual([]);
  });
});
