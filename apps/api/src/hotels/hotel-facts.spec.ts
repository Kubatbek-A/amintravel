import { describe, expect, it } from 'vitest';
import {
  beachLineOf,
  bookingBeachOf,
  bookingPageOf,
  checkFacts,
  distanceWords,
  type FactsAnswer,
  factsFresh,
  NO_FACTS,
  readStoredFacts,
} from './hotel-facts.js';
import type { ReviewHotel, SearchResultPage } from './review-page.js';

/*
 * The facts of a hotel at Booking.com (stage 10, part 52) on the samples of the probes of the
 * coordinator of 01.12.2026 (`bk-facts2.out`): the addresses, the numbers and the names are those
 * the web search gave word for word; the text around them is cut short.
 */

const TH = (names: string[]): ReviewHotel => ({ names, country: 'Таиланд', countryCode: 'th' });
const NOTHING: FactsAnswer = {
  beachfront: null,
  beach_distance: null,
  center_distance: null,
  airport_distance: null,
  nearby: [],
  amenities: [],
  rooms: [],
  built: null,
};

const ANDAMAN =
  'https://www.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.html';
const ANDAMAN_RESULTS: SearchResultPage[] = [
  {
    url: 'https://www.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.en-gb.html',
    title: 'Andaman Beach Hotel Phuket - Handwritten Collection, Patong (updated prices 2026)',
    snippet:
      'The hotel is in a great location, with shops, restaurants, and the beach all nearby. ## Hotel surroundings What’s nearby Patong Beach 355 feet Kalim Beach 732 feet Bangla Road Patong Boxing Stadium 1.7 mi Closest airports Phuket International Airport 22 mi ## Most popular facilities Outdoor swimming pool Non-smoking rooms Fitness center Room service Restaurant Free WiFi Free parking 24-hour front desk Bar Room Type | Number of guests Deluxe King Room with Balcony and Sea View1 king bed | Superior King Room with Balcony and Pool View1 king bed',
  },
  {
    url: 'https://bookitbutton.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.th.html?aid=9',
    title: null,
    snippet: 'Andaman Beach Hotel Phuket สนามมวยป่าตอง 1.7 mi',
  },
  {
    url: 'https://www.booking.com/hotel/th/i-am-patong.html?came_from_hotel_review=1&keep_landing=1',
    title: 'I Am Patong, Patong Beach (updated prices 2026)',
    snippet:
      'What’s nearby Bangla Road 0.2 mi Jungceylon 0.4 mi Phuket International Airport 21 mi',
  },
  {
    url: 'https://business.booking.com/storage/c4b7e98314184ed76c587a74734b9a71f713c14f75e0593a25b82',
    title: null,
    snippet: 'Booking.com for Business',
  },
];
const ANDAMAN_ANSWER: FactsAnswer = {
  ...NOTHING,
  beach_distance: '355 feet',
  // Only on the page of another hotel.
  center_distance: '0.4 mi',
  // The phrase is not on the page whole: the number with its unit is.
  airport_distance: 'Phuket International Airport: 22 mi',
  nearby: [
    { place: 'Patong Boxing Stadium', distance: '1.7 mi' },
    { place: 'Kalim Beach', distance: '' },
    { place: 'Bangla Road', distance: null },
    // Only on the page of another hotel.
    { place: 'Jungceylon', distance: '0.4 mi' },
    // Not anywhere.
    { place: 'Phuket Old Town', distance: '9 mi' },
  ],
  amenities: [
    'Outdoor swimming pool',
    'Non-smoking rooms',
    'Fitness center',
    'Room service',
    'Restaurant',
    'Free WiFi',
    'Free parking',
    '24-hour front desk',
    'Bar',
    'Private beach area',
  ],
  rooms: [
    { name: 'Deluxe King Room with Balcony and Sea View', size: '32 m²', view: 'Sea View' },
    { name: 'Junior King Suite with Balcony', size: null, view: null },
  ],
};

