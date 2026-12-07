import { type SettingValue, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { isWorkTime, nextOpeningWords, REPLY_WHEN_MARK, replyPromiseAt } from './work-hours.js';

const HOURS = settingDefinition('business.workHours').default as SettingValue<'business.workHours'>;
const PROMISE = settingDefinition('business.replyPromise')
  .default as SettingValue<'business.replyPromise'>;

describe('the hours of work', () => {
  it.each([
    ['Tuesday 10:00 in Bishkek, when the work begins', '2026-10-13T04:00:00Z', true],
    ['Tuesday 09:59 in Bishkek', '2026-10-13T03:59:00Z', false],
    ['Tuesday 17:59 in Bishkek', '2026-10-13T11:59:00Z', true],
    ['Tuesday 18:00 in Bishkek, when the work ends', '2026-10-13T12:00:00Z', false],
    ['Saturday 10:00 in Bishkek', '2026-10-17T04:00:00Z', true],
    ['Sunday 12:00 in Bishkek', '2026-10-18T06:00:00Z', false],
  ])(
    'reads %s by the default hours, Monday to Saturday 10:00–18:00 (stage 9, part 3)',
    (_name, at, expected) => {
      expect(isWorkTime(HOURS, new Date(at))).toBe(expected);
    },
  );

  it("reads the day and the time in Bishkek, not the server's", () => {
    const night = { days: [1], from: '00:00', to: '01:00' };

    // Sunday 18:30 UTC is Monday 00:30 in Bishkek.
    expect(isWorkTime(night, new Date('2026-10-11T18:30:00Z'))).toBe(true);
    expect(isWorkTime(night, new Date('2026-10-12T18:30:00Z'))).toBe(false);
  });

  it('promises the answer of the hours of work, or the one for outside them', () => {
    expect(replyPromiseAt(HOURS, PROMISE, new Date('2026-10-13T05:00:00Z'))).toBe(
      'Менеджер свяжется с вами в течение 15 минут.',
    );
    expect(replyPromiseAt(HOURS, PROMISE, new Date('2026-10-13T15:00:00Z'))).toBe(
      'Сейчас нерабочее время: менеджер свяжется с вами завтра после 10:00.',
    );
  });
});

/*
 * Stage 10, part 55 (the owner, 2026-12-07): 15 minutes in the hours of work; outside them the
 * next opening the code reckons by `business.workHours` and Bishkek time. 2026-10-12 is a Monday;
 * Bishkek is UTC+6.
 */
describe('the term of the manager outside the hours of work (stage 10, part 55)', () => {
  const at = (iso: string) => new Date(iso);
  it.each([
    [
      'Tuesday 15:00: the hours of work',
      '2026-10-13T09:00:00Z',
      'Менеджер свяжется с вами в течение 15 минут.',
    ],
    [
      'Tuesday 17:45: 15 minutes left',
      '2026-10-13T11:45:00Z',
      'Менеджер свяжется с вами в течение 15 минут.',
    ],
    [
      'Tuesday 17:50: less than 15 minutes left',
      '2026-10-13T11:50:00Z',
      'Сейчас нерабочее время: менеджер свяжется с вами завтра после 10:00.',
    ],
    [
      'Tuesday 08:00: before the work begins',
      '2026-10-13T02:00:00Z',
      'Сейчас нерабочее время: менеджер свяжется с вами сегодня после 10:00.',
    ],
    [
      'Tuesday 21:00: the evening',
      '2026-10-13T15:00:00Z',
      'Сейчас нерабочее время: менеджер свяжется с вами завтра после 10:00.',
    ],
    [
      'Tuesday 00:30: after midnight',
      '2026-10-12T18:30:00Z',
      'Сейчас нерабочее время: менеджер свяжется с вами сегодня после 10:00.',
    ],
    [
      'Saturday 19:00: Sunday is off',
      '2026-10-17T13:00:00Z',
      'Сейчас нерабочее время: менеджер свяжется с вами в понедельник после 10:00.',
    ],
    [
      'Sunday 12:00',
      '2026-10-18T06:00:00Z',
      'Сейчас нерабочее время: менеджер свяжется с вами завтра после 10:00.',
    ],
  ])('%s', (_name, iso, expected) => {
    expect(replyPromiseAt(HOURS, PROMISE, at(iso))).toBe(expected);
  });

  it('writes the time and the days of the setting', () => {
    const hours = { days: [1, 2, 3, 4, 5], from: '09:30', to: '17:00' };
    // Friday 17:00 — the next day of work is Monday.
    expect(replyPromiseAt(hours, PROMISE, at('2026-10-16T11:00:00Z'))).toBe(
      'Сейчас нерабочее время: менеджер свяжется с вами в понедельник после 09:30.',
    );
    // Wednesday 16:50 — less than 15 minutes left.
    expect(replyPromiseAt(hours, PROMISE, at('2026-10-14T10:50:00Z'))).toBe(
      'Сейчас нерабочее время: менеджер свяжется с вами завтра после 09:30.',
    );
    const weekly = { days: [3], from: '10:00', to: '18:00' };
    // Wednesday 19:00 — the next Wednesday.
    expect(replyPromiseAt(weekly, PROMISE, at('2026-10-14T13:00:00Z'))).toBe(
      'Сейчас нерабочее время: менеджер свяжется с вами в среду после 10:00.',
    );
    expect(nextOpeningWords(weekly, at('2026-10-13T13:00:00Z'))).toBe('завтра после 10:00');
  });

  it('keeps a text saved without the mark as it is', () => {
    const saved = {
      workHours: 'Менеджер свяжется с вами в течение часа.',
      offHours:
        'Сейчас нерабочее время: менеджер свяжется с вами в ближайший рабочий день после 10:00.',
    };
    expect(replyPromiseAt(HOURS, saved, at('2026-10-13T15:00:00Z'))).toBe(saved.offHours);
    expect(replyPromiseAt(HOURS, saved, at('2026-10-13T09:00:00Z'))).toBe(saved.workHours);
    expect(REPLY_WHEN_MARK).toBe('{когда}');
  });
});
