import { describe, expect, it } from 'vitest';
import {
  bookingRussianPage,
  checkBookingUrl,
  countryCodeOf,
  normalizeBookingUrl,
} from './booking-url.js';

describe('the link of a hotel at Booking.com (stage 6, part 5c)', () => {
  it('normalizes a page of a hotel: no language, no query, the host www.booking.com', () => {
    for (const input of [
      'https://www.booking.com/hotel/cn/tianze-beach-resort.html',
      'https://www.booking.com/hotel/cn/tianze-beach-resort.ru.html?aid=1&label=x#map',
      'https://booking.com/hotel/cn/tianze-beach-resort.en-gb.html',
      'https://www.booking.com/hotel/cn/tianze-beach-resort.html?lang=ru',
    ]) {
      expect(normalizeBookingUrl(input)).toEqual({
        url: 'https://www.booking.com/hotel/cn/tianze-beach-resort.html',
        countryCode: 'cn',
        slug: 'tianze-beach-resort',
      });
    }
    for (const bad of [
      'http://www.booking.com/hotel/cn/tianze-beach-resort.html',
      'https://www.booking.com/searchresults.html?ss=tianze',
      'https://www.booking.com/hotel/cn/',
      'https://www.booking.com/hotel/china/tianze.html',
      'https://evil.example/hotel/cn/tianze.html',
      'https://www.booking.com.evil.example/hotel/cn/tianze.html',
      'not a link',
    ]) {
      expect(normalizeBookingUrl(bad)).toBeUndefined();
    }
  });

  it('knows the codes of the countries the agency sells, by their Russian names', () => {
    expect(countryCodeOf('Вьетнам')).toBe('vn');
    expect(countryCodeOf(' ОАЭ ')).toBe('ae');
    expect(countryCodeOf('Китай')).toBe('cn');
    expect(countryCodeOf('Шри-Ланка')).toBe('lk');
    expect(countryCodeOf('Атлантида')).toBeUndefined();
  });

  it('takes a link whose country and name agree with the hotel, and refuses the rest with a reason', () => {
    const hotel = { name: 'The Palmy Phu Quoc Resort & Spa', latinName: null, country: 'Вьетнам' };
    expect(
      checkBookingUrl(
        'https://www.booking.com/hotel/vn/the-palmy-phu-quoc-resort-amp-spa.ru.html',
        hotel,
      ),
    ).toEqual({
      ok: true,
      url: 'https://www.booking.com/hotel/vn/the-palmy-phu-quoc-resort-amp-spa.html',
    });
    // The town appended, the name inside the slug.
    expect(
      checkBookingUrl('https://www.booking.com/hotel/cn/tianze-beach-resort-sanya.html', {
        name: 'Tianze Beach Resort 4*',
        latinName: null,
        country: 'Китай',
      }),
    ).toEqual({ ok: true, url: 'https://www.booking.com/hotel/cn/tianze-beach-resort-sanya.html' });
    expect(
      checkBookingUrl('https://www.booking.com/hotel/th/the-palmy-phu-quoc-resort.html', hotel),
    ).toEqual({
      ok: false,
      reason: 'country_differs',
    });
    expect(
      checkBookingUrl('https://www.booking.com/hotel/vn/sunny-bay-resort.html', hotel),
    ).toEqual({
      ok: false,
      reason: 'name_differs',
    });
    expect(
      checkBookingUrl('https://www.booking.com/hotel/vn/the-palmy.html', {
        ...hotel,
        country: 'Атлантида',
      }),
    ).toEqual({
      ok: false,
      reason: 'country_unknown',
    });
    expect(checkBookingUrl('https://www.booking.com/searchresults.html', hotel)).toEqual({
      ok: false,
      reason: 'not_booking',
    });
  });

  it('gives the Russian page of a hotel, or none for another address (stage 10, part 69)', () => {
    for (const input of [
      'https://www.booking.com/hotel/ae/stella-di-mare-dubai-marina.html',
      'https://www.booking.com/hotel/ae/stella-di-mare-dubai-marina.de.html?aid=1#map',
      'https://www.booking.com/hotel/ae/stella-di-mare-dubai-marina.en-gb.html',
      'https://booking.com/hotel/ae/stella-di-mare-dubai-marina.ru.html',
    ]) {
      expect(bookingRussianPage(input)).toBe(
        'https://www.booking.com/hotel/ae/stella-di-mare-dubai-marina.ru.html',
      );
    }
    for (const bad of [
      'http://www.booking.com/hotel/ae/stella.html',
      'https://www.booking.com/searchresults.html?ss=stella',
      'https://www.booking.com/hotel/ae/stella/reviews.html',
      'https://evil.example/hotel/ae/stella.html',
      'https://www.trip.com/hotels/dubai-hotel-detail-1/stella/',
    ]) {
      expect(bookingRussianPage(bad)).toBeUndefined();
    }
  });
});
