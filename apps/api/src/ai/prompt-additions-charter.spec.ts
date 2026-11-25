import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_CHARTER } from './prompt-additions.js';

const MIGRATION_0069 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0069_sales_charter_first.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the block «Чартер и регулярный рейс» of system.sales (stage 10, part 31)', () => {
  it('is the text of migration 0069, word for word, added to the active text once', () => {
    expect(quotedIn(MIGRATION_0069)).toEqual([SALES_CHARTER, SALES_CHARTER.split('\n')[0]]);
    expect(MIGRATION_0069).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('tells of regular_flight and the manager, a rule a line, with short hyphens', () => {
    expect(SALES_CHARTER).toContain('regular_flight: true');
    expect(SALES_CHARTER).toContain('точный рейс и время подтвердит менеджер');
    expect(SALES_CHARTER).not.toMatch(/[—–]/u);
    for (const line of SALES_CHARTER.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
