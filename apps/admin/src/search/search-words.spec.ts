import { describe, expect, it } from 'vitest';
import {
  extraName,
  hotelSections,
  hotelTitle,
  includedLines,
  mealLine,
  nightsText,
  partyLine,
  placementLine,
  placementUnder,
} from './search-words.js';

/*
 * The words of «Поиск туров» instead of the suppliers' codes (stage 10, part 58 — the owner's
 * remarks of 2026-12-07).
 */

describe('the words of the search page (stage 10, part 58)', () => {
  it('shows the name of a hotel without the litter of the supplier, its case kept (remark 2)', () => {
    expect(hotelTitle('Cuu Long Hotel Phu Quoc,')).toBe('Cuu Long Hotel Phu Quoc');
    expect(hotelTitle('Combine Roulette 3* Phu Quoc Hotel')).toBe(
      'Combine Roulette Phu Quoc Hotel',
    );
    expect(hotelTitle('ROULETTE 3* PHU QUOC')).toBe('ROULETTE PHU QUOC');
    expect(hotelTitle('Sea Star (4*) ')).toBe('Sea Star');
    expect(hotelTitle('TIANZE BEACH RESORT *****')).toBe('TIANZE BEACH RESORT');
    // A name that is nothing but stars stays.
    expect(hotelTitle('5*')).toBe('5*');
  });

  it('writes the meal and the placement in words with the code beside (remark 7)', () => {
    expect(mealLine('BB')).toBe('Питание на базе завтрака (BB)');
    expect(mealLine('AI')).toBe('Всё включено (AI)');
    expect(mealLine('XYZ')).toBe('XYZ');
    expect(placementLine('DBL')).toBe('двухместное (DBL)');
    expect(placementLine('DBL+EXB')).toBe('двухместное + доп. кровать (DBL+EXB)');
    expect(placementLine('2ADL+1CHD')).toBe('2 взр. + 1 реб. (2ADL+1CHD)');
    expect(placementLine('STD')).toBe('STD');
  });

  it('gathers what a tour includes by kinds, the days only when they are not the tour’s (remark 9)', () => {
    const tour = { from: '2026-12-08', to: '2026-12-17' };
    const item = (
      kind: 'flight' | 'hotel' | 'transfer' | 'insurance' | 'fee',
      name: string,
      from = tour.from,
      to = tour.to,
    ) => ({
      kind,
      name,
      dateFrom: from,
      dateTo: to,
      url: null,
      stopped: false,
    });
    const lines = includedLines(
      [
        item('fee', 'Гарантированный Взнос (Туркод): ТУРКОД', tour.from, tour.from),
        item('transfer', 'Трансфер: VN: Group аэропорт Фукуок - отель - аэропорт Фукуок.'),
        item('hotel', 'Cuu Long / TWIN / BB', '2026-12-09'),
        item('flight', 'Алматы - Фукуок - Алматы'),
        item('insurance', 'Медицинская страховка'),
      ],
      tour,
    );

    expect(lines.map((line) => line.kind)).toEqual([
      'flight',
      'hotel',
      'transfer',
      'insurance',
      'other',
    ]);
    expect(lines.find((line) => line.kind === 'transfer')?.note).toBe('group');
    // The hotel of a night flight from the next day is still the days of the tour.
    expect(lines.find((line) => line.kind === 'hotel')?.dates).toBeNull();
    expect(lines.find((line) => line.kind === 'other')?.dates).toEqual({
      from: tour.from,
      to: tour.from,
    });
  });

  it('names a paid extra shortly, without the hotel and the room (remark 11)', () => {
    expect(extraName({ name: 'Гала-ужин', title: 'Гала-ужин 31.12 / Cuu Long / TWIN / BB' })).toBe(
      'Гала-ужин',
    );
    expect(extraName({ name: '', title: 'Экскурсия / Cuu Long / TWIN' })).toBe('Экскурсия');
  });

  it('puts what is known of a hotel into sections, the rest into «Прочее»', () => {
    const sections = hotelSections([
      { group: 'Пляж', name: 'Песчаный пляж', value: null },
      { group: 'Пляж', name: 'До пляжа (м)', value: '50' },
      { group: 'Для детей', name: 'Детский клуб', value: null },
      { group: 'В номере', name: 'Сейф', value: null },
      { group: 'Бассейн', name: 'Открытый бассейн', value: null },
      { group: null, name: 'Вид: Гарантия', value: null },
    ]);

    expect(sections.map((one) => one.section)).toEqual([
      'beach',
      'territory',
      'children',
      'room',
      'other',
    ]);
    expect(sections[0]?.points).toEqual(['Песчаный пляж', 'До пляжа (м) — 50']);
  });

  it('writes the nights and the party in one form on the whole page', () => {
    expect(nightsText(1)).toBe('1 ночь');
    expect(nightsText(3)).toBe('3 ночи');
    expect(nightsText(9)).toBe('9 ночей');
    expect(nightsText(11)).toBe('11 ночей');
    expect(partyLine(2, [])).toBe('2 взрослых');
    expect(partyLine(1, [])).toBe('1 взрослый');
    expect(partyLine(2, [5])).toBe('2 взрослых + ребёнок 5 лет');
    expect(partyLine(2, [7, 4])).toBe('2 взрослых + дети 4 и 7 лет');
    expect(partyLine(2, [1])).toBe('2 взрослых + ребёнок 1 год');
  });

  it('writes the placement of the supplier under the room as it came, unless the room says it (stage 10, part 69)', () => {
    expect(placementUnder('SUPERIOR ROOM', '2+2(4-11,99)one exb')).toBe('2+2(4-11,99)one exb');
    expect(placementUnder('Deluxe', ' 3+1(2-8,99)no exb ')).toBe('3+1(2-8,99)no exb');
    expect(placementUnder('STANDARD DBL', 'DBL')).toBeNull();
    expect(placementUnder('Standard dbl', 'DBL')).toBeNull();
    expect(placementUnder('Standard', '  ')).toBeNull();
    expect(placementUnder('Standard', null)).toBeNull();
  });
});
