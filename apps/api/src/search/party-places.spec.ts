import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ChildPlaces, PartyFit } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { childBedOf, partyPlaces } from './suitable-variant.js';

/*
 * Whether a variant holds the party (stage 10, part 92 — the owner, 2026-12-10: «зачем вообще
 * показывать номера без доп кроватей или те которые не подходят кол-ву гостей»; the rule of the
 * owner: two adults and two children — a family room, or a room where one child sleeps with the
 * parents and the other has an extra bed; a room without a single place for two children does not
 * do). The placements of the samples (`test/fixtures/samo/variants`), of the tests of the parts
 * 42 and 75, and of the dialogue of 2026-12-10 (Phu Quoc, 2 + children of 2 and 5).
 */

/** The parties of the table, in the order of the letters of an outcome. */
const PARTIES = [
  { adults: 1, childrenAges: [] },
  { adults: 2, childrenAges: [] },
  { adults: 2, childrenAges: [5] },
  { adults: 2, childrenAges: [1] },
  { adults: 2, childrenAges: [2, 5] },
  { adults: 2, childrenAges: [1, 5] },
  { adults: 2, childrenAges: [3, 6, 9] },
  { adults: 3, childrenAges: [] },
  { adults: 3, childrenAges: [7] },
  { adults: 4, childrenAges: [] },
] as const;
const PARTY_NAMES = ['1', '2', '2+5', '2+1', '2+2,5', '2+1,5', '2+3,6,9', '3', '3+7', '4'];
const FIT_OF: Record<string, PartyFit> = { f: 'fits', n: 'not', u: 'unknown' };

/** The outcomes of a placement for each party of PARTIES, by the party's name. */
const outcomes = (
  placement: string | null,
  room: string,
  places?: ChildPlaces,
): Record<string, PartyFit> =>
  Object.fromEntries(
    PARTIES.map((party, at) => [
      PARTY_NAMES[at]!,
      partyPlaces({ placement, room }, { ...party, ...(places ? { places } : {}) }).fit,
    ]),
  );
/** The outcomes written as letters, one a party of PARTIES: f — fits, n — not, u — unknown. */
const expected = (letters: string) =>
  Object.fromEntries(PARTY_NAMES.map((name, at) => [name, FIT_OF[letters[at]!]]));

