import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { feeTold, posterParts, posterText } from '../ai/excursion-posters.js';
import { withoutPartner } from '../ai/excursion-tours-for-ai.js';
import { INSTAGRAM_LIST_PART_MAX_BYTES } from '../ai/offer-list.js';
import {
  EXCURSION_FACTS,
  EXCURSION_POSTER_SAMPLES,
  KAPPA_NEW_YEAR,
  KAPPA_WINTER,
  KOMBI_NEW_YEAR,
  KOMBI_WINTER,
  VEK_NEW_YEAR,
  VEK_WINTER,
} from './excursion-poster-texts.js';
import type { ExcursionTourData } from './excursion-tours.js';

/*
 * The texts of migration 0130 (stage 10, part 99): the posters of the partner's three tours as the
 * owner sent them (and the two New Year ones written after his template 4), what the AI knows of
 * them, «Важно знать» of the four tours with the fee of a single room of each tour's PDF (the owner:
 * «Должно везде отталкиваться от того что написано в документе»). The same texts as
 * excursion-poster-texts.ts; the rows themselves — excursion-posters-migration.int-spec.ts.
 */

const read = (name: string) =>
  readFileSync(join(import.meta.dirname, `../../drizzle/${name}`), 'utf8');
const MIGRATION = read('0130_excursion_posters_partner.sql');
const PARTNER = 'Наследие Турции';
/** The texts of a field in the order written: between `$<field><n>$`. */
const field = (sql: string, name: string, n: string): string[] =>
  [...sql.matchAll(new RegExp(`\\$${name}${n}\\$([\\s\\S]*?)\\$${name}${n}\\$`, 'gu'))].map(
    (one) => one[1]!,
  );

