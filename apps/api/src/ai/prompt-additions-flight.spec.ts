import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import {
  SALES_FLIGHT,
  SALES_FLIGHT_LINES,
  SALES_SEATS_LINES,
  SALES_TRIM_LINES,
} from './prompt-additions.js';

const MIGRATION_0093 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0093_sales_flight_facts.sql'),
  'utf8',
);
/** The text of `system.sales` on the server before 0092 (version 26, 2026-12-01). */
const SERVER_V26 = readFileSync(
  join(import.meta.dirname, '../../test/support/sales-server-v26.txt'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the questions of a flight in the rules of the sales (stage 10, part 51)', () => {
  it('is the text of migration 0093, word for word: the line changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0093)).toEqual([
      ...SALES_FLIGHT_LINES.flat(),
      firstLine(SALES_FLIGHT),
      SALES_FLIGHT,
    ]);
    expect(MIGRATION_0093).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0093).toContain('char_length("content") > 20000');
  });

  it('says the time of a regular flight the booking told, as part 47 says its kind', () => {
    const [[was, now]] = SALES_FLIGHT_LINES as [[string, string]];
    // The line of 0089 (part 47) the replacement is in.
    const seats = SALES_SEATS_LINES.map(([, text]) => text).find((text) => text.includes(was));
    expect(seats).toContain('О варианте с regular прямо скажи, что перелёт регулярным рейсом.');
    expect(now).toContain('Есть flight_note - назови рейс и время по flight_there и flight_back');
    expect(now).toContain('окончательно их подтвердит менеджер');
    expect(now).toContain(
      'рейса в flight_there и flight_back нет - точный рейс и время подтвердит менеджер.',
    );
  });

  it('answers a question of a flight by its fields at once, the manager only for what is not there', () => {
    for (const words of [
      'Вопросы о перелёте (дополнение к правилам выше).',
      'отвечай сразу по flight_there и flight_back варианта (get_offer_details)',
      '«пока не подтверждено» о том, что есть в данных, не пиши',
      '«Уточнит менеджер» - только о том, чего в данных нет',
      'вызови get_offer_details каждого и сравни по этим полям',
      'Питания на борту в данных тура нет: сначала search_knowledge_base',
      'питание отеля (BB, HB, AI) - не питание в самолёте',
    ]) {
      expect([words, SALES_FLIGHT.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_FLIGHT.split('\n')).toHaveLength(5);
  });

  it('fits the text of the server: once found, under 20 000, the owner’s first rule untouched', () => {
    const v27 = SALES_TRIM_LINES.reduce(
      (text, [from, to]) => text.replace(from, () => to),
      SERVER_V26,
    );
    expect([...v27].length).toBe(14_594);
    for (const [was] of SALES_FLIGHT_LINES) expect(v27.split(was).length - 1).toBe(1);
    const after = `${SALES_FLIGHT_LINES.reduce((text, [was, now]) => text.replace(was, () => now), v27)}\n\n${SALES_FLIGHT}`;
    expect([...after].length).toBe(15_439);
    expect(after.split('\n')[1]).toBe(v27.split('\n')[1]);
  });

  it('names the aircraft, the length and the change among the fields of a flight in the rules of the code', () => {
    expect(AI_RULES).toContain(
      'номер рейса, авиакомпанию, самолёт, время и аэропорты вылета и прилёта, сколько лететь, пересадку, багаж',
    );
  });
});
