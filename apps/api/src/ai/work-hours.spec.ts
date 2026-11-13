import { type SettingValue, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { isWorkTime, replyPromiseAt } from './work-hours.js';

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
      'Менеджер свяжется с вами в течение часа.',
    );
    expect(replyPromiseAt(HOURS, PROMISE, new Date('2026-10-13T15:00:00Z'))).toBe(
      'Сейчас нерабочее время: менеджер свяжется с вами в ближайший рабочий день после 10:00.',
    );
  });
});