describe('migration 0130: the posters and «Важно знать» of the partner’s tours (stage 10, part 99)', () => {
  const texts = field(MIGRATION, 'poster', '0130');
  const facts = field(MIGRATION, 'facts', '0130');
  const tours = field(MIGRATION, 'tour', '0130');
  const rows = [
    ...MIGRATION.matchAll(
      /^ {4}\('([^']+)', '([^']+)',\n[\s\S]*?\n {6}'(\d{4}-\d{2}-\d{2})', '(\d{4}-\d{2}-\d{2})'\)/gmu,
    ),
  ].map((one) => [one[1], one[2], one[3], one[4]]);

  it('writes the six posters of excursion-poster-texts.ts, in their order, with their periods', () => {
    expect(texts).toEqual(EXCURSION_POSTER_SAMPLES.map((poster) => poster.text));
    expect(facts).toEqual(EXCURSION_POSTER_SAMPLES.map((poster) => poster.facts));
    expect(rows).toEqual(
      EXCURSION_POSTER_SAMPLES.map((poster) => [
        poster.tour,
        poster.title,
        poster.startsOn,
        poster.endsOn,
      ]),
    );
    expect(tours).toEqual(Object.values(EXCURSION_FACTS));
    expect(
      rows.filter(([, title]) => title === 'Новогодняя дата').map(([, , from, to]) => [from, to]),
    ).toEqual([
      ['2026-12-20', '2026-12-31'],
      ['2026-12-20', '2026-12-31'],
      ['2026-12-20', '2026-12-31'],
    ]);
  });

  it('keeps the owner’s templates as he sent them; the New Year ones are written as his template 4 is', () => {
    const newYear = (winter: string) =>
      winter
        .replace('*РАСПИСАНИЕ НА 2027* 🤩', '🎄 *НОВОГОДНЯЯ ДАТА* 🥳')
        .replace('*ЯНВАРЬ, ФЕВРАЛЬ, МАРТ*', '*ДЕКАБРЬ*');
    // Template 4 is template 2 made so: the same is done to templates 3 and 1.
    expect(newYear(VEK_WINTER)).toBe(VEK_NEW_YEAR);
    expect(newYear(KAPPA_WINTER)).toBe(KAPPA_NEW_YEAR);
    expect(newYear(KOMBI_WINTER)).toBe(KOMBI_NEW_YEAR);
    expect(VEK_WINTER).toContain(
      '💵Сумма _обязательной доплаты 300$_ в туре (за ужины и входные билеты в музеи)',
    );
    expect(KOMBI_WINTER).toContain('❌Обязательных доплат нет');
    for (const text of texts) {
      // No space at the end of a line, the marks of WhatsApp kept, nothing of the partner.
      expect(text).not.toMatch(/[ \t]$/mu);
      expect(withoutPartner(text, PARTNER)).toBe(text);
      expect(text.length).toBeLessThanOrEqual(3000);
      expect(text).not.toContain('0130$');
    }
  });

  it('writes «Важно знать» of the four tours: the group, the travel, the fee, the room of each tour’s PDF', () => {
    const singles = field(read('0128_excursion_tours_partner.sql'), 'single', '0128');
    // The order of 0128: «Великолепный век», «Стамбул - Каппадокия», «Бест-комби», «Османская империя».
    expect(singles).toEqual(['200 USD', '200 USD', '250 USD', '200 USD']);
    for (const [at, [tour, text]] of Object.entries(EXCURSION_FACTS).entries()) {
      expect(text, tour).toContain('Группа обычно 30-35 человек.');
      const fee = singles[at]!.replace(' USD', '');
      expect(text, tour).toContain(`Одноместное размещение: доплата ${fee} USD`);
      expect(text, tour).toContain(`нашёлся - ${fee} USD возвращают, не нашёлся - не возвращают`);
      expect(text.length).toBeLessThanOrEqual(4000);
      expect(withoutPartner(text, PARTNER)).toBe(text);
      expect(text).not.toMatch(/[—–]/u);
    }
    expect(EXCURSION_FACTS['Бест-комби']).toContain('внутренний перелёт на самолёте');
    expect(EXCURSION_FACTS['Бест-комби']).toContain('Обязательных доплат по прилёте нет.');
    expect(EXCURSION_FACTS['Великолепный век']).toContain(
      'гиду наличными, отказаться от неё нельзя',
    );
    for (const poster of EXCURSION_POSTER_SAMPLES)
      expect(poster.facts.length).toBeLessThanOrEqual(1000);
  });

  it('sends each poster with the fee told once, whole in Instagram’s parts of 950 bytes', () => {
    const arrival = field(read('0128_excursion_tours_partner.sql'), 'arrival', '0128');
    const feeOf: Record<string, string | null> = {
      'Великолепный век': arrival[0]!,
      'Стамбул - Каппадокия': arrival[1]!,
      'Бест-комби': null,
    };
    for (const poster of EXCURSION_POSTER_SAMPLES) {
      const fee = feeOf[poster.tour] ?? null;
      const tour = {
        name: poster.tour,
        partner: PARTNER,
        arrivalFee: fee,
        dates: [],
      } as unknown as ExcursionTourData;
      const dates = [{ departsOn: '2027-02-13', price: 1099, currency: 'USD' as const }];
      const text = posterText(tour, { ...poster, id: 'p', photos: [] }, dates);
      // The poster tells the fee of the tour: no line of it added.
      if (fee !== null) expect(feeTold(poster.text, fee), poster.tour).toBe(true);
      expect(text).not.toContain('❗ Обязательная доплата по прилёте');
      for (const part of posterParts(text, 'instagram')) {
        expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(INSTAGRAM_LIST_PART_MAX_BYTES);
      }
      const lines = posterParts(text, 'instagram').join('\n');
      expect(lines).toContain('📅 13.02.2027 - 1 099 $');
      if (fee !== null) {
        expect(lines).toContain(
          '💵Сумма обязательной доплаты 300$ в туре (за ужины и входные билеты в музеи)',
        );
      }
    }
  });
});
