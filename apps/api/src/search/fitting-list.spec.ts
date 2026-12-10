import { describe, expect, it } from 'vitest';
import { fittingPool, fittingVariants } from './fitting-list.js';
import { pickChartersFirst } from './offer-pick.js';

/*
 * The candidates of the AI's list a party may be offered (stage 10, part 92 — the owner,
 * 2026-12-10: «говорить клиенту только подходящие варианты»).
 */

const offer = (hotel: string, placement: string | null, room = 'Standard Room') => ({
  hotel,
  stored: { room, raw: placement === null ? {} : { placement } },
});
const FAMILY = { adults: 2, childrenAges: [2, 5] };

describe('the candidates a party may be offered (stage 10, part 92)', () => {
  it('drops what does not hold the party, and keeps what is not known while the fitting hotels are fewer than the list', () => {
    const pool = [
      offer('a', '2+2(0-3,99)(4-11,99) No EXB'),
      offer('b', '2+2(4-11,99)one exb'),
      offer('c', '2+2(2-5,99)(6-11,99)'),
      offer('d', null, 'Deluxe Family Villa 3-Bedroom'),
    ];

    expect(fittingPool(pool, FAMILY, 5)).toEqual({
      pool: [pool[1], pool[2], pool[3]],
      unknown: ['c'],
      hotels: 4,
    });
    // Two hotels hold the party, a list of two: the one not known to stays out.
    expect(fittingPool(pool, FAMILY, 2)).toEqual({
      pool: [pool[1], pool[3]],
      unknown: [],
      hotels: 4,
    });
  });

  it('keeps a hotel by its offer that holds the party, though a cheaper one of it does not', () => {
    const pool = [offer('a', '2+2(0-3,99)(4-11,99) No EXB'), offer('a', '2+2(2-11,99) 1 EXB')];

    expect(fittingPool(pool, FAMILY, 5).pool).toEqual([pool[1]]);
  });

  it('leaves nothing when no hotel holds the party, and counts the hotels looked at', () => {
    const pool = [offer('a', '2+2(2-11,99) No EXB'), offer('b', 'DBL'), offer('b', 'DBL')];

    expect(fittingPool(pool, FAMILY, 5)).toEqual({ pool: [], unknown: [], hotels: 2 });
  });

  it('reads the fit a study told, and drops three adults of a room for two', () => {
    const studied = { ...offer('a', '2+2(2-11,99) No EXB'), fit: 'fits' as const };
    expect(fittingPool([studied], FAMILY, 5).pool).toEqual([studied]);
    const adults = [offer('a', 'DBL'), offer('b', 'TRPL'), offer('c', 'DBL+EXB')];
    expect(fittingPool(adults, { adults: 3, childrenAges: [] }, 5).pool).toEqual([
      adults[1],
      adults[2],
    ]);
  });

  it('asks a place of its own for each child when the customer did', () => {
    const pool = [offer('a', 'DBL'), offer('b', 'TRPL')];
    const party = { adults: 2, childrenAges: [5], places: 'each_own' as const };

    expect(fittingPool(pool, party, 5).pool).toEqual([pool[1]]);
    expect(fittingPool(pool, { ...party, places: 'default' }, 5).pool).toEqual(pool);
  });

  it('keeps the variants of one hotel that hold the party, cheapest first, the unknown ones only to fill the list, and counts the rest', () => {
    const rows = [
      offer('a', '2+2(0-3,99)(4-11,99) No EXB', 'Deluxe'),
      offer('a', '2+2(0-3,99)(4-11,99) No EXB', 'Superior'),
      offer('a', '2+2(2-5,99)(6-11,99)', 'Garden'),
      offer('a', '2+2(4-11,99)one exb', 'Sea View'),
      offer('a', null, 'Two Bedroom Villa'),
    ].map((one) => one.stored);

    expect(fittingVariants(rows, FAMILY, 5)).toEqual({
      offers: [rows[2], rows[3], rows[4]],
      notFitting: 2,
    });
    expect(fittingVariants(rows, FAMILY, 2)).toEqual({ offers: [rows[3], rows[4]], notFitting: 2 });
    // Asked for the cheaper rooms without the beds: each, cheapest first.
    expect(fittingVariants(rows, { ...FAMILY, places: 'without_ok' }, 2)).toEqual({
      offers: [rows[0], rows[1]],
      notFitting: 0,
    });
  });

  it('lists the hotels that hold the party before those not known to (stage 10, part 92)', () => {
    const c = (hotel: string, price: number, placement: string) => ({
      id: hotel,
      hotel,
      room: 'Standard Room',
      meal: 'BB',
      stars: 4,
      price,
      rated: false,
      block: false,
      stored: { room: 'Standard Room', raw: { placement } },
    });
    const party = { adults: 2, childrenAges: [5, 8] };
    const fitting = fittingPool(
      [
        c('U1', 100, '2+2(2-5,99)(6-11,99)'),
        c('U2', 110, '2+2(2-5,99)(6-11,99)'),
        c('U3', 120, '2+2(2-5,99)(6-11,99)'),
        c('F1', 300, '2+2(2-11,99)E-BED(2-11,99)NO E-BED'),
        c('F2', 310, 'TRPL'),
      ],
      party,
      3,
    );
    const unknown = new Set(fitting.unknown);
    const pool = fitting.pool.map((one) =>
      unknown.has(one.hotel) ? { ...one, placesUnknown: true } : one,
    );
    expect(
      pickChartersFirst(pool, {
        limit: 3,
        starsAsked: [],
        mealAsked: false,
        agencyPlaces: 0,
        childrenAges: [5, 8],
      }).map(({ offer }) => offer.hotel),
    ).toEqual(['U1', 'F1', 'F2']);
  });
});
