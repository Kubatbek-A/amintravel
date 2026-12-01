import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_TRIM_LINES } from './prompt-additions.js';

const MIGRATION_0092 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0092_sales_trim.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
/** The length of `system.sales` after 0089: of a fresh database, of the server (2026-12-01). */
const FRESH_SALES = 19_722;
const SERVER_SALES = 19_887;

describe('the rules of the sales said once (stage 10, part 49)', () => {
  it('is the text of migration 0092, word for word: a replacement a line, of the active text', () => {
    expect(quotedIn(MIGRATION_0092)).toEqual(SALES_TRIM_LINES.flat());
    expect(MIGRATION_0092).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(
      MIGRATION_0092.match(/UPDATE "prompts_0092" SET "content" = replace\("content", /g),
    ).toHaveLength(SALES_TRIM_LINES.length);
    expect(MIGRATION_0092).toContain('char_length("content") > 20000');
  });

  it('takes whole lines away and says the others shorter, a line for a line', () => {
    const removed = SALES_TRIM_LINES.filter(([, now]) => now === '');
    expect(removed).toHaveLength(39);
    expect(SALES_TRIM_LINES).toHaveLength(53);
    for (const [was, now] of SALES_TRIM_LINES) {
      if (now === '') {
        // A line with the line break before it; a heading with the blank line before it.
        expect([was, /^\n(\n[^\n]+ \(дополнение к правилам выше\)\.|[^\n]+)$/u.test(was)]).toEqual([
          was,
          true,
        ]);
      } else {
        expect([was, was.includes('\n') || now.includes('\n')]).toEqual([was, false]);
      }
      expect(now).not.toMatch(/[—–]/u);
    }
    // Longer only where a line that goes is taken in (lines 9 — 97, 56 — 57, 129 — 130, 146 — 23)
    // or a contradiction is said away (45 — «когда клиент спросит о датах»).
    expect(
      SALES_TRIM_LINES.filter(([was, now]) => now !== '' && now.length > was.length).map(
        ([, now]) => now.slice(0, 12),
      ),
    ).toEqual(['9. «Подумаю»', '- Список на ', '- Неудобства', '- Просят оте', '- О кровати ']);
  });

  it('keeps the numbers of the rules other lines name, and says what only the text says', () => {
    const said = SALES_TRIM_LINES.map(([, now]) => now).join('\n');
    for (const [was] of SALES_TRIM_LINES) {
      expect(was).not.toMatch(/^\n7\. /u);
      expect(was).not.toMatch(/^\n5\. /u);
      // The first rule stays whole: an administrator wrote into it (the server, version 23).
      expect(was).not.toMatch(/^1\. /u);
    }
    for (const words of [
      '5. После подборки дай совет, а не обзор',
      'вопрос в конце не нужен',
      'называй, когда клиент спросит о датах',
      'не спрашивай, подходит ли он - список уходит сразу',
      'find_hotel_tours ответил found_other_flight',
      'советуй варианты с high_guest_score: true',
      'цены, даже «от», не называй',
      'О кровати ребёнку до поиска не спрашивай',
      'не перепроверяй и не извиняйся',
    ]) {
      expect([words, said.includes(words)]).toEqual([words, true]);
    }
  });

  it('leaves the text shorter than 16 000 characters, of a fresh database and of the server', () => {
    const cut = SALES_TRIM_LINES.reduce((sum, [was, now]) => sum + was.length - now.length, 0);
    expect(cut).toBe(5_293);
    expect(FRESH_SALES - cut).toBe(14_429);
    expect(SERVER_SALES - cut).toBe(14_594);
    expect(SERVER_SALES - cut).toBeLessThan(16_000);
  });
});
