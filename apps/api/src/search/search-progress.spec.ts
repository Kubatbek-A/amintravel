import type { SearchSupplierStatus } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { SEARCH_PROGRESS_MAX, SEARCH_PROGRESS_TTL_MS, SearchProgress } from './search-progress.js';

/* Who has answered a search of the panel while it runs (stage 10, part 45). */

const status = (supplier: string, offers = 3): SearchSupplierStatus => ({
  supplier,
  name: supplier,
  outcome: 'ok',
  requests: 1,
  offers,
  narrowed: false,
  error: null,
  busy: false,
  skipReason: null,
});

describe('who has answered a search so far (stage 10, part 45)', () => {
  it('tells the suppliers in the order they answered, a later answer of one in place of its first', () => {
    const progress = new SearchProgress();

    expect(progress.of('a')).toEqual([]);
    progress.tell('a', status('crystalbay'));
    progress.tell('a', status('kompas'));
    progress.tell('b', status('kompas', 9));
    progress.tell('a', status('crystalbay', 5));

    expect(progress.of('a').map((one) => [one.supplier, one.offers])).toEqual([
      ['kompas', 3],
      ['crystalbay', 5],
    ]);
    expect(progress.of('b')).toHaveLength(1);
  });

  it('forgets a search a while after its last answer, and the oldest beyond the limit', () => {
    let now = 0;
    const progress = new SearchProgress(() => now);
    progress.tell('old', status('kompas'));
    now = SEARCH_PROGRESS_TTL_MS + 1;

    expect(progress.of('old')).toEqual([]);

    for (let at = 0; at <= SEARCH_PROGRESS_MAX; at += 1) progress.tell(`s${at}`, status('kompas'));
    expect(progress.of('s0')).toEqual([]);
    expect(progress.of(`s${SEARCH_PROGRESS_MAX}`)).toHaveLength(1);
  });
});
