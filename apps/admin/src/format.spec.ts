import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatDay, formatDecimal, parseDecimal } from './format.js';

describe('formatDate', () => {
  it('shows the date in Bishkek, which may already be the next day', () => {
    expect(formatDate('2026-10-06T20:30:00Z')).toBe('7 октября 2026 г.');
    expect(formatDate('2026-10-06T17:59:00Z')).toBe('6 октября 2026 г.');
  });
});

describe('formatDateTime', () => {
  it('shows the date and time in Bishkek', () => {
    expect(formatDateTime('2026-10-06T20:30:00Z')).toBe('7 октября 2026 г. в 02:30');
    expect(formatDateTime('2026-10-07T05:05:00Z')).toBe('7 октября 2026 г. в 11:05');
  });
});

describe('formatDay', () => {
  it('shows a calendar date as it is, whatever the time zone', () => {
    expect(formatDay('2026-11-01')).toBe('1 нояб. 2026 г.');
    expect(formatDay('2026-12-31')).toBe('31 дек. 2026 г.');
  });
});

describe('formatDecimal', () => {
  it('groups thousands (with a no-break space) and keeps at most the decimals asked for', () => {
    expect(formatDecimal(1234.5)).toBe('1\u00a0234,5');
    expect(formatDecimal(52557.454)).toBe('52\u00a0557,45');
    expect(formatDecimal(7)).toBe('7');
    expect(formatDecimal(0.1727, 4)).toBe('0,1727');
  });
});

describe('parseDecimal', () => {
  it.each([
    ['7', 7],
    [' 7,5 ', 7.5],
    ['12.34', 12.34],
    ['', undefined],
    ['   ', undefined],
  ])('reads %j as %s', (text, value) => {
    expect(parseDecimal(text)).toBe(value);
  });

  it.each(['-1', '1e3', '7,', ',5', '1 000', 'семь'])('reads %j as not a number', (text) => {
    expect(parseDecimal(text)).toBeNaN();
  });
});
