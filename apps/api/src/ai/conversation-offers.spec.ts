import { describe, expect, it } from 'vitest';
import {
  findPlaced,
  latestPlaced,
  offerLabel,
  offerRef,
  placeOffers,
} from './conversation-offers.js';

/** A row of a conversation's offers: its number, its search and, in the database, when shown. */
const row = (number: number, searchId: string, shownAt?: Date) => ({
  number,
  searchId,
  ...(shownAt === undefined ? {} : { shownAt }),
});
const at = (minute: number) => new Date(Date.UTC(2026, 9, 28, 6, minute));

/** The lists of the offers a conversation was shown (stage 6, part 5d). */
describe('the places of the offers in their lists', () => {
  it('labels an offer by its place, №1, №2, …', () => {
    expect(offerLabel(1)).toBe('№1');
    expect(offerLabel(12)).toBe('№12');
  });

  it('reads a place (№3, 3, #3) and a number of the old kind (T3, т3); nothing else', () => {
    expect(['№3', '№ 3', ' 3 ', '#3', '3'].map(offerRef)).toEqual(
      Array.from({ length: 5 }, () => ({ kind: 'index', index: 3 })),
    );
    expect(['T7', 't7', 'Т7', ' T12 '].map(offerRef)).toEqual([
      { kind: 'number', number: 7 },
      { kind: 'number', number: 7 },
      { kind: 'number', number: 7 },
      { kind: 'number', number: 12 },
    ]);
    expect(['№0', 'T0', 'X1', 'T1.5', 'T-1', '', 'Hotel 3', '3/2'].map(offerRef)).toEqual(
      Array.from({ length: 8 }, () => undefined),
    );
  });

  it('counts the places from 1 in every list, the lists from the first shown, the current one the shown last', () => {
    const placed = placeOffers([
      row(4, 'b', at(2)),
      row(1, 'a', at(1)),
      row(2, 'a', at(1)),
      row(5, 'b', at(2)),
      row(3, 'a', at(1)),
    ]);

    expect(placed.map((offer) => [offer.number, offer.list, offer.index, offer.current])).toEqual([
      [1, 1, 1, false],
      [2, 1, 2, false],
      [3, 1, 3, false],
      [4, 2, 1, true],
      [5, 2, 2, true],
    ]);
  });

  it('makes a list shown again the current one, and without times takes the latest numbers', () => {
    const again = placeOffers([row(1, 'a', at(5)), row(2, 'a', at(5)), row(3, 'b', at(2))]);
    expect(again.map((offer) => [offer.list, offer.current])).toEqual([
      [1, true],
      [1, true],
      [2, false],
    ]);

    const timeless = placeOffers([row(1, 'a'), row(2, 'b'), row(3, 'b')]);
    expect(timeless.map((offer) => [offer.list, offer.index, offer.current])).toEqual([
      [1, 1, false],
      [2, 1, true],
      [2, 2, true],
    ]);
    expect(placeOffers([])).toEqual([]);
  });

  it('finds an offer by its place in the current list, in a named list, or by its old number', () => {
    const placed = placeOffers([row(1, 'a'), row(2, 'a'), row(3, 'b'), row(4, 'b')]);

    expect(findPlaced(placed, '№2')?.number).toBe(4);
    expect(findPlaced(placed, '2', null)?.number).toBe(4);
    expect(findPlaced(placed, '№2', 1)?.number).toBe(2);
    expect(findPlaced(placed, '№2', 2)?.number).toBe(4);
    expect(findPlaced(placed, 'T2')?.number).toBe(2);
    expect(findPlaced(placed, 'T2', 2)?.number).toBe(2);
    expect(findPlaced(placed, '№3')).toBeUndefined();
    expect(findPlaced(placed, '№1', 3)).toBeUndefined();
    expect(findPlaced(placed, 'T9')).toBeUndefined();
    expect(findPlaced(placed, 'Hotel 1')).toBeUndefined();
  });

  it('gives the turn the current list first, then the earlier lists whole while they fit', () => {
    const placed = placeOffers([
      row(1, 'a'),
      row(2, 'a'),
      row(3, 'b'),
      row(4, 'b'),
      row(5, 'b'),
      row(6, 'c'),
      row(7, 'c'),
    ]);

    expect(latestPlaced(placed, 16).map((offer) => offer.number)).toEqual([6, 7, 3, 4, 5, 1, 2]);
    // The list before the current one does not fit whole: left out, not cut in the middle.
    expect(latestPlaced(placed, 4).map((offer) => offer.number)).toEqual([6, 7]);
    expect(latestPlaced(placed, 5).map((offer) => offer.number)).toEqual([6, 7, 3, 4, 5]);
    // The current list itself is cut to the limit.
    expect(latestPlaced(placed, 1).map((offer) => offer.number)).toEqual([6]);
    expect(latestPlaced([], 10)).toEqual([]);
  });
});
