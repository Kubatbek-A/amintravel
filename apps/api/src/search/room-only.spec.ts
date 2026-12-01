import { describe, expect, it } from 'vitest';
import { asksRoomOnly, dropRoomOnly, isRoomOnly, onlyRoomOnly } from './room-only.js';

/*
 * The offers without a meal (stage 10, part 42 — the owner of 01.12.2026: «room only никогда не
 * добавляем в подборку. только когда клиент просит»).
 */

const offer = (meal: string, mealGroup?: string) => ({
  meal,
  raw: mealGroup === undefined ? {} : { mealGroup },
});

describe('the offers without a meal (stage 10, part 42)', () => {
  it('reads the meal group of the supplier first, then the meal', () => {
    expect(isRoomOnly(offer('RO'))).toBe(true);
    expect(isRoomOnly(offer('Room Only'))).toBe(true);
    expect(isRoomOnly(offer('ROOM ONLY'))).toBe(true);
    expect(isRoomOnly(offer('OB'))).toBe(true);
    expect(isRoomOnly(offer('BB'))).toBe(false);
    expect(isRoomOnly(offer('UAI'))).toBe(false);
    // The hotel's own word of its meal is not read when the group is known.
    expect(isRoomOnly(offer('GLORIA RO', 'AI'))).toBe(false);
    expect(isRoomOnly(offer('STANDARD', 'ROOM ONLY'))).toBe(true);
    // A meal of no class («по программе») is not room only.
    expect(isRoomOnly(offer('по программе'))).toBe(false);
  });

  it('knows the customer asked for no meal by a meal of that class', () => {
    expect(asksRoomOnly(['RO'])).toBe(true);
    expect(asksRoomOnly(['BB', 'ROOM ONLY'])).toBe(true);
    expect(asksRoomOnly(['без питания'])).toBe(true);
    expect(asksRoomOnly(['BB'])).toBe(false);
    expect(asksRoomOnly([])).toBe(false);
    expect(asksRoomOnly(undefined)).toBe(false);
  });

  it('leaves them out, unless nothing else is: then keeps every one and says so', () => {
    const ro = offer('RO');
    const bb = offer('BB');
    expect(dropRoomOnly([ro, bb, ro])).toEqual({ kept: [bb], dropped: 2, only: false });
    expect(dropRoomOnly([bb])).toEqual({ kept: [bb], dropped: 0, only: false });
    expect(dropRoomOnly([ro, ro])).toEqual({ kept: [ro, ro], dropped: 0, only: true });
    expect(dropRoomOnly([])).toEqual({ kept: [], dropped: 0, only: false });
  });

  it('tells a list of nothing but them', () => {
    expect(onlyRoomOnly([offer('RO'), offer('Room Only')])).toBe(true);
    expect(onlyRoomOnly([offer('RO'), offer('BB')])).toBe(false);
    expect(onlyRoomOnly([])).toBe(false);
  });
});
