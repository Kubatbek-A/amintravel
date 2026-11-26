/** Every date and time in the panel is Bishkek time, whatever the computer's own time zone. */
export const TIME_ZONE = 'Asia/Bishkek';

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** `2026-10-06T20:30:00Z` → `7 октября 2026 г.` (already the 7th in Bishkek). */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

const dateTimeFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** `2026-10-06T20:30:00Z` → `7 октября 2026 г. в 02:30` (Bishkek time). */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** `2026-11-26T06:35:12Z` → `12:35` (Bishkek time; stage 10, part 36). */
export function formatTime(iso: string): string {
  return timeFormat.format(new Date(iso));
}

const dayFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** A calendar date as is, without a time zone: `2026-11-01` → `1 нояб. 2026 г.` */
export function formatDay(isoDate: string): string {
  return dayFormat.format(new Date(`${isoDate}T00:00:00Z`));
}

const decimalFormats = new Map<number, Intl.NumberFormat>();

/** A number with at most `fractionDigits` decimals: `1234.5` → `1 234,5`. */
export function formatDecimal(value: number, fractionDigits = 2): string {
  let format = decimalFormats.get(fractionDigits);
  if (format === undefined) {
    format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: fractionDigits });
    decimalFormats.set(fractionDigits, format);
  }
  return format.format(value);
}

/**
 * A number as a person types it: digits with an optional fraction after `,` or `.` (`7,5`);
 * undefined for an empty field, NaN for anything else, so the schema of the field refuses it.
 */
export function parseDecimal(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  return /^\d+([.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : Number.NaN;
}
