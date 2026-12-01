import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SALES_ADDITION,
  SALES_INPUTS,
  SALES_INPUTS_LINES,
  SALES_INPUTS_REST_LINES,
} from './prompt-additions.js';

const MIGRATION_0082 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0082_sales_inputs.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const MIGRATION_0083 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0083_sales_inputs_rest.sql'),
  'utf8',
);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the data before the first search, the photos, the meal and the beds of the sales (stage 10, part 42)', () => {
  it('is the text of migration 0082, word for word: a line changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0082)).toEqual([
      ...SALES_INPUTS_LINES.flat(),
      firstLine(SALES_INPUTS),
      SALES_INPUTS,
    ]);
    expect(MIGRATION_0082).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('replaces the line of 0058 that kept the rooms till after the search', () => {
    const [[was, now]] = SALES_INPUTS_LINES as [[string, string]];
    // Migration 0064 wrote the short hyphen at the start of the lines of the active text.
    expect(SALES_ADDITION.split('\n')).toContain(was.replace(/^- /u, '— '));
    expect(was).toContain('не спрашивай о кровати ребёнку и номерах');
    expect(now).toContain('Номера большой компании');
    expect(now).toContain('спроси до поиска');
    expect(now.slice(0, 2)).toBe(was.slice(0, 2));
  });

  it('replaces the rules of the nights, the destination, the photos that the block contradicts', () => {
    const now = SALES_INPUTS_LINES.map(([, text]) => text).join('\n');
    for (const words of [
      'Нужны четыре вещи',
      'на сколько ночей и кто едет',
      'вместе со всем недостающим одним сообщением',
      'предложи фото (отправь, когда клиент согласится)',
    ]) {
      expect([words, now.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_INPUTS_LINES.at(-1)).toEqual([
      ' Фото ты отправлял сам, без просьбы клиента, - об отсутствии фото не пиши.',
      '',
    ]);
  });

  it('asks what is missing in one message, sends the photos asked, offers no room only, answers of the bed', () => {
    for (const words of [
      'одним сообщением, а не по вопросу за ход',
      'бюджет и звёзды до поиска не спрашивай',
      'клиент назвал всё сразу - ищи сразу',
      'Город вылета не спрашивай',
      'только когда клиент сам просит фото отеля или номера',
      'Room Only',
      'child_bed',
    ]) {
      expect([words, SALES_INPUTS.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the texts with short hyphens, the block a line a point', () => {
    expect(SALES_INPUTS).not.toMatch(/[—–]/u);
    for (const [was, now] of SALES_INPUTS_LINES) {
      expect(was).not.toMatch(/[—–]/u);
      expect(now).not.toMatch(/[—–]/u);
    }
    expect(firstLine(SALES_INPUTS)).toMatch(/\(дополнение к правилам выше\)\.$/u);
  });

  it('is the text of migration 0083, word for word: what 0082 of the first form left, replaced', () => {
    expect(quotedIn(MIGRATION_0083)).toEqual(SALES_INPUTS_REST_LINES.flat());
    expect(MIGRATION_0083).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    for (const [was, now] of SALES_INPUTS_REST_LINES) {
      expect(now).not.toContain(was === '' ? '\u0000' : was);
      expect(now).not.toMatch(/[—–]/u);
    }
  });
});
