import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_AGREEMENT_LINES, SALES_COMPARE } from './prompt-additions.js';

const MIGRATION_0075 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0075_sales_compare_departures.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('«отлично» is no consent, «пока думаем» is left alone, the cities compared (stage 10, part 35b)', () => {
  it('is the text of migration 0075, word for word: the three lines changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0075)).toEqual([
      ...SALES_AGREEMENT_LINES.flat(),
      SALES_COMPARE,
      SALES_COMPARE.split('\n')[0],
    ]);
    expect(MIGRATION_0075).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('asks the name only of a customer who takes the variant, and presses nobody who thinks', () => {
    const [interest, thinks, details] = SALES_AGREEMENT_LINES;
    expect(interest![0]).toContain('«Напишите имя и фамилию');
    expect(interest![1]).not.toContain('Напишите имя');
    expect(interest![1]).toContain(
      'Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант',
    );
    expect(thinks![0]).toContain('что смущает');
    expect(thinks![1]).toContain('Не спрашивай, что смущает');
    expect(thinks![1]).not.toMatch(/спроси одним вопросом/iu);
    expect(details![0]).toContain('(спросить имя)');
    expect(details![1]).not.toContain('(спросить имя)');
    for (const words of [
      '«Отлично»',
      'compare_departures',
      'одним сообщением',
      '«В подборке нет»',
      'find_hotel_tours',
    ]) {
      expect([words, SALES_COMPARE.includes(words)]).toEqual([words, true]);
    }
  });

  it('has short hyphens only, a line of the block a rule', () => {
    for (const text of [...SALES_AGREEMENT_LINES.map(([, now]) => now), SALES_COMPARE]) {
      expect([text, /[—–]/u.test(text)]).toEqual([text, false]);
    }
    for (const line of SALES_COMPARE.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
