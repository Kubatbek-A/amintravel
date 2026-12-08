import type { PanelDepartureDatesResponse, PanelDepartureDay } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { departureNoteOf } from './departure-dates.js';

/*
 * The line under the dates of the form (stage 10, part 74; part 75 — the legend of the seats of the
 * days: the owner, 2026-12-08, «только дни с местами. там где нет мест но есть вылеты красить
 * красным. а где мало мест желтым»).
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

describe('the line under the dates of the form', () => {
  it('names the seats the days have, the best first, and who did not answer', () => {
    expect(
      departureNoteOf(
        true,
        query(
          answer(
            [
              { date: '2027-01-12', seats: 'none' },
              { date: '2027-01-10', seats: 'unknown' },
              { date: '2027-01-11', seats: 'seats' },
              { date: '2027-01-13', seats: 'unknown' },
            ],
            [true, false],
          ),
        ),
      ),
    ).toEqual({ kind: 'shown', seats: ['seats', 'unknown', 'none'], silent: ['Crystal Bay'] });
    expect(departureNoteOf(true, query(answer([{ date: '2027-01-10', seats: 'few' }])))).toEqual({
      kind: 'shown',
      seats: ['few'],
      silent: [],
    });
  });

  it('says the days load — another party of the direction too, while the colours of the one before stay', () => {
    expect(departureNoteOf(true, query(undefined, { isPending: true }))).toEqual({
      kind: 'loading',
      seats: [],
      silent: [],
    });
    expect(
      departureNoteOf(
        true,
        query(answer([{ date: '2027-01-10', seats: 'seats' }]), { isPlaceholderData: true }),
      ),
    ).toEqual({ kind: 'loading', seats: [], silent: [] });
  });

  it('says there are none, that none were got, or nothing without the city and the country', () => {
    expect(departureNoteOf(true, query(answer([])))).toEqual({
      kind: 'none',
      seats: [],
      silent: [],
    });
    expect(departureNoteOf(true, query(answer([], [false, false])))).toEqual({
      kind: 'failed',
      seats: [],
      silent: [],
    });
    expect(departureNoteOf(true, query(undefined, { isError: true }))).toEqual({
      kind: 'failed',
      seats: [],
      silent: [],
    });
    expect(departureNoteOf(false, query(undefined, { isPending: true }))).toBeNull();
  });
});
