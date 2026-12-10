import type { OfferChoice } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { Search } from '../db/schema.js';
import type { StoredVariants } from './hotel-variants.js';
import {
  fitsSearch,
  OfferStudy,
  offerChoiceOf,
  studiedVariant,
  studyTally,
} from './offer-study.js';
import { normalizeName } from './search-plan.js';
import type { StoredOffer } from './search-store.js';
import { chooseVariant } from './suitable-variant.js';

/** An offer of a search of a family, as the store gives it. */
const stored = (id: string, extra: Partial<StoredOffer> = {}): StoredOffer => ({
  id,
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: `0x${id}`,
  request: {},
  hotelExternalId: '52145',
  hotelName: 'BAAN SS KARON',
  resortExternalId: '1321',
  resortName: 'Карон',
  stars: 3,
  category: '3*',
  room: 'STANDARD ROOM',
  meal: 'RO',
  checkIn: '2026-12-20',
  nights: 7,
  adults: 2,
  childrenAges: [5],
  price: 2348.77,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  hotelKey: null,
  createdAt: new Date('2026-11-17T05:00:00.000Z'),
  ...extra,
});
const PARENT = { query: {} } as Pick<Search, 'query'>;
const searchOf = (id: string, resultCount: number) => ({ id, resultCount }) as Search;

