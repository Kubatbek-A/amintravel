import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_GDS_PRICE } from './prompt-additions.js';

const MIGRATION_0108 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0108_sales_gds_price.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the price of a regular flight in the rules of the sales (stage 10, part 60)', () => {
  it('is the text of migration 0108, word for word: the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0108)).toEqual([SALES_GDS_PRICE, SALES_GDS_PRICE.split('\n')[0]]);
    expect(MIGRATION_0108).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0108).toContain('char_length("content") > 20000');
  });

  it('names the price with its flights and baggage, the other flights one line, the manager without it', () => {
    for (const words of [
      'Цена регулярного рейса (дополнение к правилам выше).',
      'называй цену вместе с этими рейсами (номер, время) и багажом',
      'прежнюю цену списка больше не называй',
      'Есть other_flights - скажи одной строкой его словами',
      'окончательную цену с перелётом подтвердит менеджер',
    ]) {
      expect([words, SALES_GDS_PRICE.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_GDS_PRICE).not.toMatch(/[—–]/u);
    expect(SALES_GDS_PRICE.length).toBeLessThan(600);
  });
});
