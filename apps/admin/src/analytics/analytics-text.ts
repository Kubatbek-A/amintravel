import type { AnalyticsPair } from '@amin/contracts';
import { TIME_ZONE } from '../format.js';

/** Today in Bishkek, `YYYY-MM-DD`: the periods of the page end with it. */
export function bishkekToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

/** A number against the period before: up, down, the same, or up from nothing. */
export type Change =
  { kind: 'up' | 'down'; percent: number } | { kind: 'same' } | { kind: 'fromZero' };

export function changeOf(pair: AnalyticsPair): Change {
  if (pair.current === pair.previous) return { kind: 'same' };
  if (pair.previous === 0) return { kind: 'fromZero' };
  const percent = Math.round((Math.abs(pair.current - pair.previous) / pair.previous) * 100);
  return { kind: pair.current > pair.previous ? 'up' : 'down', percent };
}

/** A share in whole percent; 0 of nothing is 0. */
export function percentOf(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100);
}

/**
 * The step of the funnel the most requests were lost before: the lowest share of the step before
 * it, among the steps after a step with any; null — nothing was lost anywhere.
 */
export function biggestDrop(counts: readonly number[]): number | null {
  let found: number | null = null;
  let lowest = 1;
  for (let index = 1; index < counts.length; index += 1) {
    const before = counts[index - 1]!;
    if (before === 0) continue;
    const share = counts[index]! / before;
    if (share < lowest) {
      lowest = share;
      found = index;
    }
  }
  return found;
}

/** A duration as the keys of `analytics:duration` and their values. */
export type Duration =
  | { key: 'none' }
  | { key: 'seconds' | 'minutes'; count: number }
  | { key: 'hours'; hours: number }
  | { key: 'hoursMinutes'; hours: number; minutes: number }
  | { key: 'days'; days: number }
  | { key: 'daysHours'; days: number; hours: number };

/** Seconds as a person reads them: 45 с, 12 мин, 3 ч 5 мин, 2 дн 4 ч. */
export function durationOf(seconds: number | null): Duration {
  if (seconds === null) return { key: 'none' };
  if (seconds < 60) return { key: 'seconds', count: Math.round(seconds) };
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return { key: 'minutes', count: minutes };
  if (minutes < 24 * 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0 ? { key: 'hours', hours } : { key: 'hoursMinutes', hours, minutes: rest };
  }
  const hours = Math.round(minutes / 60);
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest === 0 ? { key: 'days', days } : { key: 'daysHours', days, hours: rest };
}

const monthFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

/** `2027-01` → `январь 2027 г.` */
export function monthName(month: string): string {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}
