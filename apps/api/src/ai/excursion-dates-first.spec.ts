import { describe, expect, it } from 'vitest';
import type { ExcursionPosterData, ExcursionTourData } from '../excursions/excursion-tours.js';
import {
  EXCURSION_DATES_QUESTION,
  excursionDatesAsked,
  excursionPeriods,
} from './excursion-tours-for-ai.js';

/*
 * The dates first, then the posters (stage 10, part 100; the owner, 13.12.2026: «отправляет сразу
 * про Новый год не узнав дату»): the periods the question of the dates names, and whether the
 * question was asked once the customer turned to the excursion tours.
 */

const tour = (
  name: string,
  rows: [string, number][],
  posters: ExcursionPosterData[] = [],
): ExcursionTourData => ({
  id: name,
  name,
  country: 'Турция',
  route: 'Стамбул - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: null,
  arrivalFee: null,
  singleFee: null,
  program: null,
  partner: 'Наследие Турции',
  note: null,
  dates: rows.map(([departsOn, price]) => ({ departsOn, price, currency: 'USD' as const })),
  posters,
  programFile: null,
});
const poster = (
  id: string,
  title: string,
  startsOn: string,
  endsOn: string,
): ExcursionPosterData => ({
  id,
  title,
  text: `*${title}*`,
  facts: null,
  startsOn,
  endsOn,
  photos: [],
});

const VEK = tour(
  'Великолепный век',
  [
    ['2026-12-26', 499],
    ['2027-01-02', 599],
    ['2027-02-13', 529],
  ],
  [
    poster('vek-ny', 'Новогодняя дата', '2026-12-20', '2026-12-31'),
    poster('vek-w', 'Январь–март', '2027-01-01', '2027-03-31'),
  ],
);
const KOMBI = tour(
  'Бест-комби',
  [
    ['2026-12-28', 1099],
    ['2027-03-20', 899],
  ],
  [poster('kombi-ny', 'Новогодняя дата', '2026-12-20', '2026-12-31')],
);
const KAPPA = tour('Стамбул - Каппадокия', [
  ['2026-12-25', 699],
  ['2027-01-10', 649],
]);

const COUNTRIES = [{ country: 'Турция', tours: ['Великолепный век', 'Бест-комби'] }];
/** A dialogue written oldest first, as the context reads it: newest first. */
const dialogue = (...rows: ['customer' | 'ai', string][]) =>
  rows.map(([author, text]) => ({ author, text })).reverse();

describe('the periods of the dates of the excursion tours (stage 10, part 100)', () => {
  it('names each title of a poster once with the first and the last date it holds, and the months of every date', () => {
    expect(excursionPeriods([VEK, KOMBI, KAPPA])).toEqual({
      periods: [
        '«Новогодняя дата»: 26.12.2026 - 28.12.2026',
        // The long dash of the manager as the short hyphen (the owner, part 25).
        '«Январь-март»: 02.01.2027 - 13.02.2027',
      ],
      months: ['декабрь 2026', 'январь 2027', 'февраль 2027', 'март 2027'],
    });
  });

  it('gives the months alone without the posters; a period of one date — the date', () => {
    expect(excursionPeriods([KAPPA])).toEqual({
      periods: [],
      months: ['декабрь 2026', 'январь 2027'],
    });
    const one = tour(
      'Один',
      [['2027-01-10', 1]],
      [poster('p', 'Январь', '2027-01-01', '2027-01-31')],
    );
    expect(excursionPeriods([one]).periods).toEqual(['«Январь»: 10.01.2027']);
  });
});

describe('the question of the dates asked (stage 10, part 100)', () => {
  it('reads the question of the dates asked after the customer chose the excursion tours (the owner’s dialogue)', () => {
    expect(
      excursionDatesAsked(
        dialogue(
          ['customer', 'Сколько стоят туры в турцию?'],
          [
            'ai',
            'В Турцию есть отдых у моря и экскурсионные туры. Что вам интереснее: отдых у моря или экскурсионный тур по городам?',
          ],
          ['customer', 'Экскурсии'],
          [
            'ai',
            'Это групповые туры с гидом. Туры есть на Новый год (25-28 декабря) и в январе-марте. На какие даты вы смотрите?',
          ],
          ['customer', 'Стамбул капаадокия'],
        ),
        COUNTRIES,
      ),
    ).toBe(true);
  });

  it('does not read the question of the kind, the dates asked before the tours, a statement', () => {
    // The question of the kind of the rest with the dates in it: «Экскурсии» answers the kind only.
    expect(
      excursionDatesAsked(
        dialogue(
          ['customer', 'Хотим в Турцию'],
          [
            'ai',
            'Вам интереснее отдых в отеле на море или экскурсионный тур по городам? И на какие даты?',
          ],
          ['customer', 'Экскурсии'],
        ),
        COUNTRIES,
      ),
    ).toBe(false);
    // The dates asked of the hotels before the customer turned to the tours.
    expect(
      excursionDatesAsked(
        dialogue(
          ['customer', 'Хотим в Турцию'],
          ['ai', 'На какие даты и сколько вас человек?'],
          ['customer', 'Экскурсии'],
        ),
        COUNTRIES,
      ),
    ).toBe(false);
    // No question.
    expect(
      excursionDatesAsked(
        dialogue(['customer', 'Экскурсии'], ['ai', 'Туры есть на Новый год и в январе-марте.']),
        COUNTRIES,
      ),
    ).toBe(false);
    expect(excursionDatesAsked([], COUNTRIES)).toBe(false);
  });

  it('reads the question in other words and in Kyrgyz; a tour named turns the dialogue to the tours', () => {
    for (const question of [
      'Какие даты вам удобны?',
      'Когда планируете поездку?',
      'В каком месяце хотите полететь?',
      'Кайсы даталарга караштырып жатасыз?',
    ]) {
      expect(
        excursionDatesAsked(
          dialogue(['customer', 'Расскажите про Бест-комби'], ['ai', question]),
          COUNTRIES,
        ),
        question,
      ).toBe(true);
    }
    expect(EXCURSION_DATES_QUESTION.test('Какой тур вам ближе?')).toBe(false);
  });
});
