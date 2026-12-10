import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { SALES_FACTS } from './prompt-additions.js';

const MIGRATION_0123 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0123_sales_facts_from_sources.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the answers from the sources in the rules of the sales (stage 10, part 90)', () => {
  it('is the text of migration 0123, word for word: the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0123)).toEqual([SALES_FACTS, SALES_FACTS.split('\n')[0]]);
    expect(MIGRATION_0123).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0123).toContain('char_length("content") > 20000');
    // The new source of the passes of the AI: an addition only.
    expect(MIGRATION_0123).toContain(
      `CHECK ("ai_runs"."source" in ('chat', 'test_chat', 'hotel_link', 'hotel_facts', 'hotel_photo', 'hotel_question'))`,
    );
  });

  it('find_facts first, the fragments only, no source named, nothing — the manager with the term', () => {
    for (const words of [
      'Справочные вопросы: ответ из источников (дополнение к правилам выше).',
      'сначала вызови find_facts',
      'scope last_search',
      'Отвечай только тем, что есть во фрагментах',
      'откуда сведения',
      'клиенту не называй',
      'Не обобщай сверх фрагмента',
      'противоречат',
      'reply_promise',
      'не отвечай по общим знаниям',
    ]) {
      expect([words, SALES_FACTS.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_FACTS).not.toMatch(/[—–]/u);
    expect(SALES_FACTS).not.toMatch(/booking/iu);
    expect(SALES_FACTS.length).toBeLessThan(1_200);
  });

  it('keeps the guarantee in the rules of the code: find_facts first, the fragments only, the source never named', () => {
    expect(AI_RULES).toContain('сначала вызови find_facts');
    expect(AI_RULES).toContain('только тем, что есть в его фрагментах');
    expect(AI_RULES).toContain('источник клиенту не называй');
  });
});
