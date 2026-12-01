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
/** The length of `system.sales` of a fresh database after 0088. */
const FRESH_SALES = 18_271;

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

  it('does not let «чартером?» of a list shown be a request for a new search (the line of 0072)', () => {
    const [was, now] = SALES_SEATS_LINES[3]!;
    expect(was).toContain(
      '- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours',
    );
    expect(now).not.toContain('«чартером»');
    for (const words of [
      'просит чартер вместо показанного («хочу чартерным рейсом», «найдите чартером»)',
      'сразу новый search_tours с теми же условиями и charter_only: true;',
      'вопрос о показанном («это чартер?», «а первый чартером?») - не просьба: ответ по flight_kind, без поиска;',
    ]) {
      expect([words, now.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_SEATS_LINES).toHaveLength(4);
  });

  it('does not give «на двоих» as the words of the sum of a dinner (a party of three may repeat it)', () => {
    expect(SALES_SEATS).not.toContain('на двоих');
    expect(SALES_SEATS).toContain('сумма за всех («на весь состав»)');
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
    // The growth: 439 of the four lines, 2 of the blank line, 1 010 of the block - 19 722 of a
    // fresh database (18 271 after 0088), 19 887 of the server (18 436): within 20 000 both.
    expect(added).toBe(1_451);
    expect(FRESH_SALES + added).toBe(19_722);
    expect(SERVER_SALES + added).toBe(19_887);
    expect(SERVER_SALES + added).toBeLessThan(20_000);
  });
});
