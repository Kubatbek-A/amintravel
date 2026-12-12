import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { instagramPlain } from '../channels/instagram/instagram-plain.js';
import { splitText } from '../channels/instagram/instagram-text.js';
import {
  EXCURSION_POSTER_CLOSE,
  feeTold,
  posterParts,
  posterText,
} from '../ai/excursion-posters.js';
import { EXCURSION_POSTER_DATES_HEAD, withoutPartner } from '../ai/excursion-tours-for-ai.js';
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
  it('puts the block of the dates in the last part of the poster when they fit in 950 bytes, else in a part of its own; WhatsApp gets the text as it is', () => {
    const rows: string[] = [];
    for (const fee of [null, '300 USD с человека (ужины и входные билеты)']) {
      for (const count of [1, 3, 6, 13]) {
        const dates = Array.from({ length: count }, (_, at) => ({
          departsOn: `2027-02-${String(at + 1).padStart(2, '0')}`,
          price: 1099,
          currency: 'USD' as const,
        }));
        const counts: number[] = [];
        for (const poster of EXCURSION_POSTER_SAMPLES) {
          const tour = {
            name: poster.tour,
            partner: PARTNER,
            arrivalFee: fee,
            dates: [],
          } as unknown as ExcursionTourData;
          const text = posterText(tour, { ...poster, id: 'p', photos: [] }, dates);
          const parts = posterParts(text, 'instagram');
          // The messages the text made before the block of the dates was glued to the last part.
          const before = splitText(instagramPlain(text), INSTAGRAM_LIST_PART_MAX_BYTES);
          expect(parts.length, poster.tour).toBeLessThanOrEqual(before.length);
          expect(parts).toEqual(before);
          for (const part of parts) {
            expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(
              INSTAGRAM_LIST_PART_MAX_BYTES,
            );
          }
          // No line of the block is cut: every date, the fee and the line of the manager are whole.
          const joined = parts.join('\n');
          for (const date of dates) {
            const day = date.departsOn.split('-').reverse().join('.');
            expect(joined).toContain(`📅 ${day} - 1 099 $`);
          }
          expect(joined).toContain(EXCURSION_POSTER_CLOSE);
          if (fee !== null && !feeTold(poster.text, fee)) {
            expect(joined).toContain('❗ Обязательная доплата по прилёте: 300 USD');
          }
          // The block is a part of its own only when it does not fit after the last part of the text.
          const body = splitText(
            instagramPlain(text.slice(0, text.lastIndexOf(`\n\n${EXCURSION_POSTER_DATES_HEAD}`))),
            INSTAGRAM_LIST_PART_MAX_BYTES,
          );
          const tail = instagramPlain(text.slice(text.lastIndexOf(EXCURSION_POSTER_DATES_HEAD)));
          const head = parts.findIndex((part) => part.includes(EXCURSION_POSTER_DATES_HEAD));
          const fits =
            Buffer.byteLength(`${body.at(-1)}\n\n${tail}`, 'utf8') <= INSTAGRAM_LIST_PART_MAX_BYTES;
          expect(
            parts[head]!.startsWith(EXCURSION_POSTER_DATES_HEAD),
            `${poster.tour} ${count}`,
          ).toBe(!fits);
          // WhatsApp: one message, the text as it is.
          expect(posterParts(text, 'whatsapp')).toEqual([text]);
          counts.push(parts.length);
        }
        rows.push(`${fee === null ? 'no fee' : 'fee'}, ${count} dates: ${counts.join(' ')}`);
      }
    }
    // The parts of the six posters of the owner (the veks, the kappas, the kombis; New Year, then winter).
    expect(rows).toEqual([
      'no fee, 1 dates: 2 2 2 2 2 2',
      'no fee, 3 dates: 2 2 2 2 2 2',
      'no fee, 6 dates: 2 2 2 2 2 2',
      'no fee, 13 dates: 2 2 2 2 2 2',
      'fee, 1 dates: 2 2 2 2 2 2',
      'fee, 3 dates: 2 2 2 2 2 2',
      'fee, 6 dates: 2 2 2 2 2 2',
      'fee, 13 dates: 2 2 2 2 3 3',
    ]);
  });
});
