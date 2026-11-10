import type { TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { deals } from '../i18n/ru-deals.js';
import { todayItem } from '../test/today.js';
import { DEALS_NS } from '../deals/deals-i18n.js';
import { elapsedText, reasonText } from './today-text.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-11-10T12:00:00Z');
const at = (ms: number) => new Date(NOW - ms).toISOString();

describe('the words of the queue', () => {
  const i18n = createI18n();
  let t: TFunction<'deals'>;
  let common: TFunction;

  beforeAll(() => {
    i18n.addResourceBundle('ru', DEALS_NS, deals);
    t = i18n.getFixedT<'deals'>('ru', DEALS_NS);
    common = i18n.getFixedT('ru');
  });

  it('counts minutes, hours and days', () => {
    expect(elapsedText(at(30_000), NOW, t)).toBe('меньше минуты');
    expect(elapsedText(at(12 * MINUTE), NOW, t)).toBe('12 мин');
    expect(elapsedText(at(3 * HOUR), NOW, t)).toBe('3 ч');
    expect(elapsedText(at(DAY), NOW, t)).toBe('1 день');
    expect(elapsedText(at(3 * DAY), NOW, t)).toBe('3 дня');
    expect(elapsedText(at(5 * DAY), NOW, t)).toBe('5 дней');
    expect(elapsedText(at(11 * DAY), NOW, t)).toBe('11 дней');
    expect(elapsedText(at(21 * DAY), NOW, t)).toBe('21 день');
  });

  it('says a customer waits', () => {
    expect(reasonText(todayItem({ since: at(12 * MINUTE) }), NOW, t, common)).toBe(
      'Ждёт ответа 12 мин',
    );
  });

  it('says why the AI could not answer', () => {
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), attention: 'ai_failed' }), NOW, t, common),
    ).toBe('Ждёт менеджера: AI не смог ответить, 12 мин');
  });

  it('says the AI is off, or the contact is off its list', () => {
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), attention: 'ai_disabled' }), NOW, t, common),
    ).toBe('Ждёт менеджера: AI выключен, 12 мин');
    expect(
      reasonText(todayItem({ since: at(3 * HOUR), attention: 'ai_not_listed' }), NOW, t, common),
    ).toBe('Контакт вне списка: ответить из админки нельзя, 3 ч');
  });

  it('says a conversation was handed over', () => {
    expect(reasonText(todayItem({ kind: 'handed_over', since: at(HOUR) }), NOW, t, common)).toBe(
      'AI передал, никто не взял: 1 ч',
    );
  });

  it('says a deal stands', () => {
    expect(reasonText(todayItem({ kind: 'deal_stuck', since: at(3 * DAY) }), NOW, t, common)).toBe(
      'Нет движения 3 дня',
    );
  });

  describe('of a payment', () => {
    const due = (paymentDueOn: string | null, since = at(3 * DAY)) =>
      reasonText(todayItem({ kind: 'payment_due', since, paymentDueOn }), NOW, t, common);

    it('counts the days of Bishkek, not of the computer', () => {
      expect(due('2026-11-10')).toBe('Срок оплаты сегодня');
      expect(due('2026-11-11')).toBe('Срок оплаты завтра');
      expect(due('2026-11-12')).toBe('Срок оплаты через 2 дня');
      expect(due('2026-11-09')).toBe('Оплата просрочена на 1 день');
      expect(due('2026-11-05')).toBe('Оплата просрочена на 5 дней');
    });

    it('counts it after midnight of Bishkek, still before the midnight of UTC', () => {
      const lateEvening = Date.parse('2026-11-10T20:00:00Z');
      expect(
        reasonText(
          todayItem({ kind: 'payment_due', paymentDueOn: '2026-11-11' }),
          lateEvening,
          t,
          common,
        ),
      ).toBe('Срок оплаты сегодня');
    });

    it('says a booking has no date', () => {
      expect(due(null)).toBe('Бронь без срока оплаты 3 дня');
    });
  });
});
