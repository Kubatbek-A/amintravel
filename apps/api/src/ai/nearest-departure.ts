import { daysBetween } from '@amin/contracts';
import { type DateWindow, normalizeName } from '../search/search-plan.js';

/*
 * The list of the nearest day with departures, shown at once (stage 10, part 102; the owner,
 * 2026-12-15: «когда клиент спрашивает даты а на них нет, то отправляем сразу даты на которые есть
 * вылеты»): an empty search of the customer's dates is searched again for one day — the nearest to
 * his dates of `nearest_dates` (the tours with seats of his city near them, part 9), else the first
 * of `later_departures` (the night's calendar, part 95: his city, else the city of the setting).
 * Pure functions and the texts of the model; AiTools searches.
 */

/**
 * How long into search_tours the search of the nearest day may begin (the turn has 480 s; a search
 * waits for its suppliers up to `search.deadlineSeconds`, 90 s, and up to two went before it):
 * later — not begun, the model is told to search that day itself (`nearest_search`).
 */
export const NEAREST_SEARCH_START_MS = 150_000;

/** The day to search and the city to search it from. */
export interface NearestDeparture {
  day: string;
  city: string;
}

/**
 * The nearest day with departures to `window` (`YYYY-MM-DD`): of `nearest` (the dates with seats of
 * `departure`) the nearest by days, the earlier of two as near; none — the first day of `later`
 * with its city; none of either — undefined.
 */
export function nearestDeparture(
  nearest: readonly { check_in: string }[] | undefined,
  later: { city: string; dates: readonly string[] } | undefined,
  window: DateWindow,
  departure: string,
): NearestDeparture | undefined {
  const distance = (day: string): number =>
    day < window.from ? daysBetween(day, window.from) : daysBetween(window.to, day);
  const days = (nearest ?? [])
    .map((one) => one.check_in)
    .sort((one, other) => distance(one) - distance(other) || (one < other ? -1 : 1));
  if (days[0] !== undefined) return { day: days[0], city: departure };
  const first = later?.dates[0];
  return later === undefined || first === undefined ? undefined : { day: first, city: later.city };
}

/** The city of the day is another than the customer's (`departure`). */
export const otherCity = (found: NearestDeparture, departure: string): boolean =>
  normalizeName(found.city) !== normalizeName(departure);

/** `promise`, or `late` once `ms` pass; the timer let go either way, the promise goes on. */
export async function within<T>(promise: Promise<T>, ms: number): Promise<T | 'late'> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => resolve('late'), ms);
    timer.unref();
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** What the model is told of the list of the nearest day shown (stage 10, part 102). */
export const NEAREST_SHOWN_NOTE =
  'nearest_shown - на даты клиента (asked) вылетов нет, и код сразу показал список на ближайшую дату с вылетами (shown): клиент получит его перед твоим ответом. Первой строкой одной фразой скажи это, например «На 02.01 вылетов нет, показываю ближайшие - на 06.01»; не спрашивай, показать ли другие даты, и не жди согласия. departure - вылет из этого города, а не из города клиента: скажи и это. Даты и цены называй только из ответа, ничего не пересчитывай.';
/** ... of the nearest day not searched in time (stage 10, part 102). */
export const NEAREST_SEARCH_NOTE =
  'nearest_search - на даты клиента вылетов нет, а список на ближайший день с вылетами (check_in, из departure) код не успел показать: сразу, не спрашивая клиента, вызови search_tours с теми же условиями, check_in_from и check_in_to - check_in, departure - этот город.';
