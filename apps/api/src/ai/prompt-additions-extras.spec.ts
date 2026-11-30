import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_ADDITION, SALES_EXTRAS, SALES_EXTRAS_LINES } from './prompt-additions.js';

const MIGRATION_0081 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0081_sales_extras.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the extras of the sales: the total, the optional ones asked, the New Year dinner (stage 10, part 41)', () => {
  it('is the text of migration 0081, word for word: a line changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0081)).toEqual([
      ...SALES_EXTRAS_LINES.flat(),
      firstLine(SALES_EXTRAS),
      SALES_EXTRAS,
    ]);
    expect(MIGRATION_0081).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('replaces the line of 0058 that offered the extras «к месту»', () => {
    const [[was, now]] = SALES_EXTRAS_LINES as [[string, string]];
    // Migration 0064 wrote the short hyphen at the start of the lines of the active text.
    expect(SALES_ADDITION.split('\n')).toContain(was.replace(/^- /u, '— '));
    expect(was).toContain('предложи одну-две к месту');
    expect(now).toContain('сам не предлагай');
    expect(now).toContain('Об обязательных доплатах говори всегда');
    expect(now.slice(0, 2)).toBe(was.slice(0, 2));
  });

  it('tells the total, the extras always, the optional ones asked, the sum asked, the dinner not known, the dinner of the list', () => {
    for (const words of [
      'Цена клиенту - окончательная, со всеми обязательными расходами',
      'следующей строкой',
      'Об обязательных доплатах говори всегда',
      'сам не предлагай и не перечисляй',
      'назови итог одной суммой',
      '«считайте её непроверенной»',
      'new_year_dinner unknown',
      'note_for_manager',
      '«ужина нет» не говори',
      'по каждому отелю списка одним сообщением',
    ]) {
      expect([words, SALES_EXTRAS.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the texts with short hyphens, the block a line a point', () => {
    expect(SALES_EXTRAS).not.toMatch(/[—–]/u);
    expect(SALES_EXTRAS_LINES[0]![1]).not.toMatch(/[—–]/u);
    expect(firstLine(SALES_EXTRAS)).toMatch(/\(дополнение к правилам выше\)\.$/u);
  });
});
