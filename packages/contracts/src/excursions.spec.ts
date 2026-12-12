import { describe, expect, it } from 'vitest';
import {
  EXCURSION_CURRENCIES,
  EXCURSION_DATES_MAX,
  EXCURSION_PHOTO_TYPES,
  EXCURSION_POSTER_TEXT_MAX,
  ExcursionDatesInputSchema,
  excursionFilePath,
  ExcursionPosterInputSchema,
  ExcursionTourErrorCode,
  ExcursionTourInputSchema,
} from './excursions.js';

/** The excursion tours (stage 10, part 97): what the section sends. */
describe('the contracts of the excursion tours', () => {
  it('names the currencies and the codes of the errors', () => {
    expect(EXCURSION_CURRENCIES).toEqual(['KGS', 'USD', 'EUR']);
    expect(ExcursionTourErrorCode).toEqual({
      notFound: 'EXCURSION_TOUR_NOT_FOUND',
      exists: 'EXCURSION_TOUR_EXISTS',
      tooManyDates: 'EXCURSION_TOUR_TOO_MANY_DATES',
      posterNotFound: 'EXCURSION_POSTER_NOT_FOUND',
      posterOverlap: 'EXCURSION_POSTER_OVERLAP',
      tooManyPosters: 'EXCURSION_TOO_MANY_POSTERS',
      tooManyPhotos: 'EXCURSION_TOO_MANY_PHOTOS',
      fileType: 'EXCURSION_FILE_TYPE',
      fileTooLarge: 'EXCURSION_FILE_TOO_LARGE',
      fileNotFound: 'EXCURSION_FILE_NOT_FOUND',
      noStorage: 'EXCURSION_NO_STORAGE',
    });
    expect(EXCURSION_PHOTO_TYPES).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(excursionFilePath('0193')).toBe('/api/excursion-files/0193');
  });

  it('takes a poster with its title trimmed, the text as typed, the facts none by default (stage 10, part 99)', () => {
    expect(
      ExcursionPosterInputSchema.parse({
        title: ' Январь–март ',
        text: '*РАСПИСАНИЕ НА 2027* 🤩\n\nАктуальные даты',
        startsOn: '2027-01-01',
        endsOn: '2027-03-31',
      }),
    ).toEqual({
      title: 'Январь–март',
      text: '*РАСПИСАНИЕ НА 2027* 🤩\n\nАктуальные даты',
      facts: null,
      startsOn: '2027-01-01',
      endsOn: '2027-03-31',
    });
  });

  it('refuses a poster of a period ending before it starts, of no text, or of a text too long', () => {
    const poster = { title: 'Новогодняя дата', text: 'Текст', startsOn: '2026-12-20' };
    expect(ExcursionPosterInputSchema.safeParse({ ...poster, endsOn: '2026-12-19' }).success).toBe(
      false,
    );
    expect(ExcursionPosterInputSchema.safeParse({ ...poster, endsOn: '2026-12-20' }).success).toBe(
      true,
    );
    expect(
      ExcursionPosterInputSchema.safeParse({ ...poster, text: '  ', endsOn: '2026-12-31' }).success,
    ).toBe(false);
    expect(
      ExcursionPosterInputSchema.safeParse({
        ...poster,
        text: 'а'.repeat(EXCURSION_POSTER_TEXT_MAX + 1),
        endsOn: '2026-12-31',
      }).success,
    ).toBe(false);
  });

  it('takes a tour with its lines trimmed, the texts none by default, switched on', () => {
    expect(
      ExcursionTourInputSchema.parse({
        name: ' Великолепный век ',
        country: 'Турция',
        route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
        departureCity: 'Бишкек',
        nights: 7,
      }),
    ).toEqual({
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: null,
      singleFee: null,
      program: null,
      partner: null,
      note: null,
      active: true,
    });
  });

  it('tells «Важно знать» absent (kept as it is) from none (cleared)', () => {
    const tour = {
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
    };
    expect('facts' in ExcursionTourInputSchema.parse(tour)).toBe(false);
    expect(ExcursionTourInputSchema.parse({ ...tour, facts: null }).facts).toBeNull();
    expect(ExcursionTourInputSchema.parse({ ...tour, facts: 'Группа 30 человек' }).facts).toBe(
      'Группа 30 человек',
    );
  });

  it('refuses a tour without a name, of no nights, or of a program too long', () => {
    const tour = { name: 'Тур', country: 'Турция', route: 'Стамбул', departureCity: 'Бишкек' };
    expect(ExcursionTourInputSchema.safeParse({ ...tour, name: '  ', nights: 7 }).success).toBe(
      false,
    );
    expect(ExcursionTourInputSchema.safeParse({ ...tour, nights: 0 }).success).toBe(false);
    expect(
      ExcursionTourInputSchema.safeParse({ ...tour, nights: 7, program: 'а'.repeat(60_001) })
        .success,
    ).toBe(false);
    expect(
      ExcursionTourInputSchema.safeParse({ ...tour, nights: 7, program: 'а'.repeat(23_000) })
        .success,
    ).toBe(true);
  });

  it('takes the dates of a schedule each day once, a price above nothing', () => {
    const day = { departsOn: '2027-01-02', price: 599, currency: 'USD' };
    expect(ExcursionDatesInputSchema.safeParse({ mode: 'add', dates: [day] }).success).toBe(true);
    expect(ExcursionDatesInputSchema.safeParse({ mode: 'replace', dates: [] }).success).toBe(true);
    expect(ExcursionDatesInputSchema.safeParse({ mode: 'add', dates: [day, day] }).success).toBe(
      false,
    );
    expect(
      ExcursionDatesInputSchema.safeParse({ mode: 'add', dates: [{ ...day, price: 0 }] }).success,
    ).toBe(false);
    expect(
      ExcursionDatesInputSchema.safeParse({
        mode: 'add',
        dates: [{ ...day, departsOn: '2027-02-30' }],
      }).success,
    ).toBe(false);
    expect(
      ExcursionDatesInputSchema.safeParse({
        mode: 'replace',
        dates: Array.from({ length: EXCURSION_DATES_MAX + 1 }, (_, at) => ({
          ...day,
          departsOn: new Date(Date.UTC(2027, 0, 1 + at)).toISOString().slice(0, 10),
        })),
      }).success,
    ).toBe(false);
  });
});
