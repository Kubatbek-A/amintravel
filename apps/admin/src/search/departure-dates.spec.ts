import type { PanelDepartureDatesResponse, PanelDepartureDay } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { departureNoteOf } from './departure-dates.js';

/*
 * The line under the dates of the form (stage 10, part 74; part 75 — the legend of the seats of
 * the days; part 77 — the prices loading or not got). Part 81 (the owner, 2026-12-09: «почему
 * отличается от компаса? … сделай как у них»): the colours are the seats alone — the days of
 * departure load, are none or were not got whatever the prices do; the prices only add a word.
 */

const answer = (
  days: PanelDepartureDay[],
  answered: boolean[] = [true],
): PanelDepartureDatesResponse => ({
  dates: days.map((day) => day.date),
  days,
  suppliers: answered.map((ok, at) => ({
    supplier: at === 0 ? 'kompas' : 'crystalbay',
    name: at === 0 ? 'Kompas' : 'Crystal Bay',
    ok,
  })),
});

const query = (
  data: PanelDepartureDatesResponse | undefined,
  more: { isPending?: boolean; isError?: boolean; isPlaceholderData?: boolean } = {},
) => ({ data, isPending: false, isError: false, ...more });

const PRICES = { loading: false, failed: false, silent: [] };

describe('the line under the dates of the form', () => {
  it('names the seats of the days, then the prices loading or not got, then who did not answer', () => {
    expect(
      departureNoteOf(
        true,
        query(answer([{ date: '2027-01-12', seats: 'none' }], [true, false])),
        { loading: true, failed: false, silent: ['Kompas'] },
        ['seats', 'few', 'none'],
      ),
    ).toEqual({
      kind: 'shown',
      kinds: ['seats', 'few', 'none'],
      prices: 'loading',
      silent: ['Crystal Bay', 'Kompas'],
    });
    expect(
      departureNoteOf(true, query(answer([])), { ...PRICES, failed: true }, ['unknown']),
    ).toEqual({ kind: 'shown', kinds: ['unknown'], prices: 'failed', silent: [] });
    expect(departureNoteOf(true, query(answer([])), PRICES, ['seats'])).toEqual({
      kind: 'shown',
      kinds: ['seats'],
      prices: null,
      silent: [],
    });
  });

  it('says the days load while the days of departure load — the prices do not hold it', () => {
    expect(departureNoteOf(true, query(undefined, { isPending: true }), PRICES, [])).toEqual({
      kind: 'loading',
      kinds: [],
      prices: null,
      silent: [],
    });
    expect(
      departureNoteOf(true, query(answer([]), { isPlaceholderData: true }), PRICES, [])?.kind,
    ).toBe('loading');
    // The days of departure answered with none while the prices load: none, at once.
    expect(departureNoteOf(true, query(answer([])), { ...PRICES, loading: true }, [])?.kind).toBe(
      'none',
    );
  });

  it('says there are none, that none were got, or nothing without the city and the country', () => {
    expect(departureNoteOf(true, query(answer([])), PRICES, [])).toEqual({
      kind: 'none',
      kinds: [],
      prices: null,
      silent: [],
    });
    // Nobody sells the direction: none, not «not got».
    expect(
      departureNoteOf(true, query({ dates: [], days: [], suppliers: [] }), PRICES, [])?.kind,
    ).toBe('none');
    expect(departureNoteOf(true, query(answer([], [false, false])), PRICES, [])).toEqual({
      kind: 'failed',
      kinds: [],
      prices: null,
      silent: [],
    });
    // The days of departure not got: not got, whatever the prices answered (they colour nothing).
    expect(departureNoteOf(true, query(undefined, { isError: true }), PRICES, [])).toEqual({
      kind: 'failed',
      kinds: [],
      prices: null,
      silent: [],
    });
    expect(departureNoteOf(true, query(answer([], [false])), PRICES, [])?.kind).toBe('failed');
    // The days answered without a day, the prices not by one: none, and who is silent.
    expect(
      departureNoteOf(true, query(answer([])), { ...PRICES, silent: ['Crystal Bay'] }, []),
    ).toEqual({ kind: 'none', kinds: [], prices: null, silent: ['Crystal Bay'] });
    expect(departureNoteOf(false, query(undefined, { isPending: true }), PRICES, [])).toBeNull();
  });
});
