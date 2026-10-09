import * as z from 'zod';

/*
 * Phone numbers as the platform keeps them: the digits of the international format, without `+`
 * and without spaces (`996555123456`). WhatsApp names a chat by the same digits
 * (`996555123456@c.us`), so a stored number and a chat compare as plain strings.
 */

/** 8 to 15 digits, the first not 0 (E.164 allows 15 at most; a local number starts with 0). */
export const PhoneNumberSchema = z.string().regex(/^[1-9]\d{7,14}$/);

/** Separators people type inside a number: spaces, dashes, dots, brackets. */
const SEPARATORS = /[\s\-.()]/g;

/**
 * A number as typed (`+996 (555) 12-34-56`) in the stored form (`996555123456`); undefined for
 * anything else: letters, a local number (`0555 123 456`), too few or too many digits.
 */
export function normalizePhoneNumber(text: string): string | undefined {
  const compact = text.replace(SEPARATORS, '');
  const digits = compact.startsWith('+') ? compact.slice(1) : compact;
  return PhoneNumberSchema.safeParse(digits).success ? digits : undefined;
}

/** `996555123456` → `+996555123456`: how the admin panel shows a stored number. */
export function formatPhoneNumber(digits: string): string {
  return `+${digits}`;
}
