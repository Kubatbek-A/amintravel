import { describe, expect, it } from 'vitest';
import { botFollowUpDay, dayOfWords } from './follow-up-dates.js';

/** 15.12.2026, a Tuesday. */
const TODAY = '2026-12-15';

/** The day of a follow-up out of the customer's words (stage 10, part 107). */
describe('the day of the customer’s words', () => {
  it.each([
    ['сегодня вечером', '2026-12-15', false],
    ['завтра', '2026-12-16', false],
    ['Послезавтра напишу', '2026-12-17', false],
    ['через три дня', '2026-12-18', false],
    ['через 3 дня', '2026-12-18', false],
    ['через пару дней', '2026-12-17', false],
    ['через несколько дней', '2026-12-18', true],
    ['на днях', '2026-12-18', true],
    ['через неделю', '2026-12-22', false],
    ['через две недели', '2026-12-29', false],
    ['через месяц', '2027-01-15', true],
    ['через полгода', '2027-06-16', true],
    ['в понедельник', '2026-12-21', false],
    ['в пятницу отпишусь', '2026-12-18', false],
    ['во вторник', '2026-12-22', false],
    ['к среде', '2026-12-16', false],
    ['20-го', '2026-12-20', false],
    ['10 числа', '2027-01-10', false],
    ['20 декабря', '2026-12-20', false],
    ['5 января', '2027-01-05', false],
    ['18.12', '2026-12-18', false],
    ['03.01.2027', '2027-01-03', false],
    ['после зарплаты', '2026-12-21', true],
    ['как получу зп', '2026-12-21', true],
    ['в следующем месяце', '2027-01-01', true],
    ['в начале января', '2027-01-01', true],
    ['после праздников', '2027-01-11', true],
    ['после нового года', '2027-01-11', true],
    ['на выходных', '2026-12-19', true],
    ['на следующей неделе', '2026-12-21', true],
    ['в конце недели', '2026-12-18', true],
    ['в конце месяца', '2026-12-25', true],
  ])('«%s» — %s', (words, dueOn, approx) => {
    expect(dayOfWords(words, TODAY)).toEqual({ dueOn, approx });
  });

  it('does not make up a day of words without one', () => {
    for (const words of ['потом', 'позже напишу', 'посоветуюсь с мужем', '']) {
      expect(dayOfWords(words, TODAY)).toBeNull();
    }
  });

  it('does not take other words for a weekday or a date', () => {
    expect(dayOfWords('когда будут средства', TODAY)).toBeNull();
    expect(dayOfWords('через 1.5 месяца', TODAY)).toBeNull();
    expect(dayOfWords('в среду', TODAY)).toEqual({ dueOn: '2026-12-16', approx: false });
    expect(dayOfWords('по средам', TODAY)).toEqual({ dueOn: '2026-12-16', approx: false });
  });

  it('does not fail on a count that is not a day', () => {
    expect(dayOfWords('через 99999999999 дней', TODAY)).toBeNull();
  });

  it('reads the salary and the holidays by the month', () => {
    expect(dayOfWords('после зарплаты', '2026-12-21')).toEqual({
      dueOn: '2027-01-06',
      approx: true,
    });
    expect(dayOfWords('после зарплаты', '2026-12-03')).toEqual({
      dueOn: '2026-12-06',
      approx: true,
    });
    expect(dayOfWords('после праздников', '2027-03-10')).toEqual({
      dueOn: '2027-03-24',
      approx: true,
    });
    expect(dayOfWords('после праздников', '2027-06-10')).toEqual({
      dueOn: '2027-06-17',
      approx: true,
    });
  });
});

describe('the day of a follow-up the bot sets', () => {
  it('«подумаю» without a day — in two days', () => {
    expect(botFollowUpDay({ reason: 'thinking', when: null, date: null }, TODAY)).toEqual({
      dueOn: '2026-12-17',
      approx: false,
    });
  });

  it('the words first, then the model’s date «примерно», else a week «примерно»', () => {
    expect(
      botFollowUpDay({ reason: 'will_write', when: 'в понедельник', date: '2026-12-30' }, TODAY),
    ).toEqual({ dueOn: '2026-12-21', approx: false });
    expect(
      botFollowUpDay(
        { reason: 'will_write', when: 'когда вернусь из командировки', date: '2026-12-25' },
        TODAY,
      ),
    ).toEqual({ dueOn: '2026-12-25', approx: true });
    expect(botFollowUpDay({ reason: 'will_write', when: 'позже', date: null }, TODAY)).toEqual({
      dueOn: '2026-12-22',
      approx: true,
    });
    expect(botFollowUpDay({ reason: 'thinking', when: 'не знаю', date: 'завтра' }, TODAY)).toEqual({
      dueOn: '2026-12-22',
      approx: true,
    });
  });

  it('does not take a day that is not (the 29th of February of a common year)', () => {
    expect(
      botFollowUpDay({ reason: 'will_write', when: 'потом', date: '2027-02-29' }, TODAY),
    ).toEqual({ dueOn: '2026-12-22', approx: true });
  });

  it('never before today, never past six months', () => {
    expect(botFollowUpDay({ reason: 'will_write', when: null, date: '2026-12-01' }, TODAY)).toEqual(
      { dueOn: '2026-12-22', approx: true },
    );
    expect(
      botFollowUpDay({ reason: 'will_write', when: 'через 300 дней', date: null }, TODAY),
    ).toEqual({ dueOn: '2027-06-16', approx: true });
    expect(botFollowUpDay({ reason: 'will_write', when: null, date: '2027-12-01' }, TODAY)).toEqual(
      { dueOn: '2027-06-16', approx: true },
    );
  });
});
