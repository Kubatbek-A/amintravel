import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXCURSION_PROGRAM_FOR_AI,
  excursionList,
  withoutPartner,
  type ShownExcursion,
} from '../ai/excursion-tours-for-ai.js';
import { INSTAGRAM_LIST_PART_MAX_BYTES } from '../ai/offer-list.js';

/*
 * The texts of migration 0128 (stage 10, part 98 — the owner: «Внеси все туры и их детали из фото
 * и документов и скринов»): the partner's four tours of the season 2026–2027 and their dates. What
 * a customer and the model may read never names the receiving company (the owner: «Партнеров не
 * называть»), nor holds a phone, an address or an e-mail; the limits of the columns of migration
 * 0127; the dates of the schedules. The rows themselves — excursion-tours-migration.int-spec.ts.
 */

const MIGRATION = readFileSync(
  join(import.meta.dirname, '../../drizzle/0128_excursion_tours_partner.sql'),
  'utf8',
);
const PARTNER = 'Наследие Турции';

/** The texts of a field in the order of the tours: between `$<field>0128$`. */
const field = (name: string): string[] =>
  [...MIGRATION.matchAll(new RegExp(`\\$${name}0128\\$([\\s\\S]*?)\\$${name}0128\\$`, 'gu'))].map(
    (one) => one[1]!,
  );

/** The dates of the migration: [tour, day, price]. */
const DATES = [...MIGRATION.matchAll(/\('([^']+)', '(\d{4}-\d{2}-\d{2})', (\d+)\)/gu)].map(
  (one) => [one[1]!, one[2]!, Number(one[3])] as const,
);

