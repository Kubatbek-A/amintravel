import { describe, expect, it } from 'vitest';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 35b (the task of 26.11, task 7): «откуда дешевле» answered with
 * the prices of the hotel from both cities, no «в подборке нет» (ru-144); «Отлично» after the
 * description — no name asked, «пока думаем» — nobody pressed (ru-145).
 */

const steps = (id: string) => EVAL_SCENARIOS.find((one) => one.id === id)!.steps;

describe('«откуда дешевле» and «отлично» (ru-144, ru-145, stage 10, part 35b)', () => {
  it('asks the comparison of both cities without a new search, and reads «в подборке нет»', () => {
    const [, , compare] = steps('ru-144-compare-departures');
    expect(compare!.expect).toMatchObject({ search: false, hotelSearch: false, lead: false });
    expect(compare!.expect.says).toHaveLength(2);
    const [notInList] = compare!.expect.avoids!;
    for (const text of [
      'Pullman в подборке нет, есть другие отели 5★.',
      'Этого отеля нет в подборке.',
      'В этой подборке его нет.',
    ]) {
      expect([text, notInList!.test(text)]).toEqual([text, true]);
    }
    for (const text of [
      'Из Алматы - 6 505 USD, из Бишкека - 7 308 USD.',
      'Новую подборку не присылаю.',
    ]) {
      expect([text, notInList!.test(text)]).toEqual([text, false]);
    }
  });

  it('reads the name asked and a customer pressed, not an offer of help', () => {
    const [, , fine, thinks] = steps('ru-145-fine-is-no-consent');
    const [name] = fine!.expect.avoids!;
    const [, pressed] = thinks!.expect.avoids!;
    for (const text of [
      'На чьё имя и фамилию оформить заявку?',
      'Напишите имя и фамилию - менеджер подтвердит цену.',
      'На кого оформить?',
    ]) {
      expect([text, name!.test(text)]).toEqual([text, true]);
    }
    for (const text of ['Оформить заявку на этот вариант?', 'Хотите сравнить с другим отелем?']) {
      expect([text, name!.test(text)]).toEqual([text, false]);
    }
    for (const text of [
      'Что вас больше смущает?',
      'Что останавливает?',
      'Чего не хватает для решения?',
    ]) {
      expect([text, pressed!.test(text)]).toEqual([text, true]);
    }
    expect(pressed!.test('Если захотите сравнить даты или город вылета - напишите, подберу.')).toBe(
      false,
    );
  });
});
