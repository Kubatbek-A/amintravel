import { describe, expect, it } from 'vitest';
import {
  nameAgreement,
  pageRating,
  parseReviewPage,
  pickReviewPage,
  ratingOf,
  type ReviewHotel,
  type SearchResultPage,
  titleParts,
} from './review-page.js';

const VN = (names: string[]): ReviewHotel => ({ names, country: 'Вьетнам', countryCode: 'vn' });
const CN = (names: string[]): ReviewHotel => ({ names, country: 'Китай', countryCode: 'cn' });

describe('the pages of the hotels with reviews (stage 6, part 5h)', () => {
  it('reads a page of Booking.com or Trip.com in its canonical form, and nothing else', () => {
    expect(
      parseReviewPage(
        'https://www.booking.com/hotel/vn/chez-carole-beach-resort-phu-quoc.en-gb.html?came_from_hotel_review=1',
      ),
    ).toEqual({
      site: 'booking',
      url: 'https://www.booking.com/hotel/vn/chez-carole-beach-resort-phu-quoc.html',
      countryCode: 'vn',
    });
    expect(
      parseReviewPage(
        'https://us.trip.com/hotels/sanya-hotel-detail-344912/hyton-hotel-sanya/review.html',
      ),
    ).toEqual({
      site: 'trip',
      url: 'https://www.trip.com/hotels/sanya-hotel-detail-344912/hyton-hotel-sanya/',
    });
    expect(
      parseReviewPage('https://www.trip.com/hotels/sanya-hotel-detail-54456918/daisy-inn-sanya'),
    )?.toMatchObject({
      url: 'https://www.trip.com/hotels/sanya-hotel-detail-54456918/daisy-inn-sanya/',
    });
    for (const other of [
      'https://www.booking.com/district/vn/phu-quoc/cuacan.nl.html',
      'https://www.trip.com/hotels/phu-quoc-island-hotels-list-5649/',
      'https://www.trip.com/hot/hotels-in-dadonghai-beach-sanya/',
      'http://www.trip.com/hotels/sanya-hotel-detail-1/x/',
      'https://trip.com.evil.example/hotels/sanya-hotel-detail-1/x/',
      'not a link',
    ]) {
      expect(parseReviewPage(other)).toBeUndefined();
    }
  });

  it('takes the name and the town from the title of a page', () => {
    expect(
      titleParts('booking', 'Milana Beach Resort & Spa Phú Quốc, Phú Quốc (updated prices 2026)'),
    ).toEqual({ name: 'Milana Beach Resort & Spa Phú Quốc', town: 'Phú Quốc' });
    expect(
      titleParts('trip', 'Hyton Hotel Sanya (Sanya) - 2026 Prices, Reviews & Deals | Trip.com'),
    ).toEqual({ name: 'Hyton Hotel Sanya', town: 'Sanya' });
    expect(titleParts('booking', 'TH Luxury Hotel')).toEqual({ name: 'TH Luxury Hotel', town: '' });
    expect(
      titleParts(
        'trip',
        'KLC Holidays Phu Quoc Hotel в г. Фукуок - 2026, цены, предложения и отзывы | Trip.com',
      ),
    ).toEqual({ name: 'KLC Holidays Phu Quoc Hotel', town: 'Фукуок' });
    expect(titleParts('trip', 'Achillion Hotel, Trikala: 2026 Deals | Trip.com')).toEqual({
      name: 'Achillion Hotel',
      town: 'Trikala',
    });
  });

  it('agrees on the same hotel and never on another one or another branch', () => {
    expect(
      nameAgreement('Milana Beach Resort & Spa,', 'Milana Beach Resort & Spa Phú Quốc', 'Phú Quốc'),
    ).toEqual({ level: 'same', words: 2 });
    expect(
      nameAgreement('Gentl Grown Sanya Seashore', 'Gentlgrown Sanya Seashore', 'Sanya')?.level,
    ).toBe('same');
    expect(nameAgreement('TH Luxury Phu Quoc,', 'TH Luxury Hotel', 'Phú Quốc')?.level).toBe('same');
    expect(
      nameAgreement(
        'Hoa Binh Phu Quoc Resort',
        'Hoa Binh Phu Quoc Resort by Bay Luxury',
        'Phu Quoc',
      )?.level,
    ).toBe('within');
    expect(
      nameAgreement('TH Luxury Phu Quoc, - branch 2', 'TH Luxury Hotel', 'Phú Quốc'),
    ).toBeUndefined();
    expect(
      nameAgreement('KLC Holiday Phu Quoc,', 'KLC Holidays Phu Quoc Hotel', 'Фукуок')?.level,
    ).toBe('same');
    // Every title of a page names its town: «Phu Quoc» goes with the town of the English one.
    expect(nameAgreement('Haya Hotel,', 'Haya Hotel Phu Quoc', ['Фукуок', 'Phu Quoc'])).toEqual({
      level: 'same',
      words: 1,
    });
    expect(nameAgreement('AGON HOTEL//', 'Kemer Agon Butique Hotel', 'Kemer')).toEqual({
      level: 'within',
      words: 1,
    });
    expect(nameAgreement('Cuu Long Hotel Phu Quoc,', 'Cuu Long Hotel', 'Митхо')).toBeUndefined();
    expect(nameAgreement('TH Luxury Phu Quoc', 'TH Luxury 2', 'Phu Quoc')).toBeUndefined();
    expect(
      nameAgreement('The Palmy Phu Quoc Resort & Spa', 'The Palm Resort', 'Phu Quoc'),
    ).toBeUndefined();
    expect(
      nameAgreement('Sanya Marina Sea View Hotel', 'Serenity Marina Hotel', 'Sanya'),
    ).toBeUndefined();
    expect(
      nameAgreement('Sanya Yelanwan Resort Hotel', 'Yelan Bay Resort', 'Sanya'),
    ).toBeUndefined();
  });

  it('takes the page of Booking.com whose title is the hotel’s, whatever its address says', () => {
    const results: SearchResultPage[] = [
      {
        url: 'https://www.booking.com/hotel/vn/chez-carole-beach-resort-phu-quoc.html',
        title: 'Milana Beach Resort & Spa Phú Quốc, Phú Quốc (updated prices 2026)',
      },
      {
        url: 'https://www.booking.com/hotel/vn/chez-carole-beach-resort-phu-quoc.vi.html',
        title: 'Milana Beach Resort & Spa Phú Quốc, Phú Quốc (cập nhật giá năm 2026)',
      },
      {
        url: 'https://www.booking.com/fourstars/region/vn/mekong-delta.html',
        title: 'The best 4-star hotels',
      },
    ];
    expect(
      pickReviewPage({
        site: 'booking',
        results,
        picked: null,
        hotel: VN(['Milana Beach Resort & Spa,']),
      }),
    ).toEqual({
      ok: true,
      url: 'https://www.booking.com/hotel/vn/chez-carole-beach-resort-phu-quoc.html',
    });
  });

  it('wants the model’s pick for a name of one word, a name within another, or the words of an address', () => {
    const paradise: SearchResultPage[] = [
      {
        url: 'https://us.trip.com/hotels/kemer-hotel-detail-10524076/paradise-hotel/',
        title: 'Paradise Hotel (Kemer) - 2026 Prices, Reviews & Deals | Trip.com',
      },
    ];
    const hotel: ReviewHotel = {
      names: ['KEMER PARADISE HOTEL'],
      country: 'Турция',
      countryCode: 'tr',
    };
    expect(pickReviewPage({ site: 'trip', results: paradise, picked: null, hotel })).toEqual({
      ok: false,
      reason: 'name_differs',
    });
    expect(
      pickReviewPage({
        site: 'trip',
        results: paradise,
        picked: 'https://tr.trip.com/hotels/kemer-hotel-detail-10524076/paradise-hotel/',
        hotel,
      }),
    ).toEqual({
      ok: true,
      url: 'https://www.trip.com/hotels/kemer-hotel-detail-10524076/paradise-hotel/',
    });

    const slugOnly: SearchResultPage[] = [
      { url: 'https://www.booking.com/hotel/vn/lucky-phu-quoc.html', title: null },
    ];
    expect(
      pickReviewPage({
        site: 'booking',
        results: slugOnly,
        picked: null,
        hotel: VN(['Lucky Phu Quoc Hotel,']),
      }).ok,
    ).toBe(false);
    expect(
      pickReviewPage({
        site: 'booking',
        results: slugOnly,
        picked: 'https://www.booking.com/hotel/vn/lucky-phu-quoc.ru.html',
        hotel: VN(['Lucky Phu Quoc Hotel,']),
      }),
    ).toEqual({ ok: true, url: 'https://www.booking.com/hotel/vn/lucky-phu-quoc.html' });
  });

  it('never takes an address the search did not give, a page of another country, or another hotel', () => {
    const palm: SearchResultPage[] = [
      {
        url: 'https://www.booking.com/hotel/vn/the-palm-resort.html',
        title: 'The Palm Resort, Phu Quoc (updated prices 2026)',
      },
    ];
    const palmy = VN(['The Palmy Phu Quoc Resort & Spa']);
    expect(
      pickReviewPage({
        site: 'booking',
        results: palm,
        picked: 'https://www.booking.com/hotel/vn/the-palm-resort.html',
        hotel: palmy,
      }),
    ).toEqual({ ok: false, reason: 'name_differs' });
    expect(
      pickReviewPage({
        site: 'booking',
        results: [],
        picked: 'https://www.booking.com/hotel/vn/the-palmy.html',
        hotel: palmy,
      }),
    ).toEqual({ ok: false, reason: 'no_page' });
    expect(
      pickReviewPage({
        site: 'booking',
        results: [
          {
            url: 'https://www.booking.com/hotel/th/the-palmy-phu-quoc.html',
            title: 'The Palmy Phu Quoc Resort & Spa, Phu Quoc',
          },
        ],
        picked: null,
        hotel: palmy,
      }),
    ).toEqual({ ok: false, reason: 'country_differs' });
  });

  it('takes a page by a former name, and the model’s pick of two pages that count, else none', () => {
    const marina: SearchResultPage[] = [
      {
        url: 'https://www.trip.com/hotels/sanya-hotel-detail-346686/marina-spa-hotel-sanya/',
        title: 'Marina Spa Hotel Sanya (Sanya) - 2026 Prices, Reviews & Deals | Trip.com',
      },
    ];
    expect(
      pickReviewPage({
        site: 'trip',
        results: marina,
        picked: 'https://www.trip.com/hotels/sanya-hotel-detail-346686/marina-spa-hotel-sanya/',
        hotel: CN(['Sanya Marina Sea View Hotel', 'Marina Spa Hotel Sanya']),
      }),
    ).toEqual({
      ok: true,
      url: 'https://www.trip.com/hotels/sanya-hotel-detail-346686/marina-spa-hotel-sanya/',
    });

    const twins: SearchResultPage[] = [
      {
        url: 'https://www.trip.com/hotels/sanya-hotel-detail-1/blue-sky-sea-hotel/',
        title: 'Blue Sky Sea Hotel (Sanya) - 2026 Prices',
      },
      {
        url: 'https://www.trip.com/hotels/haikou-hotel-detail-2/blue-sky-sea-hotel/',
        title: 'Blue Sky Sea Hotel (Haikou) - 2026 Prices',
      },
    ];
    const blue = CN(['Blue Sky Sea Hotel']);
    expect(pickReviewPage({ site: 'trip', results: twins, picked: null, hotel: blue })).toEqual({
      ok: false,
      reason: 'ambiguous',
    });
    expect(
      pickReviewPage({
        site: 'trip',
        results: twins,
        picked: 'https://www.trip.com/hotels/sanya-hotel-detail-1/blue-sky-sea-hotel/',
        hotel: blue,
      }),
    ).toEqual({
      ok: true,
      url: 'https://www.trip.com/hotels/sanya-hotel-detail-1/blue-sky-sea-hotel/',
    });
  });
});

