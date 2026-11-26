import { describe, expect, it } from 'vitest';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogue of stage 10, part 35a (the owner, 2026-11-26: «не надо указывать и говорить про
 * рейтинг на букинге»): the list has no line of the rating, the reply to a question of the rating
 * names no score and no Booking.com (ru-143).
 */

const steps = EVAL_SCENARIOS.find((one) => one.id === 'ru-143-no-booking-rating')!.steps;

describe('the rating of the guests neither listed nor said (ru-143, stage 10, part 35a)', () => {
  it('reads a score or Booking.com in a reply, not the link to the page of the hotel', () => {
    const [said] = steps[1]!.expect.avoids!;
    for (const text of [
      'У Twinpalms Phuket оценка гостей 9.3/10 на Booking.com.',
      'Рейтинг у него 8,7 из 10.',
      'На букинге у него хорошие отзывы.',
      'Booking.com оценивает его высоко.',
    ]) {
      expect([text, said!.test(text)]).toEqual([text, true]);
    }
    for (const text of [
      'Отзывы гостей можно посмотреть на странице отеля: https://www.booking.com/hotel/th/twinpalms-phuket.html',
      'Могу уточнить у менеджера 🙏',
      'Вылет 10.01, 7 ночей.',
    ]) {
      expect([text, said!.test(text)]).toEqual([text, false]);
    }
  });

  it('reads the line of the rating in a list, not the link', () => {
    const [listed] = steps[0]!.expect.unlisted!;
    expect(listed!.test('⭐ 9,3/10 на Booking.com (238 отзывов)')).toBe(true);
    expect(listed!.test('⭐ 9,1/10 на Booking')).toBe(true);
    expect(listed!.test('🔗 https://www.booking.com/hotel/th/twinpalms-phuket.html')).toBe(false);
  });
});
