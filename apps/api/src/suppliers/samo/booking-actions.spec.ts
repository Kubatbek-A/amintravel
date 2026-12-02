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

describe('the methods of the booking the code may call (stage 10, parts 41 and 51)', () => {
  it('are the three of the price of a draft and the flights of its scheduled flight, in their order', () => {
    expect(BOOKING_CALC_ACTIONS).toEqual([
      'Booking_Init',
      'Booking_GetClaimInfo',
      'Booking_CalcClaim',
      'Booking_GetFreights',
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

  it('never change a draft or a claim and never take a tourist: none sets, saves, updates, adds, removes or deletes', () => {
    const changing =
      /^Booking_(?:Set|Save|Update|Add|Remove|Delete|Create|Change|Confirm|Annul|Cancel|Pay|Person|People)/u;
    for (const name of BOOKING_CALC_ACTIONS) {
      expect([name, changing.test(name)]).toEqual([name, false]);
    }
    for (const name of [
      'Booking_SetFreight',
      'Booking_SaveClaim',
      'Booking_UpdatePeople',
      'Booking_SetService',
      'Booking_DeleteClaim',
    ]) {
      expect(BOOKING_CALC_ACTIONS).not.toContain(name);
    }
  });
});