describe('the rating of the guests the search engine keeps of a page (stage 6, part 5i)', () => {
  it('reads Booking.com in English and in Russian', () => {
    expect(
      ratingOf('booking', '9.3 Rated: Wonderful 9.3 – based on 1,321 reviews Expand ratings'),
    ).toEqual({ score: 9.3, reviews: 1321 });
    expect(
      ratingOf('booking', 'Guest reviews (337) 6.7 Rated: Pleasant 6.7, based on 337 reviews'),
    ).toEqual({
      score: 6.7,
      reviews: 337,
    });
    expect(
      ratingOf('booking', '6,7 Оценка Достаточно хорошо 6.7 на основании 293 отзывов Развернуть'),
    ).toEqual({ score: 6.7, reviews: 293 });
    expect(ratingOf('booking', 'Excellent location – a great stay')).toBeUndefined();
  });

  it('reads Trip.com, with or without the number of the reviews', () => {
    expect(ratingOf('trip', 'With a score of 9.3/10 based on 131 reviews, it offers')).toEqual({
      score: 9.3,
      reviews: 131,
    });
    expect(ratingOf('trip', '9,1/10 Все 1 040 отзывов')).toEqual({ score: 9.1, reviews: 1040 });
    expect(ratingOf('trip', '9.1/10')).toEqual({ score: 9.1, reviews: null });
    expect(ratingOf('trip', '12/10 nonsense')).toBeUndefined();
  });

  it('takes the rating of the page chosen, from any result of its address', () => {
    const url = 'https://www.booking.com/hotel/vn/camia-resort-amp-spa.html';
    expect(
      pageRating('booking', url, [
        {
          url: 'https://www.booking.com/hotel/vn/other.html',
          title: null,
          snippet: 'Rated: Good 7.0 – based on 10 reviews',
        },
        { url: `${url}?came_from_hotel_review=1`, title: null, snippet: 'no rating here' },
        {
          url: 'https://www.booking.com/hotel/vn/camia-resort-amp-spa.ru.html',
          title: null,
          snippet: 'Rated: Wonderful 9.3 – based on 1,321 reviews',
        },
      ]),
    ).toEqual({ score: 9.3, reviews: 1321 });
    expect(pageRating('booking', url, [])).toBeUndefined();
  });

  it('reads the addresses of Trip.com of the second kind (`/hotels/v2/…`)', () => {
    expect(
      parseReviewPage(
        'https://www.trip.com/hotels/v2/phu-quoc-island-hotel-detail-15009647/camia-resort-and-spa/',
      ),
    )?.toMatchObject({
      url: 'https://www.trip.com/hotels/phu-quoc-island-hotel-detail-15009647/camia-resort-and-spa/',
    });
  });
});
