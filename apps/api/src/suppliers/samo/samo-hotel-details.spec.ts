import { describe, expect, it } from 'vitest';
import { SupplierError } from '../supplier-error.js';
import {
  HOTEL_PHOTO_URL_MAX,
  HOTEL_PHOTOS_MAX,
  HOTEL_TEXT_MAX,
  readHotelDetails,
} from './samo-hotel-details.js';

const never = () => false;

describe('readHotelDetails', () => {
  it('reads the texts without markup and the https photos of a hotel', () => {
    const details = readHotelDetails(
      {
        id: 16531,
        name: 'Adora <b>Golf</b> Resort',
        description: '<p>Первая линия.</p><p>Песчаный пляж.</p>',
        location: 'В 35 км от аэропорта.',
        transfer: '',
        note: 'внутреннее примечание',
        photos: [
          { url: 'https://img.example/1.jpg', note: ' Главный\nкорпус ' },
          { url: 'http://img.example/2.jpg', note: 'не https' },
          { url: 'javascript:alert(1)' },
          { url: 'https://user:secret@img.example/3.jpg' },
          { url: `https://img.example/${'x'.repeat(HOTEL_PHOTO_URL_MAX)}.jpg` },
          { url: 'https://img.example/1.jpg', note: 'та же' },
          { note: 'без ссылки' },
          'https://img.example/4.jpg',
          { url: ' https://img.example/5 6.jpg ', note: '' },
        ],
      },
      never,
    );

    expect(details).toEqual({
      externalId: '16531',
      name: 'Adora Golf Resort',
      description: 'Первая линия.\n\nПесчаный пляж.',
      location: 'В 35 км от аэропорта.',
      photos: [
        { url: 'https://img.example/1.jpg', note: 'Главный корпус' },
        { url: 'https://img.example/4.jpg' },
        { url: 'https://img.example/5%206.jpg' },
      ],
      skippedPhotos: 5,
    });
  });

  it('takes the hotel in a list of one, and the photos in the wrappers of the XML form', () => {
    expect(
      readHotelDetails(
        [{ id: '7', photos: { photo: [{ url: 'https://img.example/a.jpg' }] } }],
        never,
      ),
    ).toEqual({
      externalId: '7',
      photos: [{ url: 'https://img.example/a.jpg' }],
      skippedPhotos: 0,
    });
    expect(
      readHotelDetails({ photos: { photo: { url: 'https://img.example/b.jpg' } } }, never),
    ).toEqual({ photos: [{ url: 'https://img.example/b.jpg' }], skippedPhotos: 0 });
  });

  it('keeps at most HOTEL_PHOTOS_MAX photos and HOTEL_TEXT_MAX characters of a text', () => {
    const details = readHotelDetails(
      {
        description: 'а'.repeat(HOTEL_TEXT_MAX + 100),
        photos: Array.from({ length: 40 }, (_, index) => ({
          url: `https://img.example/${index}.jpg`,
        })),
      },
      never,
    );

    expect(details?.photos).toHaveLength(HOTEL_PHOTOS_MAX);
    expect([...(details?.description ?? '')]).toHaveLength(HOTEL_TEXT_MAX);
  });

  it('keeps no text and no photo in which the credentials are seen', () => {
    const details = readHotelDetails(
      {
        id: '12abc',
        description: 'текст с SECRET',
        location: 'чистый',
        photos: [
          { url: 'https://img.example/SECRET.jpg' },
          { url: 'https://img.example/c.jpg', note: 'подпись SECRET' },
        ],
      },
      (text) => text.includes('SECRET'),
    );

    expect(details).toEqual({
      location: 'чистый',
      photos: [{ url: 'https://img.example/c.jpg' }],
      skippedPhotos: 1,
    });
    expect(
      readHotelDetails({ description: `${'а'.repeat(HOTEL_TEXT_MAX - 5)}SECRET` }, (text) =>
        text.includes('SECRET'),
      )?.description,
    ).toBeUndefined();
  });

  it('answers undefined for an empty list, and fails with unknown on what is not a hotel', () => {
    expect(readHotelDetails([], never)).toBeUndefined();
    for (const answer of ['текст', 42, null, [5]]) {
      expect(() => readHotelDetails(answer, never)).toThrow(SupplierError);
    }
    try {
      readHotelDetails('текст', never);
    } catch (error) {
      expect(error).toMatchObject({ code: 'unknown', action: 'Hotels_DETAILS' });
    }
  });
});
