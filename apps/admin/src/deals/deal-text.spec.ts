import { describe, expect, it } from 'vitest';
import { amountText, idleDays, tripDates } from './deal-text.js';

const norm = (text: string) => text.replace(/\s/g, ' ');

describe('the cells of a deal', () => {
  it('writes the dates of a trip: a window, one day, or nothing', () => {
    expect(norm(tripDates({ tripFrom: '2026-11-03', tripTo: '2026-11-10' }))).toBe(
      '3 нояб. 2026 г. – 10 нояб. 2026 г.',
    );
    expect(norm(tripDates({ tripFrom: '2026-11-03', tripTo: '2026-11-03' }))).toBe(
      '3 нояб. 2026 г.',
    );
    expect(norm(tripDates({ tripFrom: null, tripTo: '2026-11-10' }))).toBe('10 нояб. 2026 г.');
    expect(tripDates({ tripFrom: null, tripTo: null })).toBe('—');
  });

  it('writes the sum in its own currency, or nothing', () => {
    expect(norm(amountText({ amount: 1000, currency: 'USD' }))).toBe('1 000 USD');
    expect(amountText({ amount: null, currency: null })).toBe('—');
  });

  it('counts whole days without a move, never below zero', () => {
    const now = Date.parse('2026-11-10T12:00:00.000Z');
    expect(idleDays('2026-11-10T11:00:00.000Z', now)).toBe(0);
    expect(idleDays('2026-11-09T12:00:00.000Z', now)).toBe(1);
    expect(idleDays('2026-11-07T11:59:00.000Z', now)).toBe(3);
    expect(idleDays('2026-11-11T12:00:00.000Z', now)).toBe(0);
  });
});
