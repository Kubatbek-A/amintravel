import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_NO_RATING, SALES_RATING_LINES } from './prompt-additions.js';

const MIGRATION_0074 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0074_sales_no_rating.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the rating of the guests out of system.sales (stage 10, part 35a)', () => {
  it('is the text of migration 0074, word for word: the two lines changed, the block added to the active text once', () => {
    const [first, second] = SALES_RATING_LINES;
    expect(quotedIn(MIGRATION_0074)).toEqual([
      first![0],
      second![0],
      second![1],
      SALES_NO_RATING,
      SALES_NO_RATING.split('\n')[0],
    ]);
    expect(first![1]).toBe('');
    expect(MIGRATION_0074).toContain(`replace("content", $prompt$${first![0]}$prompt$, '')`);
    expect(MIGRATION_0074).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('leaves no rating in the lines changed', () => {
    for (const [was, now] of SALES_RATING_LINES) {
      expect(was).toContain('оценка гостей');
      expect(now).not.toMatch(/оценк|отзыв|рейтинг/u);
    }
  });

  it('tells the model to name no score, to give the link of the hotel or the manager, with short hyphens', () => {
    for (const words of ['«/10»', 'Booking.com', 'hotel_link', 'get_offer_details', 'менеджер']) {
      expect([words, SALES_NO_RATING.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_NO_RATING).not.toMatch(/[—–]/u);
    for (const line of SALES_NO_RATING.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
