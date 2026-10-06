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
