import { describe, expect, it } from 'vitest';
import { LATER_PAGES_KEEP, LATER_PAGES_SHARE, type PageLeave, PageTurns } from './search-pages.js';

/** Turns over a limit of `spare.left` requests: each page asked takes one, none at `keep` or less. */
const turnsOf = (most: number, spare: { left: number }, keep = 0) =>
  new PageTurns(
    most,
    (lower): PageLeave => (spare.left <= keep ? 'stop' : spare.left - lower > keep ? 'go' : 'wait'),
    () => {
      spare.left -= 1;
    },
  );

describe('the turns of the later pages of a supplier (stage 10, part 34a)', () => {
  it('keeps what is left for the second pages of every window before a third one', async () => {
    const spare = { left: 3 };
    const turns = turnsOf(8, spare);
    const [a, b, c] = [turns.lane(), turns.lane(), turns.lane()];

    expect(await a.turn()).toBe(true);
    a.done();
    // Two windows may still want their second page: the third of `a` waits, then has none left.
    const third = a.turn();
    expect(await b.turn()).toBe(true);
    b.done();
    expect(await c.turn()).toBe(true);
    c.done();
    expect(await third).toBe(false);
    expect(spare.left).toBe(0);
  });

  it('lets a page wait for a lower one go when that window ends', async () => {
    const spare = { left: 2 };
    const turns = turnsOf(8, spare);
    const [a, b] = [turns.lane(), turns.lane()];
    expect(await a.turn()).toBe(true);
    a.done();

    let third: boolean | undefined;
    const asked = a.turn().then((go) => {
      third = go;
    });
    await Promise.resolve();
    expect(third).toBeUndefined();
    b.end();
    await asked;

    expect(third).toBe(true);
    expect(spare.left).toBe(0);
  });

  it('asks `most` pages at a time', async () => {
    const spare = { left: 10 };
    const turns = turnsOf(1, spare);
    const [a, b] = [turns.lane(), turns.lane()];
    expect(await a.turn()).toBe(true);

    let started = false;
    const next = b.turn().then((go) => {
      started = go;
    });
    await Promise.resolve();
    expect(started).toBe(false);
    a.done();
    await next;

    expect(started).toBe(true);
    expect(spare.left).toBe(8);
  });

  it('gives up every waiting page at once, and a window given up asks nothing more', async () => {
    const spare = { left: 1 };
    const turns = turnsOf(8, spare);
    const [a, b] = [turns.lane(), turns.lane()];

    expect(await a.turn()).toBe(true);
    expect(await b.turn()).toBe(false);
    b.end();
    expect(await b.turn()).toBe(false);
    expect(spare.left).toBe(0);
  });

  it('keeps two requests of the limit and starts no page after 0,6 of the deadline', () => {
    expect(LATER_PAGES_KEEP).toBe(2);
    expect(LATER_PAGES_SHARE).toBe(0.6);
  });
});