describe('whether a variant holds the party (stage 10, part 92)', () => {
  it.each([
    // Nothing said: two adults with one child at most fit (one child sleeps with the parents).
    [null, 'Standard Room', 'ffffufuuuu'],
    // Everyone on a place of an adult: the places counted, one child with the parents.
    ['DBL', 'Superior Room', 'ffffnfnnnn'],
    ['TRPL', 'Standard Room', 'ffffffnffn'],
    ['4 PAX', 'Superior Room', 'ffffffffff'],
    ['DBL+EX.BED', 'Deluxe Room', 'ffffffnffn'],
    ['DOUBLE+ADL(E-BED)', 'Deluxe Room', 'ffffffnffn'],
    ['DBL+2ADL(BUNK-BED)', 'Deluxe Room', 'ffffffffff'],
    ['TRPL+ADL(E-BED)', 'Deluxe Room', 'ffffffffff'],
    ['4PAX+ADL(E-BED)', 'Deluxe Room', 'ffffffffff'],
    // Crystal Bay: the extra beds of the whole room; the places of adults first.
    ['1+1(2-5,99) No EXB', 'Standard Room', 'fnnnnnnnnn'],
    ['2+1(2-5,99) No EXB', 'Standard Room', 'ffffnfnnnn'],
    ['2+1(2-5,99) 1 EXB', 'Standard Room', 'ffffffunnn'],
    ['2+2(0-3,99)(4-11,99) No EXB', 'Superior Pool View', 'ffffnfnnnn'],
    ['2+2(2-5,99)(6-11,99) 1 EXB', 'Superior Room', 'ffffffunnn'],
    ['2+3(2-5,99)(6-11,99)(6-11,99) No EXB', 'Superior Room', 'ffffnfnnnn'],
    ['2+3(2-5,99)(6-11,99)(6-11,99) 1 EXB', 'Superior Room', 'ffffffunnn'],
    ['3+1(6-11,99) No EXB', 'Superior Room', 'ffffffnffn'],
    // Stage 10, part 75: the extra beds in words — one for two children, the other with the parents.
    ['2+2(4-11,99)one exb', 'Wyndham Room', 'ffffffunnn'],
    ['2+2(2-11,99) 2 EXB', 'Superior Room', 'fffffffnnn'],
    // Kompas: the mark of each place of a child.
    ['2+1(2-11,99)E-BED', 'Standard Room', 'ffffffunnn'],
    ['2+1(0-9,99)NO E-BED', 'Standard Room', 'ffffufunnn'],
    ['2+2(2-11,99)E-BED(2-11,99)NO E-BED', 'Superior Room', 'ffffffunnn'],
    ['2+2(2-5,99)(6-11,99)', 'Superior Room', 'ffffufunnn'],
    ['4+1(2-11,99)E-BED', 'Superior Room', 'ffffffffff'],
    // The Emirates (stage 10, part 42): sharing, and the extra bed of a child.
    ['2Adult+1chd(6-11.99)sharing', 'Standard Room', 'ffffnfnnnn'],
    ['2AD+1CHD Sharing', 'Standard Room', 'ffffnfnnnn'],
    ['4ADL+1 CHD EXB (5-15.99)', 'Standard Room', 'ffffffffff'],
    ['2ADL+1 CHD EXB (2-11.99)', 'Standard Room', 'ffffffunnn'],
    // The dialogue of 2026-12-10: a family villa of three bedrooms for 2 + 2 — the beds of its
    // bedrooms; more guests than the supplier's 2 + 2, or three adults on its two places of adults:
    // the name and the placement disagree — not known.
    ['2+2(0-3,99)(4-11,99) No EXB', 'Deluxe Family Villa 3-Bedroom Safari', 'ffffffuuuu'],
    [null, '4 Bedroom Pool Villa', 'ffffffffff'],
    // A family room of two places: a child with the parents fits; more — not known.
    ['DBL', 'Family Room', 'ffffufuuuu'],
    // The supplier's most guests: more guests than that do not fit.
    [null, 'Standard Room max 3 pax', 'ffffnfnunn'],
  ] as const)('%s, «%s»: %s', (placement, room, letters) => {
    expect(outcomes(placement, room)).toEqual(expected(letters));
  });

  it.each([
    // Each child a place of its own (the customer asked): no child with the parents.
    ['each_own', 'DBL', 'Superior Room', 'ffnfnnnnnn'],
    ['each_own', null, 'Standard Room', 'ffufuuuuuu'],
    ['each_own', '2+2(4-11,99)one exb', 'Wyndham Room', 'ffffufunnn'],
    ['each_own', null, '4 Bedroom Pool Villa', 'ffffffffff'],
    // Without places of their own (the customer asked for cheaper): the places of the adults only.
    ['without_ok', '2+2(0-3,99)(4-11,99) No EXB', 'Superior Pool View', 'fffffffnnn'],
    ['without_ok', 'DBL', 'Superior Room', 'fffffffnnn'],
    ['without_ok', null, 'Standard Room', 'fffffffuuu'],
  ] as const)('%s: %s, «%s» — %s', (places, placement, room, letters) => {
    expect(outcomes(placement, room, places)).toEqual(expected(letters));
  });

  it('tells why, and how many children have no place of their own', () => {
    const family = { adults: 2, childrenAges: [2, 5] };
    const placed = (placement: string | null, room = 'Superior Room', places?: ChildPlaces) =>
      partyPlaces({ placement, room }, { ...family, ...(places ? { places } : {}) });
    expect(placed('2+2(0-3,99)(4-11,99) No EXB')).toEqual({
      fit: 'not',
      shared: 2,
      family: false,
      kind: 'not',
      reason: 'без своего места остаются 2 детей: можно только одному',
    });
    // One extra bed for two children: the other may sleep with the parents (stage 10, part 75).
    expect(placed('2+2(4-11,99)one exb')).toEqual({
      fit: 'fits',
      shared: 1,
      family: false,
      kind: 'maybe_shared',
      reason: 'без своего места не больше одного ребёнка',
    });
    expect(placed('2+2(2-11,99)E-BED(2-11,99)NO E-BED')).toEqual({
      fit: 'fits',
      shared: 1,
      family: false,
      kind: 'one_shared',
      reason: 'один ребёнок спит с родителями, у остальных свои места',
    });
    expect(placed('4 PAX')).toEqual({
      fit: 'fits',
      shared: 0,
      family: false,
      kind: 'own',
      reason: 'у каждого ребёнка своё место',
    });
    expect(placed('2+2(2-5,99)(6-11,99)')).toEqual({
      fit: 'unknown',
      shared: 2,
      family: false,
      kind: 'unknown',
      reason: 'размещение детей не указано',
    });
    expect(placed(null, 'Deluxe Family Villa 3-Bedroom')).toEqual({
      fit: 'fits',
      shared: 0,
      family: true,
      kind: 'family',
      reason: 'семейный номер или несколько спален',
    });
    expect(placed('2+2(0-3,99)(4-11,99) No EXB', 'Superior', 'without_ok')).toEqual({
      fit: 'fits',
      shared: 2,
      family: false,
      kind: 'shared',
      reason: 'дети без отдельной кровати',
    });
    expect(
      partyPlaces({ placement: 'DBL', room: 'Superior' }, { adults: 3, childrenAges: [] }),
    ).toEqual({
      fit: 'not',
      shared: 0,
      family: false,
      kind: 'not',
      reason: 'мест для взрослых 2, а взрослых 3',
    });
    expect(partyPlaces({ placement: null, room: 'Standard max 3 pax' }, family)).toEqual({
      fit: 'not',
      shared: 0,
      family: false,
      kind: 'not',
      reason: 'вместимость 3, а гостей 4',
    });
    expect(
      partyPlaces({ placement: 'DBL', room: 'Superior' }, { adults: 2, childrenAges: [5] }),
    ).toEqual({
      fit: 'fits',
      shared: 1,
      family: false,
      kind: 'one_shared',
      reason: 'ребёнок спит с родителями',
    });
  });

  it('agrees with the bed of a child of the bot, and says not only where the samples say so', () => {
    const samples = JSON.parse(
      readFileSync(
        path.resolve(import.meta.dirname, '../../test/fixtures/samo/variants/variants.json'),
        'utf8',
      ),
    ) as {
      fields: string[];
      cases: { party: { adults: number; childrenAges: number[] }; variants: unknown[][] }[];
    };
    const at = (name: string) => samples.fields.indexOf(name);
    const read: Record<PartyFit, number> = { fits: 0, not: 0, unknown: 0 };
    for (const one of samples.cases) {
      for (const row of one.variants) {
        const placement = String(row[at('htPlace')]);
        const places = partyPlaces({ placement, room: String(row[at('room')]) }, one.party);
        read[places.fit] += 1;
        // Each child a bed of its own by the bot's reading — the party fits.
        if (childBedOf(placement, one.party.childrenAges) === 'yes') {
          expect([placement, places.fit]).not.toEqual([placement, 'not']);
        }
        if (places.fit === 'not') expect(placement).toMatch(/NO E-BED|ABF|No EXB/u);
      }
    }
    expect(read).toEqual({ fits: 763, not: 8, unknown: 23 });
  });

  it('reads no places of adults of an extra bed alone (`EXB`, `1 EXB`): nothing said of the room', () => {
    for (const placement of ['EXB', '1 EXB', 'EX.BED']) {
      expect([
        placement,
        partyPlaces({ placement, room: 'Garden Bungalow' }, { adults: 2, childrenAges: [] }).fit,
      ]).toEqual([placement, 'fits']);
    }
  });

  it('reads CHD as a place of a child whose bed is not told', () => {
    expect(
      partyPlaces({ placement: 'DBL+2CHD', room: 'Standard' }, { adults: 2, childrenAges: [5, 8] })
        .fit,
    ).toBe('unknown');
    expect(
      partyPlaces({ placement: 'DBL+CHD', room: 'Standard' }, { adults: 2, childrenAges: [5] }),
    ).toMatchObject({ fit: 'fits', kind: 'maybe_shared' });
  });
});
