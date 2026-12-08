import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  childBedOf,
  childrenWithoutBed,
  chooseVariant,
  needsStudy,
  nightFlight,
  type Variant,
} from './suitable-variant.js';

/** The live variants of 2026-11-17 (`apps/api/test/fixtures/samo/variants`, see its README). */
const SAMPLES = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, '../../test/fixtures/samo/variants/variants.json'),
    'utf8',
  ),
) as {
  fields: string[];
  cases: {
    case: string;
    party: { adults: number; childrenAges: number[] };
    variants: unknown[][];
  }[];
};

const at = (name: string): number => SAMPLES.fields.indexOf(name);
/** A row of the samples as the choice reads it. */
const variantOf = (row: readonly unknown[]): Variant => ({
  room: String(row[at('room')]),
  meal: String(row[at('meal')]),
  price: Number(row[at('price')]),
  placement: String(row[at('htPlace')]),
});
/** The choice of the case `name`: the chosen as `[room, placement, meal, price]`, and the rest. */
const chosenOf = (name: string) => {
  const found = SAMPLES.cases.find((one) => one.case === name);
  if (found === undefined) throw new Error(`no sample ${name}`);
  const choice = chooseVariant(found.variants.map(variantOf), found.party)!;
  const { room, placement, meal, price } = choice.chosen;
  return {
    chosen: [room, placement, meal, price],
    why: choice.why,
    childBed: choice.childBed,
    minuses: choice.minuses,
    cheapest: choice.cheapest.price,
  };
};

