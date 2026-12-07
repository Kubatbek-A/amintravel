import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOOKING_CALC_ACTIONS } from './samo-adapter.js';

/** `apps/api/src`. */
const SRC = path.resolve(import.meta.dirname, '../..');

/** The code of the application: every `.ts` file of `src` but the tests. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(at);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [at] : [];
  });
}

describe('the methods of the booking the code may call (stage 10, parts 41, 51 and 60)', () => {
  it('are those of the price of a draft, the flights of its scheduled flight and the choice of one in the draft, in their order', () => {
    expect(BOOKING_CALC_ACTIONS).toEqual([
      'Booking_Init',
      'Booking_GetClaimInfo',
      'Booking_CalcClaim',
      'Booking_GetFreights',
      'Booking_SetFreight',
    ]);
  });

  it('are the only methods of the booking the code names: no claim saved, no tourist, no service, no flight, nothing deleted', () => {
    const named = new Set<string>();
    for (const file of sources(SRC)) {
      for (const match of readFileSync(file, 'utf8').matchAll(/Booking_[A-Za-z]+/g)) {
        named.add(match[0]);
      }
    }
    expect([...named].sort()).toEqual([...BOOKING_CALC_ACTIONS].sort());
  });

  it('never save a claim and never take a tourist: the flight of the draft is the one change (the owner, 2026-12-07)', () => {
    const changing =
      /^Booking_(?:Set|Save|Update|Add|Remove|Delete|Create|Change|Confirm|Annul|Cancel|Pay|Person|People)/u;
    for (const name of BOOKING_CALC_ACTIONS.filter((one) => one !== 'Booking_SetFreight')) {
      expect([name, changing.test(name)]).toEqual([name, false]);
    }
    for (const name of [
      'Booking_SaveClaim',
      'Booking_UpdatePeople',
      'Booking_SetService',
      'Booking_DeleteClaim',
    ]) {
      expect(BOOKING_CALC_ACTIONS).not.toContain(name);
    }
  });
});
