import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { DEPARTURE_PRICES_STALE_MS } from './use-search.js';

describe('the queries of the «Поиск туров» page', () => {
  // Stage 10, part 80: the page does not ask the prices of the days again before the server would
  // ask the suppliers; the days of a search done add to them at once all the same (part 79).
  it('keeps the prices of the days as long as the server keeps them by default', () => {
    expect(DEPARTURE_PRICES_STALE_MS).toBe(
      SETTINGS['search.departurePricesMinutes'].default * 60_000,
    );
  });
});