describe('the bed of a child in a placement of the live answers (stage 9, part 6)', () => {
  it.each([
    // Everyone on a place of an adult.
    ['TRPL', [5], 'yes'],
    ['3 PAX', [5], 'yes'],
    ['4 PAX', [3, 9], 'yes'],
    ['DOUBLE+ADL(E-BED)', [5], 'yes'],
    ['DBL+2ADL(BUNK-BED)', [7], 'yes'],
    ['DBL+EX.BED', [5], 'yes'],
    // Two in the room: the child has the second place.
    ['1+1(2-5,99) No EXB', [4], 'yes'],
    // The Emirates and Crystal Bay, the test chat of 2026-12-02: the extra bed named after the
    // place of the child without a number before it.
    ['2Adult+1chd(6-11.99)exb', [9], 'yes'],
    ['2Ad+1CHD(6-11.99)EXB', [9], 'yes'],
    ['2+1(4-11,99)exb', [9], 'yes'],
    ['2+1(2-5,99)exb', [5], 'yes'],
    ['2+1(2-11,99) Extra Bed', [9], 'yes'],
    ['2+2(2-11,99)exb(2-11,99)', [9, 6], 'unknown'],
    ['2+1(2-5,99) No EXB', [5], 'no'],
    ['1+1(0-11,99)', [4], 'yes'],
    // Kompas: the mark of each place of a child.
    ['2+1(0-9,99)NO E-BED', [5], 'no'],
    ['2+1(4-11,99)ABF', [5], 'no'],
    ['4+1(2-4,99)ABF', [2, 6, 11], 'no'],
    ['2+1(2-11,99)E-BED', [5], 'yes'],
    ['2+1(4-11,99)BUNK-BED', [5], 'yes'],
    ['4+1(2-11,99)E-BED', [2, 6, 11], 'yes'],
    ['2+2(2-11,99)E-BED(2-11,99)NO E-BED', [3, 9], 'no'],
    ['2+2(2-11,99)E-BED(2-11,99)ABF', [3, 9], 'no'],
    // Crystal Bay: the extra beds of the whole room.
    ['2+1(2-5,99) No EXB', [5], 'no'],
    ['2+2(2-5,99)(6-11,99)No EXB', [3, 9], 'no'],
    ['2+1(2-5,99) 1 EXB', [5], 'yes'],
    ['3+1(6-11,99) 1 EXB', [3, 9], 'yes'],
    ['2+3(2-5,99)(6-11,99)(6-11,99) 1 EXB', [2, 6, 11], 'unknown'],
    // Stage 10, part 75 (the owner, 2026-12-08: «3. найди в интернете что означает»; EXB — an
    // extra bed): the extra beds of the room in words, and counted against as many children as
    // `N+M` names — `2+2(4-11,99)one exb` (Wyndham Grand Phu Quoc, the message of a manager): one
    // extra bed for two children, their ages written once; how the second sleeps it does not tell.
    ['2+2(4-11,99)one exb', [5, 8], 'unknown'],
    ['2+2(4-11,99)ONE EXB', [5, 8], 'unknown'],
    ['2+2(4-11,99)two exb', [5, 8], 'yes'],
    ['2+1(4-11,99)one exb', [5], 'yes'],
    ['2+1(2-11,99) one extra bed', [5], 'yes'],
    ['2+2(2-11,99) 2 EXB', [5, 8], 'yes'],
    ['2+2(2-11,99) 1 EXB', [5, 8], 'unknown'],
    ['2+2(2-11,99) No EXB', [5, 8], 'no'],
    ['2+2(2-11,99) No EXB', [1, 5], 'no'],
    // The owner, 2026-12-08: an infant takes no extra bed of the room — one extra bed is enough for
    // the child of 5 beside an infant in a cot.
    ['2+2(0-11,99) 1 EXB', [1, 5], 'yes'],
    ['2+2(0-11,99)one exb', [1, 5], 'yes'],
    // Kompas marks each place: one place written for two children still does not tell.
    ['2+2(0-11,99)', [3, 9], 'unknown'],
    // No mark: the placement does not tell.
    ['2+1(2-5,99)', [5], 'unknown'],
    ['2+2(2-5,99)(6-11,99)', [3, 9], 'unknown'],
    ['2+3(0-11,99)', [2, 6, 11], 'unknown'],
    [null, [5], 'unknown'],
    // An infant needs no bed of its own.
    ['2+1(0-2,99)', [1], 'yes'],
    ['DBL', [1], 'yes'],
    // The Emirates (stage 10, part 42: the dialogue of 01.12.2026): «sharing» — the child shares a
    // bed, «1 CHD EXB» — an extra bed of the child; the age with a dot, letters after the adults.
    ['2Adult+1chd(6-11.99)sharing', [9], 'no'],
    ['4Adult+1chd(6-11.99)sharing', [16, 9], 'no'],
    ['2AD+1CHD(6-11.99)Sharing', [9], 'no'],
    ['2AD+1CHD Sharing', [9], 'no'],
    ['4AD+1CHD(6-11.99)Sharing', [16, 9], 'no'],
    ['4ADL+1 CHD EXB (5-15.99)', [16, 9], 'yes'],
    ['2ADL+1 CHD EXB (2-11.99)', [9], 'yes'],
    ['1Adult+1chd(2-11.99)sharing', [5], 'yes'],
    ['2AD+1CHD(6-11.99)', [9], 'unknown'],
  ] as const)('%s with children %j — %s', (placement, ages, bed) => {
    expect(childBedOf(placement, ages)).toBe(bed);
  });

  it.each([
    ['3+1(2-8,99)no exb', [5, 8], 1],
    ['2+2(2-11,99)E-BED(2-11,99)NO E-BED', [5, 8], 1],
    ['2+2(2-5,99)(6-11,99) No EXB', [5, 8], 2],
    ['2+2(0-1,99)NO E-BED(2-11,99)NO E-BED', [1, 5], 1],
    ['2+2(2-5,99)(6-11,99)exb', [5, 8], 0],
    // Stage 10, part 75: both children on places of children, the room without an extra bed.
    ['2+2(2-11,99) No EXB', [5, 8], 2],
    ['2+2(2-11,99) No EXB', [1, 5], 1],
    ['2+2(4-11,99)one exb', [5, 8], 0],
  ] as const)('%s with children %j — %i without a bed of their own', (placement, ages, count) => {
    expect(childrenWithoutBed(placement, ages)).toBe(count);
  });

  it('says no only where a placement of the samples says so, and reads every one of them', () => {
    const read = { yes: 0, no: 0, unknown: 0 };
    for (const one of SAMPLES.cases) {
      if (!one.party.childrenAges.some((age) => age >= 2)) continue;
      for (const variant of one.variants.map(variantOf)) {
        const bed = childBedOf(variant.placement, one.party.childrenAges);
        read[bed] += 1;
        if (bed === 'no') expect(variant.placement).toMatch(/NO E-BED|ABF|No EXB/u);
      }
    }

    expect(read).toEqual({ yes: 301, no: 140, unknown: 155 });
  });
});

