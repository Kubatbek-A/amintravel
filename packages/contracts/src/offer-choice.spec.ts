import { describe, expect, it } from 'vitest';
import {
  CHILD_BEDS,
  OFFER_CHOICE_MINUSES,
  OFFER_CHOICE_REASONS,
  OfferChoiceSchema,
  SearchResultsSchema,
} from './search.js';
import { SETTINGS } from './settings.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
/** The family room of two adults and a child of 5 at BAAN SS KARON (Kompas, 2026-11-17). */
const CHOICE = {
  why: ['child_bed'],
  childBed: 'yes',
  familyRoom: null,
  minuses: ['room_only', 'night_flight'],
  cheaper: {
    room: 'STANDARD ROOM',
    placement: '2+1(0-9,99)NO E-BED',
    meal: 'RO',
    price: 2348.77,
    currency: 'USD',
    priceKgs: null,
  },
  variants: 10,
};

describe('the variant of a hotel the AI is given for a family (stage 9, part 6)', () => {
  it('names the reasons, the beds of a child and what does not suit', () => {
    expect(OFFER_CHOICE_REASONS).toEqual(['child_bed', 'family_room', 'meal']);
    expect(CHILD_BEDS).toEqual(['yes', 'no', 'unknown']);
    expect(OFFER_CHOICE_MINUSES).toEqual([
      'no_child_bed',
      'child_bed_unknown',
      'no_family_room',
      'room_only',
      'night_flight',
    ]);
  });

  it('gives the AI the variant of each hotel studied, by the id of the offer', () => {
    const results = {
      kind: 'results',
      searchId: ID,
      partial: false,
      cached: false,
      searchedAt: '2026-11-17T05:00:00.000Z',
      suppliers: [],
      total: 0,
      offers: [],
      choices: { [ID]: CHOICE },
    };

    expect(SearchResultsSchema.parse(results)).toEqual(results);
    expect(OfferChoiceSchema.safeParse({ ...CHOICE, why: ['cheapest'] }).success).toBe(false);
    expect(OfferChoiceSchema.safeParse({ ...CHOICE, cheaper: null, childBed: null }).success).toBe(
      true,
    );
  });

  it('studies 12 hotels by default, 0 switching the study off', () => {
    expect(SETTINGS['search.studyHotels'].default).toBe(12);
    expect(SETTINGS['search.studyHotels'].input).toEqual({
      kind: 'integer',
      min: 0,
      max: 20,
      unit: 'count',
    });
  });
});
