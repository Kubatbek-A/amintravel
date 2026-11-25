import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_FIRST_LIST } from './prompt-additions.js';

const MIGRATION_0071 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0071_sales_first_list.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the block «Первое сообщение со списком» of system.sales (stage 10, part 32c)', () => {
  it('is the text of migration 0071, word for word, added to the active text once', () => {
    expect(quotedIn(MIGRATION_0071)).toEqual([SALES_FIRST_LIST, SALES_FIRST_LIST.split('\n')[0]]);
    expect(MIGRATION_0071).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('tells no number, the dates and the prices of the list only, the cheaper ones and the city without a question', () => {
    expect(SALES_FIRST_LIST).toContain('не ссылайся на №1, №2');
    expect(SALES_FIRST_LIST).toContain('in_list: true');
    expect(SALES_FIRST_LIST).toContain('«Есть и другие даты, подсказать?»');
    expect(SALES_FIRST_LIST).toContain('«Есть варианты дешевле, показать?»');
    expect(SALES_FIRST_LIST).toContain('departure_changed');
    expect(SALES_FIRST_LIST).toContain('не спрашивай, подходит ли он');
    expect(SALES_FIRST_LIST).not.toMatch(/[—–]/u);
    for (const line of SALES_FIRST_LIST.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