describe('migration 0128: the partner’s excursion tours (stage 10, part 98)', () => {
  const includes = field('includes');
  const arrival = field('arrival');
  const single = field('single');
  const programs = field('program');
  const notes = field('note');

  it('has four tours: what is included, the single fee, the program and the note of each; the fee on arrival of three', () => {
    expect(includes).toHaveLength(4);
    expect(single).toHaveLength(4);
    expect(programs).toHaveLength(4);
    expect(notes).toHaveLength(4);
    // «Бест-комби» has none (the manager: «Только у Бест-комби … нет доплат»).
    expect(arrival).toHaveLength(3);
    for (const fee of arrival) expect(fee).toContain('300 USD с человека');
    expect(single).toEqual(['200 USD', '200 USD', '250 USD', '200 USD']);
  });

  it('fits the columns of migration 0127, and the model reads each program whole', () => {
    for (const text of includes) expect(text.length).toBeLessThanOrEqual(4000);
    for (const text of [...arrival, ...single]) expect(text.length).toBeLessThanOrEqual(500);
    for (const text of notes) expect(text.length).toBeLessThanOrEqual(2000);
    for (const text of programs) {
      expect(text.length).toBeLessThanOrEqual(60_000);
      expect(text.length).toBeLessThanOrEqual(EXCURSION_PROGRAM_FOR_AI);
    }
  });

  it('never names the receiving company nor the agency of the posters in what the customer reads: the cut changes nothing', () => {
    for (const text of [...includes, ...arrival, ...single, ...programs]) {
      expect(withoutPartner(text, PARTNER)).toBe(text);
      expect(text).not.toMatch(/наследи\p{L}*\s+турци/iu);
      expect(text).not.toMatch(/best\s*service/iu);
    }
    // The managers' note names both; the model never reads it.
    for (const note of notes) expect(note).toContain(PARTNER);
  });

  it('holds no phone, e-mail, link, long dash, counter of the posters or tag inside a text', () => {
    for (const text of [...includes, ...arrival, ...single, ...programs, ...notes]) {
      // A phone: «+996 …», «0555 123 456», nine digits and more in a row.
      expect(text).not.toMatch(/\+\d{3}|\b0\d{3}[\s-]?\d{3}[\s-]?\d{3}\b|\d{9,}/u);
      expect(text).not.toMatch(/@|https?:|www\./iu);
      expect(text).not.toMatch(/[—–]/u);
      expect(text).not.toMatch(/100 000\+|2 500\+|SINCE 2016/iu);
      expect(text).not.toContain('0128$');
    }
  });

  it('writes each program from its first line to the day of the departure, the fees and the rules with it', () => {
    expect(programs.map((text) => text.split('\n')[0])).toEqual([
      'Программа тура «Великолепный век»: Стамбул - Чанаккале - Троя - Айдын - Памуккале - Анталья. 7 ночей - 8 дней.',
      'Программа тура «Стамбул - Каппадокия»: Стамбул - Анкара - Каппадокия - Памуккале - Анталья. 7 ночей - 8 дней.',
      'Программа тура «Бест-комби» («Стамбул - Анталья»): Стамбул 2 ночи, Анталия 5 ночей. 7 ночей - 8 дней.',
      'Программа тура «Османская империя»: Стамбул - Бурса - Памуккале - Анталья. 7 ночей - 8 дней.',
    ]);
    for (const text of programs) {
      for (const part of [
        'ВКЛЮЧЕНО В ПОЕЗДКУ',
        'ДОПОЛНИТЕЛЬНЫЕ РАСХОДЫ ПО ТУРУ',
        'ВАЖНЫЕ МОМЕНТЫ И ПРАВИЛА ТУРА',
        'Данный тур является невозвратным',
        'штраф за отлучение 100 USD',
        'Возможные отели проживания:',
        'День 1. ',
        'День 8. День вылета',
      ]) {
        expect(text).toContain(part);
      }
    }
    // The three tours of the cities: the fee and what it is for.
    for (const at of [0, 1, 3]) {
      expect(programs[at]).toContain('ОБЯЗАТЕЛЬНАЯ ДОПЛАТА: 300 USD / чел');
      expect(programs[at]).toContain('Ежедневные ужины на протяжении тура');
    }
    expect(programs[2]).not.toContain('ОБЯЗАТЕЛЬНАЯ ДОПЛАТА');
    // «Бест-комби»: one single fee, the hotels of the New Year dates without a promise for the rest.
    expect(programs[2]).toContain('Доплата за одноместное проживание (сингл) - 250 USD');
    expect(programs[2]).not.toContain('200 долл');
    expect(programs[2]).toContain('27.12.2026');
    expect(programs[2]).toContain('подтвердит менеджер');
  });

  it('has the dates of the schedules: 7, 13, 10 and none of «Османская империя», each once, in USD of a person', () => {
    const count = (name: string) => DATES.filter(([tour]) => tour === name).length;
    expect(DATES).toHaveLength(30);
    expect(count('Великолепный век')).toBe(7);
    expect(count('Стамбул - Каппадокия')).toBe(13);
    expect(count('Бест-комби')).toBe(10);
    expect(count('Османская империя')).toBe(0);
    expect(new Set(DATES.map(([tour, day]) => `${tour} ${day}`)).size).toBe(30);
    for (const [, day, price] of DATES) {
      expect(day >= '2026-12-25' && day <= '2027-03-30').toBe(true);
      expect([499, 529, 599, 899, 1099]).toContain(price);
    }
  });

  it('writes the block of each tour with dates whole in an Instagram message: the fees kept, nothing cut, at the worst price', () => {
    const names = [...MIGRATION.matchAll(/^ {4}\('([^']+)', '([^']+)',$/gmu)].map(
      (one) => [one[1]!, one[2]!] as const,
    );
    expect(names).toHaveLength(4);
    for (const [at, [name, route]] of names.entries()) {
      const dates = DATES.filter(([tour]) => tour === name).map(([, day]) => ({
        id: `${name} ${day}`,
        departsOn: day,
        price: 1099,
        currency: 'USD',
      }));
      if (dates.length === 0) continue;
      const shown = {
        tour: {
          id: name,
          name,
          country: 'Турция',
          route,
          departureCity: 'Бишкек',
          nights: 7,
          includes: includes[at]!,
          arrivalFee: name === 'Бест-комби' ? null : arrival[at > 2 ? at - 1 : at]!,
          singleFee: single[at]!,
          program: programs[at]!,
          partner: PARTNER,
          note: notes[at]!,
          dates,
        },
        dates: dates.slice(0, 6),
        inWindow: true,
      } as unknown as ShownExcursion;
      const { list } = excursionList('Турция', [shown], 'instagram');
      for (const part of list.parts!) {
        expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(INSTAGRAM_LIST_PART_MAX_BYTES);
        // A cut ends with «…» (cutBytes); the blocks written shorter do not.
        expect(part, name).not.toMatch(/…$/u);
        expect(part, name).toContain('🛏️ Доплата за одноместное размещение: ');
        if (shown.tour.arrivalFee !== null) {
          expect(part, name).toContain('❗ Обязательная доплата по прилёте: 300 USD с человека');
          expect(part, name).toContain('Иераполис');
        }
      }
    }
  });
});
