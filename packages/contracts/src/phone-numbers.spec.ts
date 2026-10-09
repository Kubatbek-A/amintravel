import { describe, expect, it } from 'vitest';
import { formatPhoneNumber, normalizePhoneNumber, PhoneNumberSchema } from './phone-numbers.js';

describe('phone numbers', () => {
  it.each([
    ['+996555123456', '996555123456'],
    ['996555123456', '996555123456'],
    ['+996 555 123 456', '996555123456'],
    ['+996 (555) 12-34-56', '996555123456'],
    [' +7 701.234.56.78 ', '77012345678'],
    ['+49 30 1234567', '49301234567'],
  ])('reads %s as %s', (text, digits) => {
    expect(normalizePhoneNumber(text)).toBe(digits);
  });

  it.each([
    ['an empty line', ''],
    ['a local number', '0555 123 456'],
    ['a number with letters', '+996 555 CALL ME'],
    ['two plus signs', '++996555123456'],
    ['a plus sign inside', '996+555123456'],
    ['too few digits', '+996 5551'],
    ['too many digits', '+996 555 123 456 789 0'],
    ['a chat id', '996555123456@c.us'],
  ])('refuses %s', (_name, text) => {
    expect(normalizePhoneNumber(text)).toBeUndefined();
  });

  it('keeps only the stored form', () => {
    expect(PhoneNumberSchema.safeParse('996555123456').success).toBe(true);
    expect(PhoneNumberSchema.safeParse('+996555123456').success).toBe(false);
    expect(PhoneNumberSchema.safeParse('996 555 123 456').success).toBe(false);
  });

  it('shows a stored number with its plus sign', () => {
    expect(formatPhoneNumber('996555123456')).toBe('+996555123456');
  });
});