describe('the study of the hotels of a family’s list (stage 9, part 6)', () => {
  it('asks every hotel at once and gives the variants of those that answered in time, by the id of the offer', async () => {
    const calls: { id: string; conversationId?: string; signal?: AbortSignal }[] = [];
    const lines: { level: string; fields: Record<string, unknown> }[] = [];
    const answers: Record<string, () => Promise<StoredVariants>> = {
      a: () => Promise.resolve({ kind: 'found', search: searchOf('search-a', 2), cached: false }),
      b: () => Promise.resolve({ kind: 'failed', error: 'timeout' }),
      // Past the deadline: not waited for.
      c: () => new Promise<StoredVariants>(() => undefined),
      d: () => Promise.reject(new Error('the database is down')),
      // Nothing of the hotel can be sold: it stays as the search found it.
      e: () => Promise.resolve({ kind: 'found', search: searchOf('search-e', 0), cached: true }),
    };
    const study = new OfferStudy(
      {
        storedVariants: (offer, _parent, options = {}) => {
          calls.push({ id: offer.id, ...options });
          return answers[offer.id]!();
        },
      },
      {
        page: (searchId) =>
          Promise.resolve(searchId === 'search-a' ? [stored('a1'), stored('a2')] : []),
      },
      {
        info: (fields) => lines.push({ level: 'info', fields }),
        warn: (fields) => lines.push({ level: 'warn', fields }),
      },
    );

    const studied = await study.study(
      ['a', 'b', 'c', 'd', 'e'].map((id) => stored(id)),
      PARENT,
      { conversationId: 'conversation', deadlineMs: 50 },
    );

    expect([...studied.keys()]).toEqual(['a']);
    expect(studied.get('a')!.map((offer) => offer.id)).toEqual(['a1', 'a2']);
    expect(
      calls.map((call) => [call.id, call.conversationId, call.signal instanceof AbortSignal]),
    ).toEqual(['a', 'b', 'c', 'd', 'e'].map((id) => [id, 'conversation', true]));
    expect(lines).toEqual([
      { level: 'warn', fields: { err: expect.any(Error) as unknown, offerId: 'd' } },
      {
        level: 'info',
        fields: {
          hotels: 5,
          studied: 1,
          failed: 2,
          late: true,
          durationMs: expect.any(Number) as number,
        },
      },
    ]);
  });

  it('asks the variants without a meal only of a search that asked for them (stage 10, part 42)', async () => {
    const calls: { id: string; roomOnly?: boolean }[] = [];
    const study = new OfferStudy(
      {
        storedVariants: (offer, _parent, options = {}) => {
          calls.push({
            id: offer.id,
            ...(options.roomOnly === undefined ? {} : { roomOnly: options.roomOnly }),
          });
          return Promise.resolve({
            kind: 'found',
            search: searchOf(`search-${offer.id}`, 0),
            cached: false,
          });
        },
      },
      { page: () => Promise.resolve([]) },
      { info: () => undefined, warn: () => undefined },
    );

    await study.study([stored('a')], { query: { meals: [] } } as never);
    await study.study([stored('b')], { query: { meals: ['RO'] } } as never);

    expect(calls).toEqual([{ id: 'a' }, { id: 'b', roomOnly: true }]);
  });

  it('keeps the variants of the study as long as the search says (stage 10, part 49)', async () => {
    const calls: (number | undefined)[] = [];
    const study = new OfferStudy(
      {
        storedVariants: (_offer, _parent, options = {}) => {
          calls.push(options.reuseMinutes);
          return Promise.resolve({ kind: 'found', search: searchOf('s', 0), cached: true });
        },
      },
      { page: () => Promise.resolve([]) },
      { info: () => undefined, warn: () => undefined },
    );

    await study.study([stored('a')], PARENT, { reuseMinutes: 30 });
    await study.study([stored('b')], PARENT);

    expect(calls).toEqual([30, undefined]);
  });

  it('tells how many hotels of the shortlist were studied and listed, and the farthest place listed (stage 10, part 49)', () => {
    const one = (id: string, hotel: string, studied = false) => ({
      hotel,
      stored: { id },
      ...(studied ? { choice: {} } : {}),
    });
    // The shortlist in its order: h1 studied (two variants), h2 not, h3 studied, h4 studied.
    const pool = [
      one('a', 'h1', true),
      one('a2', 'h1', true),
      one('b', 'h2'),
      one('c', 'h3', true),
      one('d', 'h4', true),
    ];

    expect(studyTally(pool, new Set(['a', 'a2', 'c']))).toEqual({
      shortlist: 4,
      studied: 3,
      listed: 2,
      listedStudied: 2,
      deepest: 3,
    });
    expect(studyTally(pool, new Set(['b']))).toEqual({
      shortlist: 4,
      studied: 3,
      listed: 1,
      listedStudied: 0,
      deepest: 2,
    });
    expect(studyTally([], new Set())).toEqual({
      shortlist: 0,
      studied: 0,
      listed: 0,
      listedStudied: 0,
      deepest: 0,
    });
  });

  it('asks nothing of no hotels', async () => {
    const study = new OfferStudy(
      { storedVariants: () => Promise.reject(new Error('not asked')) },
      { page: () => Promise.reject(new Error('not asked')) },
      { info: () => undefined, warn: () => undefined },
    );

    expect(await study.study([], PARENT)).toEqual(new Map());
  });

  it('takes a variant only within the budget and of the meal the customer named', () => {
    const rates = { USD: 87.5 };
    const meals = new Set([normalizeName('BB')]);
    const variant = (meal: string, price: number, currency = 'USD') => ({ meal, price, currency });

    expect(fitsSearch(variant('HB', 900), { meals: [] }, meals, rates)).toBe(true);
    expect(fitsSearch(variant('HB', 900), { meals: ['Завтраки'] }, meals, rates)).toBe(false);
    expect(fitsSearch(variant('BB', 900), { meals: ['Завтраки'] }, meals, rates)).toBe(true);
    const budget = { max: 1_000, currency: 'USD' as const };
    expect(fitsSearch(variant('BB', 1_000), { meals: [], budget }, meals, rates)).toBe(true);
    expect(fitsSearch(variant('BB', 1_001), { meals: [], budget }, meals, rates)).toBe(false);
    // No rate of the currency: the budget does not apply, as in the search.
    expect(fitsSearch(variant('BB', 5_000, 'EUR'), { meals: [], budget }, meals, rates)).toBe(true);
  });

  it('tells the AI the variant chosen, the cheaper one and a flight at night with children', () => {
    const cheap = stored('cheap', {
      raw: { placement: '2+1(0-9,99)NO E-BED', departureTimes: ['01:40'] },
    });
    const family = stored('family', {
      room: 'FAMILY ROOM (KING+SINGLE BED)',
      price: 2496.56,
      raw: { placement: 'TRPL', departureTimes: ['01:40'] },
    });
    // Stage 10, part 92: a child of two adults may sleep with them — a bed of its own is chosen over
    // the cheaper when the customer asked it (`each_own`).
    const party = { adults: 2, childrenAges: [5], places: 'each_own' as const };
    const choice = chooseVariant([cheap, family].map(studiedVariant), party)!;
    expect(
      chooseVariant([cheap, family].map(studiedVariant), { ...party, places: 'default' })!.chosen
        .room,
    ).toBe('STANDARD ROOM');

    expect(offerChoiceOf(choice, party, 2)).toEqual<OfferChoice>({
      why: ['child_bed'],
      childBed: 'yes',
      minuses: ['room_only', 'night_flight'],
      cheaper: {
        room: 'STANDARD ROOM',
        placement: '2+1(0-9,99)NO E-BED',
        meal: 'RO',
        price: 2348.77,
        currency: 'USD',
        priceKgs: null,
      },
      variants: 2,
    });
    // Four adults: the flight at night is told with children only.
    const adults = { adults: 4, childrenAges: [] };
    const alone = chooseVariant([family].map(studiedVariant), adults)!;
    expect(offerChoiceOf(alone, adults, 1)).toEqual<OfferChoice>({
      why: [],
      childBed: null,
      minuses: [],
      cheaper: null,
      variants: 1,
    });
  });
});