describe('the variant of a hotel that suits the party (stage 9, part 6)', () => {
  it('gives a child of 5 a bed of its own over the cheapest without one', () => {
    expect(chosenOf('kompas.almaty-thailand.2ad-5.1')).toEqual({
      chosen: ['FAMILY ROOM (KING+SINGLE BED)', 'TRPL', 'RO', 2496.56],
      why: ['child_bed'],
      childBed: 'yes',
      minuses: ['room_only'],
      cheapest: 2348.77,
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-5.2')).toMatchObject({
      chosen: ['Sea Breeze Room', '2+1(2-11,99)E-BED', 'BB', 2734.02],
      why: ['child_bed'],
      cheapest: 2676.15,
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-5.3')).toMatchObject({
      chosen: ['VILLA ONE BEDROOM SUITE WITH PRIVATE POOL', '2+1(2-9,99)E-BED', 'BB', 3126.55],
      why: ['child_bed', 'meal'],
      minuses: [],
      cheapest: 2682.1,
    });
    expect(chosenOf('crystalbay.almaty-vietnam.2ad-5.1')).toMatchObject({
      chosen: ['Superior Garden View', '2+1(2-5,99) 1 EXB', 'BB', 2134.94],
      why: ['child_bed'],
      cheapest: 2069,
    });
  });

  it('gives two children the cheapest that suits, no family room over it, and tells when no variant has a bed for each', () => {
    // Stage 10, part 65 (the owner, 2026-12-08: «надо выбирать самый дешевый из подходящих
    // номеров»): the rule «семейный номер от 2 детей» of 2026-11-17 is cancelled — the family room
    // of 2 964.17 is no longer chosen over the cheaper room that suits.
    expect(chosenOf('crystalbay.almaty-vietnam.2ad-3-9.1')).toEqual({
      chosen: ['Superior Garden View', '2+2(2-5,99)(6-11,99) 1 EXB', 'BB', 2735.05],
      why: ['child_bed'],
      childBed: 'unknown',
      minuses: ['child_bed_unknown'],
      cheapest: 2682.3,
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-2-6-11.1')).toMatchObject({
      chosen: ['FAMILY ROOM (2 KING BED)', '4+1(2-9,99)E-BED', 'RO', 4052.03],
      why: ['child_bed'],
      minuses: ['room_only'],
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-3-9.1')).toEqual({
      chosen: ['DELUXE (DOUBLE BED)', '2+2(2-11,99)E-BED(2-11,99)ABF', 'BB', 3207.82],
      why: ['meal'],
      childBed: 'no',
      minuses: ['no_child_bed'],
      cheapest: 3045.78,
    });
  });

  it('gives an infant a meal but no bed of its own, and four adults the cheapest', () => {
    expect(chosenOf('kompas.bishkek-turkey.2ad-1.1')).toEqual({
      chosen: ['STANDARD ROOM', '2+1(0-2,99)', 'BB', 1020.01],
      why: ['meal'],
      childBed: null,
      minuses: [],
      cheapest: 989.24,
    });
    expect(chosenOf('crystalbay.almaty-vietnam.4ad.1')).toMatchObject({
      why: [],
      childBed: null,
      cheapest: 2918.01,
    });
    expect(chosenOf('crystalbay.almaty-vietnam.4ad.1').chosen[3]).toBe(2918.01);
  });

  it('gives three adults and a child a bed of its own only over a cheaper one', () => {
    expect(chosenOf('crystalbay.almaty-vietnam.3ad-7.2')).toMatchObject({ why: ['child_bed'] });
  });

  it('chooses the Deluxe of Sheraton over the dearer Suite: no family room over the cheapest that suits (stage 10, part 65)', () => {
    // The dialogue of 2026-12-08: two adults and children of 5 and 8, the Suite of 7 029 was listed
    // for «семейный номер»; the owner: «надо выбирать самый дешевый из подходящих номеров».
    const exb = '2+2(2-5,99)(6-11,99)exb';
    const choice = chooseVariant(
      [
        { room: 'Sea View Suite', meal: 'BB', price: 7_029, placement: exb },
        { room: 'DELUXE SEA VIEW ROOM KING BED', meal: 'BB', price: 6_847, placement: exb },
        {
          room: 'DELUXE SEA VIEW ROOM KING BED',
          meal: 'BB',
          price: 6_600,
          placement: '2+2(2-5,99)(6-11,99) No EXB',
        },
      ],
      { adults: 2, childrenAges: [5, 8] },
    )!;

    expect(choice.chosen).toMatchObject({ room: 'DELUXE SEA VIEW ROOM KING BED', price: 6_847 });
    expect(choice).toMatchObject({
      why: ['child_bed'],
      childBed: 'unknown',
      minuses: ['child_bed_unknown'],
    });
    expect(choice.cheapest.price).toBe(6_600);
  });

  it('at one price, gives the children a place of their own over a placement that does not tell', () => {
    expect(chosenOf('kompas.bishkek-turkey.2ad-3-9.1')).toMatchObject({
      chosen: ['STD ROOM WITHOUT AIR CONDITIONER', '4 PAX', 'BB', 1764.64],
      why: ['meal'],
      childBed: 'yes',
      minuses: [],
    });
  });

  it('leaves a couple the cheapest variant, and studies a party with children only', () => {
    const couples = SAMPLES.cases.filter(
      (one) => one.party.adults === 2 && one.party.childrenAges.length === 0,
    );
    expect(couples).toHaveLength(10);
    for (const one of couples) {
      const variants = one.variants.map(variantOf);
      const choice = chooseVariant(variants, one.party)!;
      expect(choice).toMatchObject({ why: [], childBed: null, minuses: [] });
      expect(choice.chosen).toBe(choice.cheapest);
      expect(choice.chosen.price).toBe(Math.min(...variants.map((variant) => variant.price)));
    }
    expect(needsStudy({ adults: 2, childrenAges: [] })).toBe(false);
    expect(needsStudy({ adults: 3, childrenAges: [] })).toBe(false);
    expect(needsStudy({ adults: 4, childrenAges: [] })).toBe(false);
    expect(needsStudy({ adults: 2, childrenAges: [1] })).toBe(true);
  });

  it('puts a room without a window back, and chooses nothing of no variants', () => {
    const plain = { meal: 'BB', placement: 'DBL' };
    const choice = chooseVariant(
      [
        { ...plain, room: 'Standard NO WINDOW', price: 500 },
        { ...plain, room: 'Standard', price: 520 },
      ],
      { adults: 2, childrenAges: [] },
    );

    expect(choice?.chosen.room).toBe('Standard');
    expect(choice?.cheapest.room).toBe('Standard');
    expect(chooseVariant([], { adults: 2, childrenAges: [5] })).toBeUndefined();
  });

  it('changes the variant of these cases of the samples, and of no other', () => {
    const changed = SAMPLES.cases.flatMap((one) => {
      const choice = chooseVariant(one.variants.map(variantOf), one.party)!;
      return choice.chosen === choice.cheapest
        ? []
        : [[one.case, choice.cheapest.price, choice.chosen.price, choice.why.join('+')]];
    });

    expect(changed).toEqual([
      ['crystalbay.almaty-vietnam.2ad-2-6-11.1', 3414.27, 3480.21, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-2-6-11.2', 4181.57, 4304.65, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-3-9.1', 2682.3, 2735.05, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-3-9.3', 2811.96, 2827.34, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-5.1', 2069, 2134.94, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-5.2', 2352.51, 2418.44, 'child_bed'],
      ['crystalbay.almaty-vietnam.3ad-7.2', 3262.78, 3368.56, 'child_bed'],
      ['crystalbay.almaty-vietnam.3ad-7.3', 2926.53, 3032.3, 'child_bed'],
      ['kompas.almaty-thailand.1ad-4.1', 1624.38, 1716.97, 'meal'],
      ['kompas.almaty-thailand.1ad-4.2', 1824.71, 1895.72, 'meal'],
      ['kompas.almaty-thailand.1ad-4.3', 1832.71, 1879.01, 'meal'],
      ['kompas.almaty-thailand.2ad-1.1', 1664.38, 1756.97, 'meal'],
      ['kompas.almaty-thailand.2ad-2-6-11.1', 3913.15, 4052.03, 'child_bed'],
      ['kompas.almaty-thailand.2ad-2-6-11.2', 4860.77, 5061.47, 'child_bed'],
      ['kompas.almaty-thailand.2ad-3-9.1', 3045.78, 3207.82, 'meal'],
      ['kompas.almaty-thailand.2ad-3-9.3', 3100.96, 3239.85, 'child_bed'],
      ['kompas.almaty-thailand.2ad-5.1', 2348.77, 2496.56, 'child_bed'],
      ['kompas.almaty-thailand.2ad-5.2', 2676.15, 2734.02, 'child_bed'],
      ['kompas.almaty-thailand.2ad-5.3', 2682.1, 3126.55, 'child_bed+meal'],
      ['kompas.almaty-thailand.3ad-7.1', 3100.96, 3239.85, 'child_bed'],
      ['kompas.almaty-thailand.3ad-7.2', 4054.2, 4103.26, 'child_bed'],
      ['kompas.bishkek-turkey.1ad-4.1', 865.51, 891.66, 'meal'],
      ['kompas.bishkek-turkey.2ad-1.1', 989.24, 1020.01, 'meal'],
      ['kompas.bishkek-turkey.2ad-3-9.1', 1549.25, 1764.64, 'meal'],
      ['kompas.bishkek-turkey.2ad-3-9.2', 2172.33, 2326.18, 'meal'],
      ['kompas.bishkek-turkey.2ad-5.1', 1223.24, 1254.01, 'meal'],
      ['kompas.bishkek-turkey.3ad-7.1', 1616.25, 1831.64, 'meal'],
    ]);
  });

  it('tells a flight there in the deep of the night: every time of it before 05:00', () => {
    expect(nightFlight(['01:40'])).toBe(true);
    expect(nightFlight(['00:30', '04:59'])).toBe(true);
    expect(nightFlight(['00:30', '10:15'])).toBe(false);
    expect(nightFlight(['05:00'])).toBe(false);
    expect(nightFlight([])).toBe(false);
    expect(nightFlight(undefined)).toBe(false);
  });
});
