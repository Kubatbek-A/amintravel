import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { countryDepartureOf, parseCountryDepartures, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { cleanContent, cleanLine, cleanTags, fold } from '../knowledge/knowledge-text.js';
import { AGENCY_UAE, UAE_VISA_ARTICLE } from './prompt-additions.js';

/*
 * The texts of migration 0134 (stage 10, part 110 — the owner, 2026-12-19, the advertising of
 * Dubai: «Сделай все эти изменения сам в админке»): the block «ОАЭ (Дубай):» of the agency's rules,
 * the article «Виза в ОАЭ» with the columns of its search, the settings. The rows —
 * uae-rules-migration.int-spec.ts.
 */

const MIGRATION = readFileSync(
  join(import.meta.dirname, '../../drizzle/0134_uae_rules_nightly_syncs.sql'),
  'utf8',
);
/** The texts of the migration between `$<tag>$`, in their order. */
const quoted = (tag: string) =>
  [...MIGRATION.matchAll(new RegExp(`\\$${tag}\\$([\\s\\S]*?)\\$${tag}\\$`, 'g'))].map(
    (one) => one[1],
  );

describe('migration 0134: the UAE and the nightly syncs (stage 10, part 110)', () => {
  it('adds the block of the UAE to the active agency’s rules word for word, once, not over the draft of 0029', () => {
    expect(quoted('agency0134')).toEqual([AGENCY_UAE]);
    expect(AGENCY_UAE.split('\n')[0]).toBe('ОАЭ (Дубай):');
    expect(MIGRATION).toContain(`WHERE "key" = 'system.agency' AND "active"`);
    expect(MIGRATION).toContain(`AND NOT ("version" = 1 AND "created_by" IS NULL)`);
    expect(MIGRATION).toContain(`AND position('ОАЭ (Дубай):' IN "content") = 0`);
    expect(MIGRATION).toContain('char_length("content") > 20000');
  });

  it('says what the owner said: Almaty and Flydubai first, Bishkek only asked, Dubai Marina, the visa', () => {
    for (const words of [
      'с вылетом из Алматы, даже если клиент из Бишкека',
      'чартер Fly Dubai из Алматы (авиакомпания flydubai)',
      'ищи из Алматы без авиакомпании',
      'Первой строкой скажи клиенту, что показываешь вылет из Алматы',
      'Из Бишкека ищи, только если клиент сам просит',
      'только регулярные рейсы, и они дороже, особенно на Новый год',
      'отели в Дубай-Марине',
      'Шарджу и другие дешёвые районы предлагай только если клиент сам просит',
      'взрослая 110 $, детская 40 $',
      'от 3 до 7 рабочих дней',
      'заграничного паспорта',
      'не меньше 6 месяцев',
      'подойдёт и селфи на белом фоне',
      'Больше ничего не нужно',
      'Оформить визу лучше заранее, особенно на Новый год',
    ]) {
      expect([words, AGENCY_UAE.includes(words)]).toEqual([words, true]);
    }
    expect(AGENCY_UAE).not.toMatch(/[—–]/u);
    expect(AGENCY_UAE.length).toBeLessThan(1_300);
  });

  it('writes the article of the visa as the knowledge store would, from the visa of the block', () => {
    const { title, tags, content } = UAE_VISA_ARTICLE;
    expect(quoted('visa0134')).toEqual([content]);
    expect(MIGRATION).toContain(`'${title}'`);
    expect(MIGRATION).toContain(`ARRAY[${tags.map((tag) => `'${tag}'`).join(', ')}]::text[]`);
    // As KnowledgeStore keeps a text: nothing it would change.
    expect(cleanLine(title)).toBe(title);
    expect(cleanContent(content)).toBe(content);
    expect(cleanTags(tags)).toEqual([...tags]);
    // The columns of the search (searchColumns): the title and the tags, the text, folded.
    expect(quoted('head0134')).toEqual([fold([title, ...tags].join(' '))]);
    expect(quoted('body0134')).toEqual([fold(content)]);
    // The visa of the block, without its dash and indents.
    const lines = content.split('\n');
    expect(AGENCY_UAE).toContain(`- ${lines[0]}`);
    for (const line of lines.slice(1)) expect(AGENCY_UAE).toContain(`  ${line}`);
    expect(content).not.toMatch(/[—–]/u);
  });

  it('switches the nightly syncs on and departs the UAE from Almaty, as the settings read them', () => {
    expect(MIGRATION).toContain(`'suppliers.nightlySync'`);
    expect(SETTINGS['suppliers.nightlySync'].schema.safeParse(true).success).toBe(true);
    const [stored] = [...MIGRATION.matchAll(/'(\{"departures": [^']*\})'::jsonb/g)].map(
      (one) => JSON.parse(one[1]!) as unknown,
    );
    const value = SETTINGS['search.countryDepartures'].schema.parse(stored);
    const { rules } = parseCountryDepartures(value.departures);
    for (const name of ['ОАЭ', 'Объединённые Арабские Эмираты', 'Эмираты', 'UAE']) {
      expect(countryDepartureOf(rules, name)).toBe('Алматы');
    }
  });
});
