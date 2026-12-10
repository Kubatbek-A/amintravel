import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_CHILD_PLACES_LINES, SALES_TRIM_LINES } from './prompt-additions.js';

const MIGRATION_0124 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0124_child_places.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the bed of the only child asked before the search in the rules (stage 10, part 92)', () => {
  it('is the text of migration 0124, word for word: the line of 0092 said anew in the active text', () => {
    expect(quotedIn(MIGRATION_0124)).toEqual(SALES_CHILD_PLACES_LINES.flat());
    expect(MIGRATION_0124).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0124).toContain('char_length("content") > 20000');
    // The line replaced is the one 0092 left.
    const [[was]] = SALES_CHILD_PLACES_LINES as [[string, string]];
    expect(SALES_TRIM_LINES.map(([, now]) => now)).toContain(was);
  });

  it('asks of one child only, once, with the other data, and says the rule of two children; short hyphens', () => {
    const [[, now]] = SALES_CHILD_PLACES_LINES as [[string, string]];
    expect(now).toContain('нужна ли ему отдельная кровать');
    expect(now).toContain('второй раз не спрашивай');
    expect(now).toContain('Детей двое и больше - не спрашивай');
    expect(now).not.toMatch(/[—–]/u);
    expect(now.length).toBeLessThan(450);
  });
});
