import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_NO_OFFERS_LINES } from './prompt-additions.js';

const MIGRATION_0096 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0096_sales_no_other_dates.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('no offer of other dates in the answer with the list (stage 10, part 52, the owner, 2026-12-02)', () => {
  it('is the text of migration 0096, word for word, over the active text, once', () => {
    expect(quotedIn(MIGRATION_0096)).toEqual(SALES_NO_OFFERS_LINES.flat());
    expect(MIGRATION_0096).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0096).toContain('char_length("content") > 20000');
  });

  it('says no «Есть и другие даты, подсказать?» and tells the dates when the customer asks', () => {
    const [[was, now]] = SALES_NO_OFFERS_LINES as [readonly [string, string]];
    expect(was).toContain('Есть и другие даты, подсказать?');
    expect(now).not.toContain('Есть и другие даты, подсказать?');
    expect(now).toContain('подсказать другие даты не предлагай');
    expect(now).toContain('только когда клиент сам спрашивает о других датах');
    expect(now).toContain('Даты с in_list: false и их цены в этом сообщении не называй');
    expect(now).not.toMatch(/[—–]/u);
  });
});
