import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_CHARTER_AIRLINE, SALES_NEW_CONDITION } from './prompt-additions.js';

const MIGRATION_0073 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0073_sales_new_condition.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the block «Новое условие клиента» of system.sales (stage 10, part 34c)', () => {
  it('is the text of migration 0073, word for word, added to the active text once', () => {
    expect(quotedIn(MIGRATION_0073)).toEqual([
      SALES_NEW_CONDITION,
      SALES_NEW_CONDITION.split('\n')[0],
    ]);
    expect(MIGRATION_0073).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('asks a new search of a new condition, the hotel of the airline, the same variants said, with short hyphens', () => {
    for (const field of [
      'find_hotel_tours',
      'found_other_flight',
      'flight_dates',
      'list_unchanged',
      'shown_before',
      'flight_asked_found',
      '«подборку отправьте»',
      'airline',
    ]) {
      expect([field, SALES_NEW_CONDITION.includes(field)]).toEqual([field, true]);
    }
    expect(SALES_NEW_CONDITION).toContain('«в прошлой подборке были №4 и №5»');
    expect(SALES_NEW_CONDITION).not.toMatch(/[—–]/u);
    for (const line of SALES_NEW_CONDITION.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });

  it('repeats no line of the charter and the airline of 0072', () => {
    for (const line of SALES_CHARTER_AIRLINE[1].split('\n')) {
      expect([line, SALES_NEW_CONDITION.includes(line)]).toEqual([line, false]);
    }
    expect(SALES_NEW_CONDITION).not.toContain('charter_only: true');
  });
});
