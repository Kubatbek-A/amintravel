import { describe, expect, it } from 'vitest';
import {
  PRIORITY_HOTEL_BEACH_LINES,
  PRIORITY_HOTEL_KINDS,
  PRIORITY_HOTEL_MARKS,
  PRIORITY_HOTEL_NOTE_MAX,
  PRIORITY_HOTEL_SEGMENTS,
  PriorityHotelErrorCode,
  PriorityHotelInputSchema,
  PriorityHotelListQuerySchema,
} from './priority-hotels.js';
import { OFFER_PICK_REASONS, SearchResultsSchema } from './search.js';
import { SETTINGS } from './settings.js';

/** The agency's hotels (stage 10, part 1): what the panel sends and the search gives. */
describe('the contracts of the agency hotels', () => {
  it('names the kinds, the segments and the marks', () => {
    expect(PRIORITY_HOTEL_KINDS).toEqual(['hotel', 'chain']);
    expect(PRIORITY_HOTEL_SEGMENTS).toEqual(['budget', 'middle', 'premium', 'lux']);
    expect(PRIORITY_HOTEL_MARKS).toEqual(['first', 'listed', 'last']);
    expect(PriorityHotelErrorCode).toEqual({
      notFound: 'PRIORITY_HOTEL_NOT_FOUND',
      exists: 'PRIORITY_HOTEL_EXISTS',
    });
  });

  it('takes a hotel with the country and the name only, the rest by default', () => {
    expect(PriorityHotelInputSchema.parse({ country: 'Турция', name: 'LAGO HOTEL' })).toEqual({
      country: 'Турция',
      resort: null,
      name: 'LAGO HOTEL',
      kind: 'hotel',
      aliases: [],
      segment: null,
      first: false,
      last: false,
      adultsOnlyFrom: null,
      beachLine: null,
      note: null,
      active: true,
    });
  });

  it('refuses a hotel advised first and last at once, a blank name, a long note, an age out of range', () => {
    const hotel = { country: 'Турция', name: 'LAGO HOTEL' };
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, first: true, last: true }).success).toBe(
      false,
    );
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, name: '   ' }).success).toBe(false);
    expect(
      PriorityHotelInputSchema.safeParse({
        ...hotel,
        note: 'н'.repeat(PRIORITY_HOTEL_NOTE_MAX + 1),
      }).success,
    ).toBe(false);
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, adultsOnlyFrom: 0 }).success).toBe(false);
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, adultsOnlyFrom: 18 }).success).toBe(true);
    expect(PriorityHotelInputSchema.safeParse({ ...hotel, other: 1 }).success).toBe(false);
  });

  it('takes the line of the beach of a hotel, 1 to 3, never of a chain (stage 10, part 7)', () => {
    const hotel = { country: 'Турция', name: 'LAGO HOTEL' };
    expect(PRIORITY_HOTEL_BEACH_LINES).toEqual([1, 2, 3]);
    expect(PriorityHotelInputSchema.parse({ ...hotel, beachLine: 1 }).beachLine).toBe(1);
    for (const beachLine of [0, 4, 1.5, '1']) {
      expect(PriorityHotelInputSchema.safeParse({ ...hotel, beachLine }).success).toBe(false);
    }
    expect(
      PriorityHotelInputSchema.safeParse({ ...hotel, kind: 'chain', beachLine: 2 }).success,
    ).toBe(false);
    expect(
      PriorityHotelInputSchema.safeParse({ ...hotel, kind: 'chain', beachLine: null }).success,
    ).toBe(true);
  });

  it('reads the filters of the list from the address', () => {
    expect(
      PriorityHotelListQuerySchema.parse({ active: 'false', offset: '100', mark: 'first' }),
    ).toEqual({ active: false, offset: 100, mark: 'first' });
    expect(PriorityHotelListQuerySchema.safeParse({ mark: 'top' }).success).toBe(false);
  });

  it('gives the AI the reason agency_pick and the agency note of an offer', () => {
    expect(OFFER_PICK_REASONS).toEqual([
      'cheapest',
      'agency_pick',
      'top_rated',
      'block',
      'family_room',
      'more',
    ]);
    const id = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
    const results = {
      kind: 'results',
      searchId: id,
      partial: false,
      cached: false,
      searchedAt: '2026-11-17T05:00:00.000Z',
      suppliers: [],
      total: 0,
      offers: [],
      picks: { [id]: 'agency_pick' },
      agencyNotes: { [id]: 'турфирма советует в первую очередь; премиум' },
    };
    expect(SearchResultsSchema.parse(results)).toEqual(results);
  });

  it('gives the agency hotels every place of the list by default, 0 switching them off (stage 10, part 2)', () => {
    expect(SETTINGS['search.priorityPlaces'].default).toBe(20);
    expect(SETTINGS['search.priorityPlaces'].input).toEqual({
      kind: 'integer',
      min: 0,
      max: 20,
      unit: 'count',
    });
    // As many as the longest list of the AI: «все 5» of a list of five, whatever its length.
    expect(SETTINGS['search.offersForAi'].input).toMatchObject({
      max: SETTINGS['search.priorityPlaces'].default,
    });
  });
});
