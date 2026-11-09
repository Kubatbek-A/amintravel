import type { StoppedDestinations } from '@amin/contracts';
import { normalizeName } from '../search/search-plan.js';

/*
 * The directions the agency does not sell at the moment (stage 6, part 5l — the owner, 2026-11-10:
 * «убрать направление Египет, потому что сейчас уже новые правила … Египет мы уже пока что не
 * продаем»): data of the setting `ai.stoppedDestinations`, read by the AI's tools and written into
 * the message of the turn, never scattered in code. An empty list lifts the stop.
 */

/** What the setting says, ready to compare. */
export interface StopList {
  /** The names as written in the setting: countries, spellings, resorts. */
  names: readonly string[];
  /** The short reason the customer may be told. */
  reason: string;
  keys: ReadonlySet<string>;
}

/** A stop-list of the setting's value: the names split by commas, no empty ones. */
export function stopList(setting: StoppedDestinations): StopList {
  const names = [
    ...new Set(
      setting.countries
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== ''),
    ),
  ];
  return { names, reason: setting.reason.trim(), keys: new Set(names.map(normalizeName)) };
}

/** Whether a name a tool was given is a direction not sold now, compared as the search compares. */
export function isStopped(name: string, stops: StopList): boolean {
  return stops.keys.has(normalizeName(name));
}
