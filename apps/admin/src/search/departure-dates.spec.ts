import type { PanelDepartureDatesResponse, PanelDepartureDay } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { departureNoteOf } from './departure-dates.js';

/*
 * The line under the dates of the form (stage 10, part 74; part 75 — the legend of the days; part
 * 76 — the kinds of the days by the prices of the tours, the prices loading or not got).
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
  it('names the kinds of the days, then the prices loading or not got, then who did not answer', () => {
    expect(
      departureNoteOf(
        true,
        query(answer([{ date: '2027-01-12', seats: 'none' }], [true, false])),
        { loading: true, failed: false, silent: ['Kompas'] },
        ['priced', 'none', 'pending'],
      ),
    ).toEqual({
      kind: 'shown',
      kinds: ['priced', 'none', 'pending'],
      prices: 'loading',
      silent: ['Crystal Bay', 'Kompas'],
    });
    expect(
      departureNoteOf(true, query(answer([])), { ...PRICES, failed: true }, ['pending']),
    ).toEqual({ kind: 'shown', kinds: ['pending'], prices: 'failed', silent: [] });
    expect(departureNoteOf(true, query(answer([])), PRICES, ['priced'])).toEqual({
      kind: 'shown',
      kinds: ['priced'],
      prices: null,
      silent: [],
    });
  });

  it('says the days load while nothing is there yet', () => {
    expect(departureNoteOf(true, query(undefined, { isPending: true }), PRICES, [])).toEqual({
      kind: 'loading',
      kinds: [],
      prices: null,
      silent: [],
    });
    expect(departureNoteOf(true, query(answer([])), { ...PRICES, loading: true }, [])?.kind).toBe(
      'loading',
    );
  });

  it('says there are none, that none were got, or nothing without the city and the country', () => {
    expect(departureNoteOf(true, query(answer([])), PRICES, [])).toEqual({
      kind: 'none',
      kinds: [],
      prices: null,
      silent: [],
    });
    expect(
      departureNoteOf(true, query(answer([], [false, false])), { ...PRICES, failed: true }, []),
    ).toEqual({ kind: 'failed', kinds: [], prices: null, silent: [] });
    expect(
      departureNoteOf(true, query(undefined, { isError: true }), { ...PRICES, failed: true }, []),
    ).toEqual({ kind: 'failed', kinds: [], prices: null, silent: [] });
    // The days of departure not got, the prices answered without a tour: none, and who is silent.
    expect(departureNoteOf(true, query(answer([], [false])), PRICES, [])).toEqual({
      kind: 'none',
      kinds: [],
      prices: null,
      silent: ['Kompas'],
    });
    expect(departureNoteOf(false, query(undefined, { isPending: true }), PRICES, [])).toBeNull();
  });
});
