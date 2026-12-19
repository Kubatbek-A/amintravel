import { describe, expect, it } from 'vitest';
import { countryDepartureOf, parseCountryDepartures } from './setting-lines.js';
import { SETTINGS } from './settings.js';

/*
 * The city of the departure by the country (stage 10, part 110 — the owner, 2026-12-19: «Надо им
 * показывать в первую очередь туры из Алматы в Дубай … В приоритете из Алматы»): the setting
 * `search.countryDepartures`, a line «Страна: город».
 */
describe('the city of the departure by the country', () => {
  it('reads «Страна: город», the countries of one city by commas, the notes skipped', () => {
    expect(parseCountryDepartures('ОАЭ: Алматы\n# заметка\n Оман , Катар :Ташкент ')).toEqual({
      rules: [
        { country: 'ОАЭ', city: 'Алматы' },
        { country: 'Оман', city: 'Ташкент' },
        { country: 'Катар', city: 'Ташкент' },
      ],
      errors: [],
    });
    expect(parseCountryDepartures('')).toEqual({ rules: [], errors: [] });
  });

  it('tells what is wrong in a line, and a country twice', () => {
    expect(
      parseCountryDepartures(
        `ОАЭ: Алматы\nОАЭ Алматы\n: Алматы\nТурция:\n оаэ : Бишкек\n${'я'.repeat(61)}: Алматы`,
      ).errors,
    ).toEqual([
      'Строка 2: нет двоеточия — пишите «Страна: город вылета», например «ОАЭ: Алматы»',
      'Строка 3: нужны страна и город через двоеточие: «Страна: город вылета»',
      'Строка 4: нужны страна и город через двоеточие: «Страна: город вылета»',
      'Строка 5: «оаэ» уже есть в строке 1',
      'Строка 6: название длиннее 60 символов',
    ]);
    const many = `${Array.from({ length: 51 }, (_, at) => `Страна ${at}`).join(', ')}: Алматы`;
    expect(parseCountryDepartures(many).errors).toEqual(['Не больше 50 стран']);
  });

  it('finds the city of a country by its name in any case and spacing, «ё» as «е»', () => {
    const { rules } = parseCountryDepartures('ОАЭ: Алматы\nОбъединённые Арабские Эмираты: Алматы');
    expect(countryDepartureOf(rules, ' оаэ ')).toBe('Алматы');
    expect(countryDepartureOf(rules, 'Объединенные  арабские эмираты')).toBe('Алматы');
    expect(countryDepartureOf(rules, 'Турция')).toBeUndefined();
    expect(countryDepartureOf([], 'ОАЭ')).toBeUndefined();
  });

  it('is empty by default, takes a rule and refuses a line without a city', () => {
    const setting = SETTINGS['search.countryDepartures'];
    expect(setting.default).toEqual({ departures: '' });
    expect(setting.group).toBe('search');
    expect(setting.schema.safeParse({ departures: 'ОАЭ: Алматы' }).success).toBe(true);
    expect(setting.schema.safeParse({ departures: 'ОАЭ' }).success).toBe(false);
  });
});
