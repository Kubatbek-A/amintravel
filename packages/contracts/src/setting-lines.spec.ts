import { describe, expect, it } from 'vitest';
import { SETTINGS } from './settings.js';
import {
  handoffCaseErrors,
  handoffCases,
  mealCode,
  parseCountrySuppliers,
  parseDirectionNames,
  parseMealWords,
} from './setting-lines.js';

const parsed = (key: keyof typeof SETTINGS, value: unknown) =>
  SETTINGS[key].schema.safeParse(value).success;

describe('the settings moved from the code (stage 10, part 11)', () => {
  it('reads the cases of the handoff a line each, without the stops at their ends', () => {
    expect(handoffCases('группа от 6 человек;\n\n# заметка\n бизнес-класс. \n')).toEqual([
      'группа от 6 человек',
      'бизнес-класс',
    ]);
    expect(handoffCases(SETTINGS['ai.mandatoryHandoff'].default.cases)).toEqual([
      'нужно больше пяти номеров',
      'составной тур или несколько стран',
      'отдельные авиабилеты',
      'бизнес-класс',
      'отмена, перенос, возврат по уже купленному туру',
    ]);
    expect(handoffCaseErrors('x'.repeat(201))).toEqual(['Строка 1: длиннее 200 символов']);
    expect(
      handoffCaseErrors(Array.from({ length: 16 }, (_, at) => `случай ${at}`).join('\n')),
    ).toEqual(['Не больше 15 случаев']);
    expect(parsed('ai.mandatoryHandoff', { cases: '' })).toBe(true);
  });

  it('reads the dictionary of the meals: one code a line, each once', () => {
    expect(mealCode(' all  inclusive+ ')).toBe('ALL INCLUSIVE');
    expect(parseMealWords('bb: завтраки\nAI: всё включено')).toEqual({
      words: [
        { code: 'BB', words: 'завтраки' },
        { code: 'AI', words: 'всё включено' },
      ],
      errors: [],
    });
    expect(parseMealWords('BB завтраки\nБ: x\nHB:\nAI: a\nai: b').errors).toEqual([
      'Строка 1: нет двоеточия — пишите «КОД: слова», например «BB: завтраки»',
      'Строка 2: код питания пишите латиницей и цифрами, например BB или ALL INCLUSIVE',
      'Строка 3: нет слов для HB',
      'Строка 5: код AI уже есть в строке 4',
    ]);
    expect(parseMealWords('').errors).toEqual(['Нужна хотя бы одна строка «КОД: слова»']);
    const dictionary = parseMealWords(SETTINGS['ai.mealWords'].default.words);
    expect(dictionary.errors).toEqual([]);
    expect(dictionary.words.map((one) => one.code)).toEqual([
      'AI',
      'ALL INCLUSIVE',
      'UAI',
      'ULTRA ALL INCLUSIVE',
      'HB',
      'BB',
      'FB',
      'RO',
      'OB',
      'ROOM ONLY',
    ]);
    expect(parsed('ai.mealWords', { words: 'BB' })).toBe(false);
  });

  it('reads the main suppliers of the countries: «Страна: поставщик» (stage 10, part 31)', () => {
    expect(parseCountrySuppliers('Вьетнам: Crystal Bay\n Камбоджа , Лаос :Kompas ')).toEqual({
      rules: [
        { country: 'Вьетнам', supplier: 'Crystal Bay' },
        { country: 'Камбоджа', supplier: 'Kompas' },
        { country: 'Лаос', supplier: 'Kompas' },
      ],
      errors: [],
    });
    expect(
      parseCountrySuppliers(
        'Вьетнам Crystal Bay\nВьетнам:\n: Kompas\nТаиланд: Kompas\nтаиланд: Crystal Bay',
      ).errors,
    ).toEqual([
      'Строка 1: нет двоеточия — пишите «Страна: поставщик», например «Вьетнам: Crystal Bay»',
      'Строка 2: нужны страна и поставщик через двоеточие: «Страна: поставщик»',
      'Строка 3: нужны страна и поставщик через двоеточие: «Страна: поставщик»',
      'Строка 5: «таиланд» уже есть в строке 4',
    ]);
    expect(SETTINGS['search.countrySuppliers'].default).toEqual({
      main: 'Kompas',
      countries: 'Вьетнам: Crystal Bay',
    });
    expect(parsed('search.countrySuppliers', { main: '', countries: '' })).toBe(true);
    expect(parsed('search.countrySuppliers', { main: 'Kompas', countries: 'Вьетнам' })).toBe(false);
  });

  it('reads the names of the directions: «как у поставщика = как клиенту»', () => {
    expect(parseDirectionNames('Dubai = Дубай\n Алания=Аланья ')).toEqual({
      names: [
        { supplier: 'Dubai', customer: 'Дубай' },
        { supplier: 'Алания', customer: 'Аланья' },
      ],
      errors: [],
    });
    expect(
      parseDirectionNames('Dubai Дубай\n= Дубай\na = b = c\ndubai = x\nDubai = y').errors,
    ).toEqual([
      'Строка 1: нет знака «=» — пишите «как у поставщика = как клиенту», например «Dubai = Дубай»',
      'Строка 2: нужны два названия через один знак «=»: «как у поставщика = как клиенту»',
      'Строка 3: нужны два названия через один знак «=»: «как у поставщика = как клиенту»',
      'Строка 5: «Dubai» уже есть в строке 4',
    ]);
    expect(SETTINGS['search.directionNames'].default).toEqual({ names: '' });
    expect(parsed('search.directionNames', { names: 'Phu Quoc = Фукуок' })).toBe(true);
    expect(parsed('search.directionNames', { names: 'Phu Quoc' })).toBe(false);
  });

  it('keeps the defaults of the constants and the bounds of each setting', () => {
    expect(
      [
        'search.defaultStars',
        'search.preferredScore',
        'search.minReviews',
        'search.mealNearPercent',
        'search.familyPartyFrom',
        'search.directionsShown',
        'search.beforeNewYearPercent',
        'search.nearDatesDays',
        'search.nearDatesPercent',
        'search.ownBedFromAge',
        'search.hotelVariants',
        'ai.failuresBeforeHandoff',
      ].map((key) => [key, SETTINGS[key as keyof typeof SETTINGS].default]),
    ).toEqual([
      ['search.defaultStars', 4],
      ['search.preferredScore', 80],
      ['search.minReviews', 20],
      ['search.mealNearPercent', 10],
      ['search.familyPartyFrom', 4],
      ['search.directionsShown', 8],
      ['search.beforeNewYearPercent', 10],
      ['search.nearDatesDays', 3],
      ['search.nearDatesPercent', 5],
      ['search.ownBedFromAge', 2],
      ['search.hotelVariants', 12],
      ['ai.failuresBeforeHandoff', 2],
    ]);
    expect(SETTINGS['search.defaultDeparture'].default).toEqual({ city: 'Бишкек' });
    expect(SETTINGS['search.nightFlightUntil'].default).toEqual({ time: '05:00' });
    expect(SETTINGS['search.lateArrivalFrom'].default).toEqual({ time: '20:00' });
    expect(SETTINGS['search.earlyDepartureUntil'].default).toEqual({ time: '10:00' });
    expect(SETTINGS['ai.listPriceLine'].default).toEqual({
      line: '💰 цены актуальны на момент просчёта',
    });
    expect(SETTINGS['ai.packageIncludes'].default).toEqual({
      list: '🚗 групповой трансфер аэропорт-отель-аэропорт\n➕ медицинская страховка',
      short: 'трансфер, медицинская страховка',
      model: 'трансфер аэропорт - отель - аэропорт, медицинская страховка',
    });
    expect(parsed('search.nightFlightUntil', { time: '24:00' })).toBe(false);
    expect(parsed('search.nightFlightUntil', { time: '5:00' })).toBe(false);
    expect(parsed('search.lateArrivalFrom', { time: '21:30' })).toBe(true);
    expect(parsed('search.defaultDeparture', { city: ' ' })).toBe(false);
    expect(parsed('search.mealNearPercent', 101)).toBe(false);
    expect(parsed('search.beforeNewYearPercent', 91)).toBe(false);
    expect(parsed('search.defaultStars', 0)).toBe(false);
    expect(parsed('search.preferredScore', 49)).toBe(false);
    expect(parsed('search.hotelVariants', 17)).toBe(false);
    expect(parsed('ai.failuresBeforeHandoff', 0)).toBe(false);
    expect(parsed('ai.listPriceLine', { line: '💰' })).toBe(false);
    expect(parsed('ai.packageIncludes', { list: 'a', short: '', model: 'c' })).toBe(false);
  });
});
