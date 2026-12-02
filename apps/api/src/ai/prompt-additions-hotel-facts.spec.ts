import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_HOTEL_FACTS } from './prompt-additions.js';

const MIGRATION_0095 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0095_sales_hotel_facts.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the facts of a hotel in the rules of the sales (stage 10, part 52)', () => {
  it('is the text of migration 0095, word for word: the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0095)).toEqual([SALES_HOTEL_FACTS, SALES_HOTEL_FACTS.split('\n')[0]]);
    expect(MIGRATION_0095).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0095).toContain('char_length("content") > 20000');
  });

  it('answers by the fields of the facts, «на первой линии» only of beachfront, no site and no general knowledge', () => {
    for (const words of [
      'nearby, beach_distance, center_distance, airport_distance, beachfront и booking_facts',
      'расстояния называй так, как они написаны',
      '«На первой линии» говори только при beachfront: true',
      'слово «линия» не употребляй',
      'советуй варианты с beachfront: true',
      'оценку гостей не называй',
      'общих знаний о курорте вместо данных не подставляй',
      'note_for_manager',
    ]) {
      expect([words, SALES_HOTEL_FACTS.includes(words)]).toEqual([words, true]);
    }
    // The short hyphen of the rules (stage 10, part 25), and short: the sales hold 20 000 at most.
    expect(SALES_HOTEL_FACTS).not.toMatch(/[—–]/u);
    expect(SALES_HOTEL_FACTS.length).toBeLessThan(900);
  });
});
