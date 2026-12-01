import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SALES_CHARTER,
  SALES_CHARTER_AIRLINE,
  SALES_SEATS,
  SALES_SEATS_LINES,
} from './prompt-additions.js';

const MIGRATION_0089 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0089_sales_seats.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;
/** The length of `system.sales` on the server before 0089 (version 25, 2026-12-01). */
const SERVER_SALES = 18_436;

describe('the kind of the flight, the places, the excursion and the dinner of the sales (stage 10, part 47)', () => {
  it('is the text of migration 0089, word for word: the lines changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0089)).toEqual([
      ...SALES_SEATS_LINES.flat(),
      firstLine(SALES_SEATS),
      SALES_SEATS,
    ]);
    expect(MIGRATION_0089).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0089).toContain('char_length("content") > 20000');
  });

  it('replaces the lines of regular_flight of 0069 and 0072 by flight_kind', () => {
    const charter = `${SALES_CHARTER}\n${SALES_CHARTER_AIRLINE.join('\n')}`;
    for (const [was, now] of SALES_SEATS_LINES) {
      expect([was, charter.includes(was)]).toEqual([was, true]);
      expect(now).not.toContain('regular_flight');
      expect(now).toContain('flight_kind');
    }
    // The two lines that name it, and the line of «таком варианте» after the first.
    expect(SALES_SEATS_LINES.filter(([was]) => was.includes('regular_flight'))).toHaveLength(2);
  });

  it('answers «это чартер?» of the list at once, of every variant, never «уточнит менеджер» of the kind', () => {
    const now = SALES_SEATS_LINES.map(([, text]) => text).join('\n');
    for (const words of [
      'чартер ли это, - ответь сразу по flight_kind про все варианты, без нового поиска',
      '«Да, все варианты на чартерном рейсе Air Astana»',
      '«№1-№3 - чартер, №4 - регулярный рейс»',
      '«не уточнено» и «уточнит менеджер» о виде рейса не пиши',
      'Точный рейс и время подтвердит менеджер.',
    ]) {
      expect([words, now.includes(words)]).toEqual([words, true]);
    }
  });

  it('tells few places of what they are of, the excursion by name, the dinner by what is known', () => {
    for (const words of [
      'flight_seats - о рейсе, hotel_places - об отеле',
      '«по этому отелю мест мало», когда мало только на рейсе, не пиши',
      'flight_seats_all',
      'один раз про весь список',
      'excursions',
      'платные сам не предлагай',
      'время начала, гид, язык',
      'обязательный ли он, день, сумма за всех',
      'на людей сумму не дели',
      'программу и меню уточнит менеджер',
      'note_for_manager',
    ]) {
      expect([words, SALES_SEATS.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the texts with short hyphens, the block a line a point, and leaves the server’s text within 20 000', () => {
    expect(SALES_SEATS).not.toMatch(/[—–]/u);
    for (const [was, now] of SALES_SEATS_LINES) {
      expect(was).not.toMatch(/[—–]/u);
      expect(now).not.toMatch(/[—–]/u);
    }
    expect(firstLine(SALES_SEATS)).toMatch(/\(дополнение к правилам выше\)\.$/u);
    expect(
      SALES_SEATS.split('\n')
        .slice(1)
        .every((line) => line.startsWith('- ')),
    ).toBe(true);
    const added =
      SALES_SEATS_LINES.reduce((sum, [was, now]) => sum + now.length - was.length, 0) +
      2 +
      SALES_SEATS.length;
    expect(SERVER_SALES + added).toBeLessThan(20_000);
  });
});
