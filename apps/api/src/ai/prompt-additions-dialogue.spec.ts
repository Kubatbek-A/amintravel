import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { SALES_DIALOGUE } from './prompt-additions.js';

const MIGRATION_0125 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0125_sales_dialogue_logic.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the logic of the dialogue in the rules of the sales (stage 10, part 93)', () => {
  it('is the text of migration 0125, word for word: the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0125)).toEqual([SALES_DIALOGUE, SALES_DIALOGUE.split('\n')[0]]);
    expect(MIGRATION_0125).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0125).toContain('char_length("content") > 20000');
    // Additions only: no table changes.
    expect(MIGRATION_0125).not.toMatch(/ALTER TABLE|DROP CONSTRAINT|CREATE TABLE "/u);
  });

  it('a lead of a consent, no condition carried in silence, the list not as asked said, the flights, more hotels, the hot tours, the budget', () => {
    for (const words of [
      'Логика диалога.',
      'подбор не продолжай',
      'create_lead',
      'молча не переноси',
      'carried_over',
      'relaxed',
      'budget_none_fit',
      'ближайшее по цене',
      'differs',
      'other_period',
      'Даты называй только как в вариантах',
      'flight_notes',
      'more_hotels: true',
      'no_more_hotels',
      'Горящие туры',
      'тенге',
      'suggest_destinations',
    ]) {
      expect([words, SALES_DIALOGUE.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_DIALOGUE).not.toMatch(/[—–]/u);
    // The text of the server is 18 920 long after 0124 (support/sales-server-v26.txt), of a fresh database 18 755: the block and its two new lines fit in 20 000.
    expect(SALES_DIALOGUE.length + 2).toBeLessThanOrEqual(20_000 - 18_920);
  });

  it('keeps the guarantee in the rules of the code', () => {
    expect(AI_RULES).toContain('подбор не продолжай: оформляй заявку');
    // Stage 10, part 95 (the owner's screenshot: «2» answered with the list in WhatsApp).
    expect(AI_RULES).toContain(
      'или выбрал его в ответ на вопрос, какой ближе («2», «второй», название отеля)',
    );
    expect(AI_RULES).toContain('прислать подборку в WhatsApp вместо заявки не предлагай');
    // Final review of part 95: the empty search names only what it looked at; a request is not a booking.
    expect(AI_RULES).toContain('другой город — только если ответ поиска о нём говорит');
    expect(AI_RULES).not.toContain('город клиента и другой город)');
    expect(AI_RULES).toContain('менеджер свяжется, проверит наличие и цену и оформит бронь');
    expect(AI_RULES).not.toContain('подтвердит бронь');
    expect(AI_RULES).toContain('relaxed или budget_none_fit');
    expect(AI_RULES).toContain('flight_notes');
    expect(AI_RULES).toContain('more_hotels: true');
    expect(AI_RULES).toContain('Даты вылета и возвращения называй только как в вариантах');
  });
});
