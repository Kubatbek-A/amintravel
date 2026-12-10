import { describe, expect, it } from 'vitest';
import { NO_FACTS } from '../hotels/hotel-facts.js';
import { FACT_SOURCES, offerSourceTexts } from './fact-sources.js';
import { findFragments } from './source-search.js';

const OFFER = {
  hotelName: 'Hilton Abu Dhabi Yas Island',
  room: 'King Deluxe Room with Bay View & Yas Theme Park Access',
  meal: 'BB',
  raw: {
    tour: 'AE: Абу-Даби из Бишкека (Air Arabia)',
    specialOfferNote: 'Скидка раннего бронирования',
    hotelAttributes: ['Гарантия', 'Пляжный отель'],
  },
  createdAt: new Date('2026-12-09T10:00:00Z'),
};

describe('the texts of the sources of a variant (stage 10, part 90)', () => {
  it('gives the supplier first, then Booking.com, each with what it is and when it came', () => {
    const texts = offerSourceTexts({
      offer: OFFER,
      contents: {
        status: 'found',
        items: [
          {
            kind: 'excursion',
            name: 'Обзорная экскурсия по Абу-Даби',
            dateFrom: null,
            dateTo: null,
            url: null,
            stopped: false,
          },
        ],
        there: null,
        back: null,
        extras: [
          {
            group: 'Билеты',
            name: 'Ferrari World',
            title: 'Ferrari World, билет',
            price: 90,
            currency: 'USD',
            priceKgs: null,
            required: false,
            dateFrom: null,
            dateTo: null,
            url: null,
          },
        ],
      },
      hotel: {
        status: 'found',
        description: 'Гостям — по одному билету за каждую ночь в SeaWorld или Ferrari World.',
        location: null,
        transfer: null,
        address: null,
        amenities: [{ group: 'Пляж', name: 'Собственный пляж' }],
        photos: [],
        fetchedAt: new Date('2026-12-01T00:00:00Z'),
        source: 'page',
        rooms: [{ name: 'King Deluxe', inRoom: ['Фен'] }],
        notes: 'Депозит 500 AED',
      },
      facts: { ...NO_FACTS, beachfront: true, built: '2019' },
      kept: {
        general: [{ url: 'u', caption: 'Аквапарк отеля', kind: 'fun' }],
        rooms: [],
      },
      agency: 'Хороший отель для семей',
    });
    expect(texts.map((one) => one.source)).toEqual([
      'tour',
      'room',
      'meal',
      'offer_notes',
      'hotel_features',
      'package',
      'extras',
      'operator_description',
      'operator_rooms',
      'operator_amenities',
      'operator_notes',
      'agency',
      'booking',
      'booking_photos',
    ]);
    expect(texts.find((one) => one.source === 'hotel_features')!.text).toBe('Пляжный отель');
    expect(texts.find((one) => one.source === 'room')).toMatchObject({
      label: FACT_SOURCES.room,
      asOf: '2026-12-09',
    });
    expect(texts.find((one) => one.source === 'operator_description')!.asOf).toBe('2026-12-01');
    // No price of an extra goes into the texts.
    expect(texts.find((one) => one.source === 'extras')!.text).toBe('Ferrari World, билет');
    expect(texts.find((one) => one.source === 'booking')!.text).toBe(
      'Отель на берегу (beachfront).\nПостроен или обновлён: 2019.',
    );

    const parks = findFragments(texts, ['theme park', 'ferrari world', 'аквапарк']);
    expect(parks.map((one) => one.source)).toEqual([
      'room',
      'extras',
      'operator_description',
      'booking_photos',
    ]);
  });

  it('gives only the offer when nothing else is known', () => {
    const texts = offerSourceTexts({
      offer: { ...OFFER, raw: {} },
      contents: { status: 'unavailable', items: null, there: null, back: null, extras: null },
      hotel: { status: 'none' },
      facts: undefined,
      kept: null,
    });
    expect(texts.map((one) => one.source)).toEqual(['room', 'meal']);
  });
});
