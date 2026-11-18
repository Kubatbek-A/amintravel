import { describe, expect, it } from 'vitest';
import { MEAL_CLASSES, mealClassOf, parseMealRules } from './meal-rules.js';
import { SETTINGS } from './settings.js';

describe('the classes of meal (stage 10, part 4)', () => {
  it('classes a meal by the meal group of the supplier first, then by the meal of the price', () => {
    // The live groups of Kompas and Crystal Bay (SearchTour_MEALS, `mealGroup` of a price).
    expect(['AI', 'UAI', 'BB', 'HB', 'FB', 'ROOM ONLY'].map((group) => mealClassOf(group))).toEqual(
      [
        'all_inclusive',
        'ultra_all_inclusive',
        'breakfast',
        'half_board',
        'full_board',
        'room_only',
      ],
    );
    // A hotel's own name of its all inclusive is all inclusive by its group, and by itself too.
    for (const meal of ['GLORIA AI', 'DELUXE AI', 'HIGH CLASS AI', 'Soft AI', 'AI+']) {
      expect([meal, mealClassOf('AI', meal), mealClassOf(null, meal)]).toEqual([
        meal,
        'all_inclusive',
        'all_inclusive',
      ]);
    }
    expect(mealClassOf(undefined, 'ULTRA ALL INCLUSIVE')).toBe('ultra_all_inclusive');
    expect(mealClassOf('', 'Всё включено')).toBe('all_inclusive');
    expect(mealClassOf('ROOM ONLY', 'RO')).toBe('room_only');
    expect(mealClassOf(null, 'Завтрак шведский стол')).toBe('breakfast');
    // A group not understood leaves it to the meal; none understood — no class.
    expect(mealClassOf('XX', 'HB')).toBe('half_board');
    expect(mealClassOf('XX', 'MAIN', 'RAIL')).toBeNull();
    expect(MEAL_CLASSES).toHaveLength(6);
  });
});

describe('the rules of the meal of a list (stage 10, part 4)', () => {
  it('reads the default: the beach of Turkey all inclusive and more', () => {
    expect(parseMealRules(SETTINGS['search.defaultMeals'].default.rules)).toEqual({
      rules: [
        {
          country: 'Турция',
          places: ['Алания', 'Анталия', 'Белек', 'Кемер', 'Сиде'],
          meals: ['all_inclusive', 'ultra_all_inclusive'],
        },
      ],
      errors: [],
    });
  });

  it('reads the words of the owner in any case, with «ё» or «е», codes, a whole country, and skips the empty lines and the notes', () => {
    expect(
      parseMealRules(
        '# Турфирма, 2026-11-18\n\nЕгипет: ВСЕ ВКЛЮЧЕНО\n  ОАЭ (Дубай) :  завтрак, «полупансион» \nТаиланд: BB и выше',
      ),
    ).toEqual({
      rules: [
        { country: 'Египет', places: [], meals: ['all_inclusive'] },
        { country: 'ОАЭ', places: ['Дубай'], meals: ['breakfast', 'half_board'] },
        {
          country: 'Таиланд',
          places: [],
          meals: ['breakfast', 'half_board', 'full_board', 'all_inclusive', 'ultra_all_inclusive'],
        },
      ],
      errors: [],
    });
  });

  it('refuses a line it cannot read, with its number and why', () => {
    const { errors } = parseMealRules(
      'Турция всё включено\nТурция (Кемер: AI\nТурция (): AI\nТурция:\nТурция (Кемер): обед',
    );
    expect(errors).toEqual([
      'Строка 1: нет двоеточия — пишите «Страна (направления): питание»',
      'Строка 2: страну и направления пишите так: «Турция (Алания, Кемер)»',
      'Строка 3: в скобках не названо ни одного направления',
      expect.stringMatching(/^Строка 4: не названо питание — пишите: без питания, завтрак/u),
      expect.stringMatching(/^Строка 5: питание «обед» не понято — пишите: без питания/u),
    ]);
  });
});
