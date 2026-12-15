import { describe, expect, it } from 'vitest';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import {
  excursionCountries,
  excursionDatesAsked,
  excursionLines,
  restKindKnown,
  restKindQuestion,
} from './excursion-tours-for-ai.js';

/*
 * The question of the kind of the rest, Turkey's more exact (stage 10, part 102; the owner,
 * 2026-12-15: «когда спрашивают про турцию то надо спрашивать точнее типо экскурсионный групповой
 * тур по городам или рассмотреть только анталию»): its words, the question and the answers known
 * once (part 97: asked once, never again), Antalya of a route or a remark never the question.
 */

const tour = (name: string, country: string): ExcursionTourData => ({
  id: name,
  name,
  country,
  route: 'Стамбул - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: null,
  arrivalFee: null,
  singleFee: null,
  program: null,
  partner: null,
  note: null,
  dates: [{ departsOn: '2099-01-10', price: 599, currency: 'USD' }],
});

const TURKEY = excursionCountries([
  tour('Великолепный век', 'Турция'),
  tour('Бест-комби', 'Турция'),
]);
const TURKEY_QUESTION =
  'Вас интересует экскурсионный групповой тур по городам Турции или отдых в отеле в Анталии?';
/** A dialogue written oldest first, as the context reads it: newest first. */
const dialogue = (...rows: ['customer' | 'ai', string][]) =>
  rows.map(([author, text]) => ({ author, text })).reverse();

describe('the question of the kind of the rest of Turkey (stage 10, part 102)', () => {
  it('asks Turkey of the group tour by its cities or the hotel in Antalya; another country of the hotel by the sea', () => {
    expect(restKindQuestion('Турция')).toBe(TURKEY_QUESTION);
    expect(restKindQuestion('турция')).toBe(TURKEY_QUESTION);
    expect(restKindQuestion('Египет')).toBe(
      'Вас интересует экскурсионный групповой тур по городам или отдых в отеле на море?',
    );
  });

  it('gives the model the question of each country, the answers and the hotels of Antalya', () => {
    const egypt = excursionCountries([tour('Пирамиды', 'Египет')]);
    const open = excursionLines([...TURKEY, ...egypt], true).join('\n');
    expect(open).toContain(`Турция - «${TURKEY_QUESTION}»`);
    expect(open).toContain(
      'Египет - «Вас интересует экскурсионный групповой тур по городам или отдых в отеле на море?»',
    );
    expect(open).toContain('в вопросе вместо Анталии назови его');
    expect(open).toContain('«второе», «2» - отдых в отеле (search_tours)');
    expect(open).not.toMatch(/[—–]/u);
    const known = excursionLines(TURKEY, false).join('\n');
    expect(known).not.toContain(TURKEY_QUESTION);
    expect(known).toContain('Кемер, Белек, Сиде, Аланья, Анталия');
    expect(known).toContain('Анталию не навязывай');
    expect(excursionLines(egypt, false).join('\n')).not.toContain('Антали');
  });

  it('reads the new question asked, in its words or near them, and never asks it again', () => {
    const asked = (text: string) =>
      restKindKnown(dialogue(['customer', 'Хотим в Турцию'], ['ai', text]), TURKEY);
    expect(asked(TURKEY_QUESTION)).toBe(true);
    expect(asked('Групповой тур по городам или только Анталию?')).toBe(true);
    expect(asked('Рассматриваете поездку по стране или отдых в отеле в Анталии?')).toBe(true);
    // Antalya of a remark, of a route: no question.
    expect(asked('Из Бишкека до Анталии лететь около 6 часов.')).toBe(false);
    expect(asked('Маршрут: Стамбул - Памуккале - Анталия.')).toBe(false);
    expect(asked('Отдых в Анталии в январе прохладный.')).toBe(false);
    // Any answer after the question — «первое», «2», «Анталия» — the question asked once.
    for (const answer of ['первое', '2', 'Анталия', 'групповой', 'отдых']) {
      expect(
        restKindKnown(
          dialogue(['customer', 'Хотим в Турцию'], ['ai', TURKEY_QUESTION], ['customer', answer]),
          TURKEY,
        ),
      ).toBe(true);
    }
  });

  it('reads the kind the customer said before the question — «только Анталия», «групповой тур»; a resort alone, or the AI’s words, do not', () => {
    const said = (text: string) => restKindKnown([{ author: 'customer', text }], TURKEY);
    expect(said('Хотим в Турцию, только Анталия')).toBe(true);
    expect(said('Рассматриваем только в Анталию')).toBe(true);
    expect(said('Интересует групповой тур по Турции')).toBe(true);
    expect(said('Хотим в Анталию на неделю')).toBe(false);
    expect(said('Хотели бы в Турцию в Кемер')).toBe(false);
    expect(
      restKindKnown([{ author: 'ai', text: 'Можно и только Анталия, отдых 7 ночей.' }], TURKEY),
    ).toBe(false);
  });

  it('does not take the new question of the kind for the question of the dates; «Групповой», then the dates asked — asked (part 100)', () => {
    const answered = (question: string) =>
      excursionDatesAsked(
        dialogue(['customer', 'Хотим в Турцию'], ['ai', question], ['customer', 'Групповой']),
        TURKEY,
      );
    expect(answered(`${TURKEY_QUESTION} И на какие даты?`)).toBe(false);
    expect(answered('Групповой тур по городам или только Анталию? На какие даты смотрите?')).toBe(
      false,
    );
    expect(
      excursionDatesAsked(
        dialogue(
          ['customer', 'Хотим в Турцию'],
          ['ai', TURKEY_QUESTION],
          ['customer', 'Групповой'],
          ['ai', 'Туры есть на Новый год и в январе-марте. На какие даты вы смотрите?'],
        ),
        TURKEY,
      ),
    ).toBe(true);
  });
});