const SUITES = 'https://www.booking.com/hotel/th/andaman-beach-suites.html';
const SUITES_RESULTS: SearchResultPage[] = [
  {
    url: 'https://www.booking.com/hotel/th/andaman-beach-suites.th.html',
    title: null,
    snippet:
      'Andaman Beach Suites Hotel ห่างจากหาดป่าตองเพียง 150 เมตร มีทิวทัศน์ทะเลอันดามัน (Andaman Sea) และสระว่ายน้ำ',
  },
  {
    url: 'https://www.booking.com/hotel/th/andaman-beach-suites.en-gb.html',
    title: 'Andaman Beach Suites Hotel, Patong Beach (updated prices 2026)',
    snippet:
      'Andaman Beach Suites Hotel is 150 metres from Patong Beach and offers views of the Andaman Sea and a swimming pool. Jungceylon Shopping Centre and Bangla Road are a 15-minute walk away. Phuket International Airport is a 45-minute drive from the hotel. Most popular facilities 3 swimming pools Free WiFi Airport shuttle Family rooms Fitness centre',
  },
  {
    url: 'https://w1.booking.com/hotel/th/andaman-beach-suites.en-gb.html?aid=100000&label=gen173nr-',
    title: null,
    snippet: 'Deluxe Sea View 484 feet Superior Room',
  },
  {
    url: 'https://www.booking.com/hotel/th/andaman-beach-suites-patong-beach.en-gb.html',
    title: 'Andaman Beach Suites Patong Beach, Patong Beach (updated prices 2026)',
    snippet: 'Patong Beach 50 m',
  },
  {
    url: 'https://www.booking.com/hotel/th/andaman-white-beach-resort.en-gb.html',
    title: 'Andaman White Beach Resort, Nai Thon Beach (updated prices 2026)',
    snippet: 'Nai Thon Beach 100 m',
  },
];
const SUITES_ANSWER: FactsAnswer = {
  ...NOTHING,
  beachfront: false,
  beach_distance: '150 metres from Patong Beach',
  center_distance: 'Jungceylon Shopping Centre and Bangla Road are a 15-minute walk away',
  airport_distance: '45-minute drive from Phuket International Airport',
  // The distance is of another hotel's page; the place is on this one.
  nearby: [{ place: 'Patong Beach', distance: '50 m' }],
  amenities: ['3 swimming pools', 'Free WiFi', 'Airport shuttle'],
};

const CAPE_DARA = 'https://www.booking.com/hotel/th/cape-dara-resort.html';
const capeDara = (badge: boolean): SearchResultPage[] => [
  {
    url: 'https://www.booking.com/hotel/th/cape-dara-resort.en-gb.html?age=0&dist=0&keep_landing=1',
    title: 'Cape Dara Resort, Pattaya North (updated prices 2026)',
    snippet: `Reserve We Price Match${badge ? ' Beachfront' : ''} Travel Proud ## Cape Dara Resort Pattaya 256 Dara Beach, Soi 20, Pattaya-Naklua Road, 20150 Pattaya North, Thailand Most popular facilities 2 swimming pools Non-smoking rooms Fitness centre Airport shuttle Room service Dara Beachfront Suite with Club Benefits with Sea View`,
  },
  {
    url: 'https://www.booking.com/hotel/za/modern-sea-and-mountain-view-apartment-gordons-bay.html',
    title: 'Modern Sea and Mountain View Apartment, Gordon’s Bay',
    snippet: 'Beachfront 100m from the beach',
  },
];
const CAPE_DARA_ANSWER: FactsAnswer = {
  ...NOTHING,
  beachfront: true,
  airport_distance: 'Suvarnabhumi International Airport: 45 minutes from the resort',
  amenities: ['2 swimming pools', 'Fitness centre'],
  rooms: [
    { name: 'Dara Beachfront Suite with Club Benefits with Sea View', size: null, view: null },
  ],
};

