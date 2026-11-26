import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SALES_CHARTER,
  SALES_CHARTER_AIRLINE,
  SALES_CHARTER_AIRLINE_TITLE,
} from './prompt-additions.js';

const MIGRATION_0069 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0069_sales_charter_first.sql'),
  'utf8',
);
const MIGRATION_0072 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0072_charter_airline.sql'),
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

describe('the charter and the airline asked of system.sales (stage 10, part 34b)', () => {
  const [was, now] = SALES_CHARTER_AIRLINE;

  it('replaces the last line of the block of 0069 by the texts of migration 0072, word for word', () => {
    expect(SALES_CHARTER.split('\n').at(-1)).toBe(was);
    expect(quotedIn(MIGRATION_0072)).toEqual([
      was,
      was,
      now,
      SALES_CHARTER_AIRLINE_TITLE,
      now,
      now.split('\n')[0],
    ]);
    expect(MIGRATION_0072).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0072).toContain(
      'ALTER TABLE "destination_calendar" ADD COLUMN IF NOT EXISTS "tours" jsonb',
    );
  });

  it('asks a new search of the condition, the manager only when it found nothing, «чартеров нет» only of the whole search', () => {
    for (const field of [
      'charter_only: true',
      'airline',
      'flight_asked_found',
      'flight_dates',
      'charter_hotels: 0',
      'charter_dates',
      'regular_flight: true',
    ]) {
      expect([field, now.includes(field)]).toEqual([field, true]);
    }
    expect(now).toContain('Не отвечай по прежнему списку');
    expect(now).not.toContain('такой перелёт подберёт менеджер');
    expect(now).not.toMatch(/[—–]/u);
    for (const line of now.split('\n')) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
