import { describe, expect, it } from 'vitest';
import { instagramPlain } from './instagram-plain.js';

describe('a text for Instagram, its Markdown marks taken off (stage 9, part 1)', () => {
  it.each([
    ['*Rixos* 5*', 'Rixos 5*'],
    ['Отель 4* и 5*', 'Отель 4* и 5*'],
    ['**Цена** 1 200 USD', 'Цена 1 200 USD'],
    ['__Важно__ и _срочно_', 'Важно и срочно'],
    ['~зачёркнуто~ и `код`', 'зачёркнуто и код'],
    ['https://booking.com/hotel/tr/a_b_c.html', 'https://booking.com/hotel/tr/a_b_c.html'],
    ['[отель](https://x.kg/a)', 'отель: https://x.kg/a'],
    ['# Итого', 'Итого'],
    ['## Итого\nстрока', 'Итого\nстрока'],
    // Stage 10, part 32b: a point at the start of a line — Instagram makes it a list of its own.
    ['— пункт', '▫️ пункт'],
    ['- пункт', '▫️ пункт'],
    ['  – пункт', '▫️ пункт'],
    ['• пункт', '▫️ пункт'],
    ['* пункт', '▫️ пункт'],
    ['Даты:\n- 26.01\n- 02.02', 'Даты:\n▫️ 26.01\n▫️ 02.02'],
    ['-5 градусов', '-5 градусов'],
    ['Цена - 1 200 USD', 'Цена - 1 200 USD'],
    ['**Цена** - 1 200 USD', 'Цена - 1 200 USD'],
    ['Советую *№1*', 'Советую №1'],
    ['Rixos 5* и Titanic 4*', 'Rixos 5* и Titanic 4*'],
    ['Скидка 5 * 2', 'Скидка 5 * 2'],
    ['snake_case_name', 'snake_case_name'],
    ['№2 — #1 по отзывам', '№2 — #1 по отзывам'],
  ])('%j → %j', (text, plain) => {
    expect(instagramPlain(text)).toBe(plain);
  });

  it('takes the marks off every line of a longer reply', () => {
    expect(
      instagramPlain(
        '*Wyndham Dubai Marina* 4*\n— *12.01* — 7 ночей\n— цена **1 250 USD**\nПодробнее: https://x.kg/a_b',
      ),
    ).toBe(
      'Wyndham Dubai Marina 4*\n▫️ 12.01 — 7 ночей\n▫️ цена 1 250 USD\nПодробнее: https://x.kg/a_b',
    );
  });
});