describe('the facts of a hotel at Booking.com (stage 10, part 52)', () => {
  it('keeps of the answer only what the page of this very hotel says word for word', () => {
    const check = checkFacts({
      answer: ANDAMAN_ANSWER,
      results: ANDAMAN_RESULTS,
      pageUrl: ANDAMAN,
      hotel: TH(['Andaman Beach Hotel Phuket', 'Andaman Beach Hotel']),
      manual: false,
    });

    expect(check.status).toBe('found');
    if (check.status !== 'found') return;
    expect(check.facts).toEqual({
      beachfront: false,
      beach: '355 ft',
      // A number of another hotel's page is not this hotel's.
      center: null,
      airport: '22 mi',
      nearby: [
        { place: 'Patong Boxing Stadium', distance: '1.7 mi' },
        { place: 'Kalim Beach', distance: null },
        { place: 'Bangla Road', distance: null },
      ],
      amenities: [
        'Outdoor swimming pool',
        'Non-smoking rooms',
        'Fitness center',
        'Room service',
        'Restaurant',
        'Free WiFi',
        'Free parking',
        '24-hour front desk',
        'Bar',
      ],
      rooms: [{ name: 'Deluxe King Room with Balcony and Sea View', size: null, view: 'Sea View' }],
      built: null,
    });
    // The pages of the hotel, a subdomain and a language among them; the others are not.
    expect(check.pages).toEqual([
      'https://www.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.en-gb.html',
      'https://bookitbutton.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.th.html?aid=9',
    ]);
    // What the search saw by each fact taken: a piece of the text around it.
    expect(check.evidence.find((one) => one.fact === 'beach')?.text).toContain('355 feet');
    expect(check.evidence.find((one) => one.fact === 'airport')?.text).toContain('airport 22 mi');
  });

  it('reads the distances a page gives in words, the minutes as time; a number of another hotel’s page is dropped', () => {
    const check = checkFacts({
      answer: SUITES_ANSWER,
      results: SUITES_RESULTS,
      pageUrl: SUITES,
      hotel: TH(['Andaman Beach Suites']),
      manual: false,
    });

    expect(check.status).toBe('found');
    if (check.status !== 'found') return;
    expect(check.facts).toMatchObject({
      beachfront: false,
      beach: '150 m',
      center: null,
      airport: '45 min drive',
      nearby: [{ place: 'Patong Beach', distance: null }],
      amenities: ['3 swimming pools', 'Free WiFi', 'Airport shuttle'],
    });
    expect(check.pages).toHaveLength(3);
  });

  it('takes «beachfront» only when the page marks it, not of the name of a room; a distance not on the page is dropped', () => {
    const hotel = TH(['Cape Dara Resort']);
    const marked = checkFacts({
      answer: CAPE_DARA_ANSWER,
      results: capeDara(true),
      pageUrl: CAPE_DARA,
      hotel,
      manual: false,
    });
    expect(marked.status === 'found' && marked.facts).toMatchObject({
      beachfront: true,
      beach: null,
      airport: null,
      amenities: ['2 swimming pools', 'Fitness centre'],
    });
    const unmarked = checkFacts({
      answer: CAPE_DARA_ANSWER,
      results: capeDara(false),
      pageUrl: CAPE_DARA,
      hotel,
      manual: false,
    });
    expect(unmarked.status === 'found' && unmarked.facts.beachfront).toBe(false);
  });

  it('takes a distance only of its own subject or place, «beachfront» not of «not beachfront», a word only as a word (stage 10, part 52, the final review)', () => {
    const check = checkFacts({
      answer: {
        ...NOTHING,
        beachfront: true,
        beach_distance: '1.7 mi',
        center_distance: '22 mi',
        airport_distance: '1.7 mi',
        nearby: [{ place: 'Patong Beach', distance: '22 mi' }],
        amenities: ['Spa'],
        rooms: [{ name: 'Junior King Suite with Balcony', size: '32 m²', view: null }],
      },
      results: [
        {
          ...ANDAMAN_RESULTS[0]!,
          snippet: `${ANDAMAN_RESULTS[0]!.snippet} Spacious rooms. Deluxe King Room 32 m². Guest review: not beachfront, but the beach is close. Junior King Suite with Balcony`,
        },
      ],
      pageUrl: ANDAMAN,
      hotel: TH(['Andaman Beach Hotel Phuket', 'Andaman Beach Hotel']),
      manual: false,
    });
    expect(check.status === 'found' && check.facts).toMatchObject({
      beachfront: false,
      beach: null,
      center: null,
      airport: null,
      nearby: [{ place: 'Patong Beach', distance: null }],
      amenities: [],
      rooms: [{ name: 'Junior King Suite with Balcony', size: null, view: null }],
    });
  });

  it('leaves out what a guest wrote: a review in quotes or after «Guest review:» is no distance and no mark of the beach (stage 10, part 52, the final review)', () => {
    const check = checkFacts({
      answer: {
        ...NOTHING,
        beachfront: true,
        beach_distance: '50 m',
        amenities: ['Free WiFi', 'Sauna'],
      },
      results: [
        {
          ...ANDAMAN_RESULTS[0]!,
          snippet: `${ANDAMAN_RESULTS[0]!.snippet} “The hotel is beachfront and 50 m from the beach” — a guest. «Beach 50 m, sauna» — гость. Guest review: beachfront, 50 m to the beach and a sauna. Next sentence.`,
        },
      ],
      pageUrl: ANDAMAN,
      hotel: TH(['Andaman Beach Hotel Phuket', 'Andaman Beach Hotel']),
      manual: false,
    });
    expect(check.status === 'found' && check.facts).toMatchObject({
      beachfront: false,
      beach: null,
      amenities: ['Free WiFi'],
    });
  });

  it('refuses the page of another hotel and a search without the page; a page with nothing taken is empty', () => {
    // The page kept is of another hotel than the one asked about.
    expect(
      checkFacts({
        answer: SUITES_ANSWER,
        results: SUITES_RESULTS,
        pageUrl: SUITES,
        hotel: TH(['Cape Dara Resort']),
        manual: false,
      }),
    ).toEqual({ status: 'rejected', reason: 'other_hotel' });
    // A manager set the page: the names are not checked again.
    expect(
      checkFacts({
        answer: SUITES_ANSWER,
        results: SUITES_RESULTS,
        pageUrl: SUITES,
        hotel: TH(['Cape Dara Resort']),
        manual: true,
      }).status,
    ).toBe('found');
    // The search saw other hotels only.
    expect(
      checkFacts({
        answer: SUITES_ANSWER,
        results: SUITES_RESULTS.slice(3),
        pageUrl: SUITES,
        hotel: TH(['Andaman Beach Suites']),
        manual: false,
      }),
    ).toEqual({ status: 'rejected', reason: 'no_page' });
    // The page, but nothing of the answer on it.
    const empty = checkFacts({
      answer: { ...NOTHING, beachfront: true, beach_distance: '10 m', amenities: ['Casino'] },
      results: SUITES_RESULTS,
      pageUrl: SUITES,
      hotel: TH(['Andaman Beach Suites']),
      manual: false,
    });
    expect(empty).toMatchObject({ status: 'empty', facts: NO_FACTS, evidence: [] });
  });

  it('keeps at most 8 places, 15 facilities and 12 rooms, each once', () => {
    const many = Array.from({ length: 20 }, (_, at) => `Place number ${at + 10}`);
    const results: SearchResultPage[] = [
      {
        url: SUITES,
        title: 'Andaman Beach Suites Hotel, Patong Beach',
        snippet: many.join(' . '),
      },
    ];
    const check = checkFacts({
      answer: {
        ...NOTHING,
        nearby: many.map((place) => ({ place, distance: null })),
        amenities: [...many, many[0]!],
        rooms: many.map((name) => ({ name, size: null, view: null })),
      },
      results,
      pageUrl: SUITES,
      hotel: TH(['Andaman Beach Suites']),
      manual: false,
    });
    expect(check.status === 'found' && check.facts.nearby).toHaveLength(8);
    expect(check.status === 'found' && check.facts.amenities).toHaveLength(15);
    expect(check.status === 'found' && check.facts.rooms).toHaveLength(12);
  });

  it('tells the distance in metres and kilometres, about, and the minutes as minutes', () => {
    const cases: [string, string | null][] = [
      ['355 ft', 'около 110 м'],
      ['355 feet', 'около 110 м'],
      ['732 feet', 'около 220 м'],
      ['550 ft', 'около 170 м'],
      ['5 ft', 'около 10 м'],
      ['22 mi', 'около 35 км'],
      ['1.7 mi', 'около 2,7 км'],
      ['0.9 mi', 'около 1,4 км'],
      ['2,350 ft', 'около 720 м'],
      ['300 yards', 'около 270 м'],
      ['150 m', '150 м'],
      ['150 metres from Patong Beach', '150 м'],
      ['2.3 km', '2,3 км'],
      ['15 min walk', '15 минут пешком'],
      ['1 min walk', '1 минута пешком'],
      ['45 min drive', '45 минут на машине'],
      ['22 min', '22 минуты'],
      ['1 000 m', null],
      ['1-2 km', null],
      ['near the beach', null],
    ];
    for (const [raw, words] of cases) expect([raw, distanceWords(raw)]).toEqual([raw, words]);
  });

  it('reads a page of booking.com on any of its hosts and in any language, nothing else', () => {
    for (const url of [
      'https://www.booking.com/hotel/th/cape-dara-resort.en-gb.html?aid=9',
      'https://bookitbutton.booking.com/hotel/th/cape-dara-resort.html',
      'https://w1.booking.com/hotel/th/cape-dara-resort.ru.html',
      'https://booking.com/hotel/th/cape-dara-resort.html',
    ]) {
      expect(bookingPageOf(url)).toBe(CAPE_DARA);
    }
    for (const url of [
      'https://business.booking.com/storage/c4b7e98',
      'https://www.booking.com/region/th/pattaya.html',
      'https://booking.com.evil.example/hotel/th/cape-dara-resort.html',
      'http://www.booking.com/hotel/th/cape-dara-resort.html',
      'not a link',
    ]) {
      expect(bookingPageOf(url)).toBeUndefined();
    }
  });

  it('takes the beach of Booking.com before the agency’s line: on the beach — the first line, not on it — the second for the agency’s first, else the agency’s; none — the agency’s', () => {
    const facts = (beachfront: boolean, beach: string | null) => ({
      ...NO_FACTS,
      beachfront,
      beach,
    });
    expect(bookingBeachOf(facts(true, null))).toEqual({ beachfront: true, distance: null });
    expect(bookingBeachOf(facts(false, '355 ft'))).toEqual({
      beachfront: false,
      distance: 'около 110 м',
    });
    expect(bookingBeachOf(facts(false, null))).toBeUndefined();
    expect(bookingBeachOf(undefined)).toBeUndefined();
    expect(beachLineOf(bookingBeachOf(facts(true, null)), 3)).toBe(1);
    expect(beachLineOf(bookingBeachOf(facts(false, '355 ft')), 1)).toBe(2);
    expect(beachLineOf(bookingBeachOf(facts(false, '355 ft')), 3)).toBe(3);
    expect(beachLineOf(bookingBeachOf(facts(false, '355 ft')), null)).toBeNull();
    expect(beachLineOf(undefined, 1)).toBe(1);
    expect(beachLineOf(undefined, null)).toBeNull();
  });

  it('keeps the facts 90 days, a read that found nothing 14; reads back only what it wrote', () => {
    const now = new Date('2026-12-02T00:00:00Z');
    const ago = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    expect(factsFresh({ status: 'found', readAt: ago(89) }, now)).toBe(true);
    expect(factsFresh({ status: 'found', readAt: ago(90) }, now)).toBe(false);
    expect(factsFresh({ status: 'empty', readAt: ago(13) }, now)).toBe(true);
    expect(factsFresh({ status: 'rejected', readAt: ago(14) }, now)).toBe(false);
    expect(readStoredFacts({ ...NO_FACTS, beach: '355 ft' })).toEqual({
      ...NO_FACTS,
      beach: '355 ft',
    });
    expect(readStoredFacts({ beach: 1 })).toBeUndefined();
  });
});
