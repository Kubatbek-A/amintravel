import type { FollowUpEvent } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { priceText } from '../search/search-text.js';
import {
  byTime,
  followUpLine,
  historyLine,
  lineOfReminder,
  monthTitle,
  offerText,
  quickDay,
  shiftedDay,
  shortDay,
  weekTitle,
} from './follow-up-text.js';

const t = createI18n().t;
/** 15.12.2026, a Tuesday. */
const TODAY = '2026-12-15';

/** The words of the follow-ups (stage 10, part 107). */
describe('the words of a follow-up', () => {
  const line = (values: Partial<Parameters<typeof followUpLine>[0]>) =>
    followUpLine(
      {
        reason: 'manager',
        dueOn: TODAY,
        dueTime: null,
        setAt: '2026-12-12T09:00:00.000Z',
        approx: false,
        ...values,
      },
      TODAY,
      t,
    );

  it('tells why and since when, as the owner wrote them', () => {
    expect(line({ reason: 'will_write' })).toBe('Обещал написать сегодня');
    expect(line({ reason: 'thinking' })).toBe('Думает с 12.12');
    expect(line({ reason: 'silent' })).toBe('Молчит 3 дня');
    expect(line({})).toBe('Напоминание на сегодня');
    expect(
      line({ reason: 'will_write', dueOn: '2026-12-20', approx: true, dueTime: '15:00' }),
    ).toBe('Обещал написать 20.12 · примерно · к 15:00');
    expect(line({ reason: 'manager', dueOn: '2026-12-13' })).toBe(
      'Напоминание на 13.12 · просрочено на 2 дня',
    );
  });

  it('reads the reminder of an API before the part as a manager’s', () => {
    expect(
      lineOfReminder({ on: TODAY, text: 'Перезвонить' }, Date.parse('2026-12-15T05:00:00Z')),
    ).toMatchObject({
      reason: 'manager',
      dueOn: TODAY,
      approx: false,
    });
  });

  it('tells what was offered', () => {
    expect(
      offerText(
        {
          source: 'lead',
          hotel: 'Rixos Premium',
          checkIn: '2027-01-20',
          nights: 7,
          price: 2_500,
          currency: 'USD',
        },
        t,
      ),
    ).toBe(`Заявка: Rixos Premium · 20.01 · 7 ночей · ${priceText(2_500, 'USD')}`);
    expect(
      offerText(
        {
          source: 'offer',
          hotel: 'Hilton',
          checkIn: null,
          nights: null,
          price: null,
          currency: null,
        },
        t,
      ),
    ).toBe('Предлагали: Hilton');
  });

  it('counts the quick days and the moves', () => {
    expect(quickDay('tomorrow', TODAY)).toBe('2026-12-16');
    expect(quickDay('in3', TODAY)).toBe('2026-12-18');
    expect(quickDay('week', TODAY)).toBe('2026-12-22');
    expect(quickDay('monday', TODAY)).toBe('2026-12-21');
    expect(shiftedDay('2026-12-10', TODAY, 1)).toBe('2026-12-16');
    expect(shiftedDay('2026-12-20', TODAY, 3)).toBe('2026-12-23');
    expect(shortDay('2027-01-05')).toBe('05.01');
  });

  it('tells the history: who, what, when', () => {
    const event = (values: Partial<FollowUpEvent>): FollowUpEvent => ({
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
      followUpId: null,
      at: '2026-12-15T09:00:00.000Z',
      kind: 'created',
      actor: 'bot',
      manager: null,
      reason: 'thinking',
      dueOn: '2026-12-17',
      fromDueOn: null,
      outcome: null,
      ...values,
    });
    expect(historyLine(event({}), t)).toBe('Бот: «Думает» на 17.12');
    expect(
      historyLine(
        event({
          kind: 'changed',
          actor: 'manager',
          manager: { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', name: 'Айпери' },
          fromDueOn: '2026-12-17',
          dueOn: '2026-12-20',
        }),
        t,
      ),
    ).toBe('Айпери: «Думает» перенесена с 17.12 на 20.12');
    expect(
      historyLine(event({ kind: 'done', actor: 'system', outcome: 'customer_wrote' }), t),
    ).toBe('Система: «Думает» — Клиент написал сам');
  });

  // Stage 10, part 109: the titles of the grids.
  it('names a month and a week of the calendar', () => {
    expect(monthTitle('2026-12-16', t)).toBe('Декабрь 2026');
    expect(monthTitle('2027-05-01', t)).toBe('Май 2027');
    expect(weekTitle('2026-12-14', '2026-12-20', t)).toBe('14–20 декабря 2026');
    expect(weekTitle('2026-11-30', '2026-12-06', t)).toBe('30 ноября – 6 декабря 2026');
    expect(weekTitle('2026-12-28', '2027-01-03', t)).toBe('28 декабря 2026 – 3 января 2027');
  });

  it('puts the follow-ups of a day of no time first, then by the time', () => {
    expect(
      byTime([{ dueTime: '15:00' }, { dueTime: null }, { dueTime: '09:30' }]).map(
        (row) => row.dueTime,
      ),
    ).toEqual([null, '09:30', '15:00']);
  });
});
