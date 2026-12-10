import { describe, expect, it } from 'vitest';
import { childBedDecision, memoryChildBeds, partyKey } from './child-bed-asks.js';

/*
 * The bed of the only child asked once before the search (stage 10, part 92 — the owner,
 * 2026-12-10: «если всего 1 ребенок то лучше уточнять нужна отдельная кровать или нет»).
 */

const ONE = { adults: 2, childrenAges: [6], ownBedFrom: 2 };

describe('the bed of the only child (stage 10, part 92)', () => {
  it('asks first of a party with one child that needs a place, then searches as the customer said', () => {
    expect(childBedDecision(ONE, null, null, true)).toEqual({
      kind: 'ask',
      keep: { party: '2:6', state: 'asked' },
    });
    const asked = { party: '2:6', state: 'asked' as const };
    expect(childBedDecision(ONE, 'each_own', asked, true)).toEqual({
      kind: 'search',
      places: 'each_own',
      keep: { party: '2:6', state: 'needed' },
    });
    expect(childBedDecision(ONE, 'default', asked, true)).toEqual({
      kind: 'search',
      places: 'default',
      keep: { party: '2:6', state: 'not_needed' },
    });
    // The answer kept: a later search without it searches as said, nothing to keep.
    expect(childBedDecision(ONE, null, { party: '2:6', state: 'needed' }, true)).toEqual({
      kind: 'search',
      places: 'each_own',
    });
  });

  it('never asks twice: the question let pass — both kinds of room', () => {
    expect(childBedDecision(ONE, null, { party: '2:6', state: 'asked' }, true)).toEqual({
      kind: 'search',
      places: 'default',
      keep: { party: '2:6', state: 'any' },
    });
    expect(childBedDecision(ONE, null, { party: '2:6', state: 'any' }, true)).toEqual({
      kind: 'search',
      places: 'default',
    });
  });

  it('asks again of a new party, and not of an infant, of two children or of several rooms', () => {
    expect(
      childBedDecision({ ...ONE, childrenAges: [9] }, null, { party: '2:6', state: 'any' }, true),
    ).toMatchObject({ kind: 'ask', keep: { party: '2:9' } });
    // An infant needs no place; with a child that does — one to ask of.
    expect(childBedDecision({ ...ONE, childrenAges: [1] }, null, null, true)).toEqual({
      kind: 'search',
      places: 'default',
    });
    expect(childBedDecision({ ...ONE, childrenAges: [1, 5] }, null, null, true)).toMatchObject({
      kind: 'ask',
    });
    expect(childBedDecision({ ...ONE, childrenAges: [2, 5] }, null, null, true)).toEqual({
      kind: 'search',
      places: 'default',
    });
    expect(childBedDecision({ ...ONE, childrenAges: [2, 5] }, 'without_ok', null, true)).toEqual({
      kind: 'search',
      places: 'without_ok',
    });
    expect(childBedDecision(ONE, null, null, false)).toEqual({ kind: 'search', places: 'default' });
    expect(childBedDecision({ ...ONE, childrenAges: [] }, null, null, true)).toEqual({
      kind: 'search',
      places: 'default',
    });
  });

  it('keeps the state of a conversation in memory, the ages in any order', async () => {
    const store = memoryChildBeds();
    expect(await store.of('c')).toBeNull();
    await store.keep('c', { party: partyKey(2, [9, 1]), state: 'asked' });
    expect(await store.of('c')).toEqual({ party: '2:1:9', state: 'asked' });
  });
});
