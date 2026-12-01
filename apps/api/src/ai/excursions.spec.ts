import { describe, expect, it } from 'vitest';
import { excursionOf, excursionsForAi, excursionsOf, excursionTitle } from './excursions.js';

/*
 * The excursions of a package by their names (stage 10, part 47): the live lines of Kompas
 * (`SearchTour_PACKET` of the samples kompas.block-almaty-phuket and kompas.gds-almaty-bangkok, the
 * dialogue of 01.12.2026), the line of the tests of the list and the made-up one of ai-eval.
 */

const PHUKET =
  'Экскурсии: TH: Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)';
const PATTAYA = 'Экскурсии: TH: TK Group Exc City Tour Pattaya (free, 4 ч)';
const SHARJAH = 'Экскурсии: AE: Group Exc Sharjah City Tour (free, 4 ч)';

describe('the name of an excursion of a package (stage 10, part 47)', () => {
  it('reads the live names: the service words, the code of the country and the marks of the supplier left out', () => {
    expect(excursionOf(PHUKET)).toEqual({
      name: 'Discovery Tour Phuket',
      program: 'Храм Ват Чалонг, змеиная ферма, королевская аптека, ювелирный и латексный центр',
      hours: '5',
      stopped: false,
    });
    expect(excursionOf(PATTAYA)).toEqual({
      name: 'City Tour Pattaya',
      program: null,
      hours: '4',
      stopped: false,
    });
    expect(excursionOf(SHARJAH)).toMatchObject({ name: 'Sharjah City Tour', hours: '4' });
    expect(excursionOf('Экскурсии: TH: Discovery Tour')).toEqual({
      name: 'Discovery Tour',
      program: null,
      hours: null,
      stopped: false,
    });
    expect(excursionOf('Экскурсии: TR: Group Exc Old Town Kemer (free, 4 ч)')).toMatchObject({
      name: 'Old Town Kemer',
      hours: '4',
    });
  });

  it('keeps a bracket that is not of the supplier’s marks, reads hours in other words, and the stop', () => {
    expect(
      excursionOf('Экскурсии: VN: Ind Exc Grand World (Phu Quoc) (paid, 3.5 h)', true),
    ).toEqual({
      name: 'Grand World (Phu Quoc)',
      program: null,
      hours: '3.5',
      stopped: true,
      paid: true,
    });
    expect(excursionOf('Excursion: SIC Phi Phi Islands (6 часов)')).toMatchObject({
      name: 'Phi Phi Islands',
      hours: '6',
    });
    // Nothing but the service words: no excursion to tell.
    expect(excursionOf('Экскурсии: TH: Group Exc')).toBeNull();
  });

  it('keeps «Individual» (it tells an individual from a group one), and a time of day does not split the name', () => {
    expect(excursionOf('Экскурсии: TH: Individual Desert Safari (free, 5 ч)')).toMatchObject({
      name: 'Individual Desert Safari',
      program: null,
    });
    expect(excursionOf('Экскурсии: TH: Ind Exc Desert Safari')).toMatchObject({
      name: 'Desert Safari',
    });
    expect(excursionOf('Экскурсии: TH: Sightseeing 10:00 Old Town')).toMatchObject({
      name: 'Sightseeing 10:00 Old Town',
      program: null,
    });
    expect(excursionOf('Экскурсии: TH: Sightseeing 10:00: Храм+рынок')).toMatchObject({
      name: 'Sightseeing 10:00',
      program: 'Храм, рынок',
    });
  });

  it('gives the model a paid excursion as it is: «paid», not «in the price»', () => {
    const paid = excursionOf('Экскурсии: VN: Ind Exc Grand World (paid, 3 ч)')!;
    expect(paid.paid).toBe(true);
    expect(excursionsForAi([paid])).toEqual([
      { name: 'Grand World', program: null, duration: '3 ч', paid: true },
    ]);
    expect(excursionOf(PATTAYA)!.paid).toBeUndefined();
  });

  it('reads the excursions of a package, the other lines left out', () => {
    const line = (kind: 'flight' | 'excursion', name: string, stopped = false) => ({
      kind,
      name,
      stopped,
    });

    expect(
      excursionsOf([line('flight', 'Алматы -> Пхукет'), line('excursion', PHUKET, true)]),
    ).toEqual([{ ...excursionOf(PHUKET)!, stopped: true }]);
    expect(excursionsOf(null)).toEqual([]);
  });

  it('tells the model the name, what it is made of, its hours and that it is in the price', () => {
    expect(excursionsForAi([excursionOf(PHUKET)!, excursionOf(PATTAYA, true)!])).toEqual([
      {
        name: 'Discovery Tour Phuket',
        program: 'Храм Ват Чалонг, змеиная ферма, королевская аптека, ювелирный и латексный центр',
        duration: '5 ч',
        in_price: true,
      },
      { name: 'City Tour Pattaya', program: null, duration: '4 ч', in_price: true, stopped: true },
    ]);
  });

  it('writes the short title of the list, its hours in the words of the language', () => {
    expect(excursionTitle(excursionOf(PHUKET)!)).toBe('Discovery Tour Phuket (5 ч)');
    expect(excursionTitle(excursionOf(PATTAYA)!, 'саат')).toBe('City Tour Pattaya (4 саат)');
    expect(excursionTitle(excursionOf('Экскурсии: TH: Discovery Tour')!)).toBe('Discovery Tour');
  });
});
