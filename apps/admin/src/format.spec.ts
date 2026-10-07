import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime } from './format.js';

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
