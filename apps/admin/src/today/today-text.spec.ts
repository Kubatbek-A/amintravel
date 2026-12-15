import type { TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { deals } from '../i18n/ru-deals.js';
import { todayItem } from '../test/today.js';
import { DEALS_NS } from '../deals/deals-i18n.js';
import { elapsedText, paymentDueText, reasonText } from './today-text.js';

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

  // Stage 10, part 103: who waits for whom, by where the case comes from.
  it('says a customer wrote and got no answer', () => {
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), cause: 'customer_wrote' }), NOW, t, common),
    ).toBe('Клиент написал, нет ответа · 12 мин');
    // An API before the part sends no cause.
    expect(reasonText(todayItem({ since: at(12 * MINUTE) }), NOW, t, common)).toBe(
      'Клиент написал, нет ответа · 12 мин',
    );
  });

  it('says the bot waits for an answer of a manager, with its question', () => {
    const question = (text: string | null) =>
      reasonText(
        todayItem({ since: at(3 * HOUR), cause: 'ai_question', question: text }),
        NOW,
        t,
        common,
      );
    expect(question('Есть ли аквапарк?')).toBe(
      'Бот ждёт ответа менеджера: Есть ли аквапарк? · 3 ч',
    );
    expect(question(null)).toBe('Бот ждёт ответа менеджера · 3 ч');
  });

  it('says the answer did not go', () => {
    expect(
      reasonText(todayItem({ since: at(3 * HOUR), cause: 'reply_failed' }), NOW, t, common),
    ).toBe('Ответ клиенту не ушёл · 3 ч');
  });

  it('says why the AI could not answer: the customer waits', () => {
    expect(
      reasonText(
        todayItem({ since: at(12 * MINUTE), cause: 'ai_mark', attention: 'ai_failed' }),
        NOW,
        t,
        common,
      ),
    ).toBe('Клиент ждёт: бот не смог ответить · 12 мин');
    expect(
      reasonText(todayItem({ since: at(12 * MINUTE), attention: 'late_message' }), NOW, t, common),
    ).toBe('Клиент ждёт: сообщение пришло поздно · 12 мин');
  });

  it('says the AI is off, or the contact is off its list', () => {
    expect(
      reasonText(
        todayItem({ since: at(12 * MINUTE), cause: 'ai_idle', attention: 'ai_disabled' }),
        NOW,
        t,
        common,
      ),
    ).toBe('Клиент ждёт: бот выключен · 12 мин');
    expect(
      reasonText(todayItem({ since: at(3 * HOUR), attention: 'ai_not_listed' }), NOW, t, common),
    ).toBe('Клиент ждёт: контакт вне списка, ответить из админки нельзя · 3 ч');
  });

  it('says a conversation was handed over and nobody answered yet', () => {
    expect(reasonText(todayItem({ kind: 'handed_over', since: at(HOUR) }), NOW, t, common)).toBe(
      'Передан менеджеру, ответа ещё нет · 1 ч',
    );
    expect(
      reasonText(
        todayItem({ kind: 'handed_over', cause: 'ai_off', since: at(2 * HOUR) }),
        NOW,
        t,
        common,
      ),
    ).toBe('Бот выключен для клиента, ответа ещё нет · 2 ч');
  });

  it('says a deal stands', () => {
    expect(reasonText(todayItem({ kind: 'deal_stuck', since: at(3 * DAY) }), NOW, t, common)).toBe(
      'Нет движения · 3 дня',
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
      expect(due(null)).toBe('Бронь без срока оплаты · 3 дня');
    });

    it('says the payment of a case under another one, without its time (stage 10, part 103)', () => {
      expect(paymentDueText('2026-11-09', NOW, t)).toBe('Оплата просрочена на 1 день');
      expect(paymentDueText('2026-11-10', NOW, t)).toBe('Срок оплаты сегодня');
      expect(paymentDueText(null, NOW, t)).toBe('Бронь без срока оплаты');
    });
  });
});
